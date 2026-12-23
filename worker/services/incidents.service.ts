/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/services/incidents.service.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * ============================================================================
 * Servicio de Dominio — Gestión de Incidencias y Retención
 * ============================================================================
 * Orquesta la deduplicación por `fingerprint`, escalado de severidad,
 * cierre automático ante recuperación y purga de registros históricos.
 */

import { SEVERITY_RANK } from "../constants/security";
import {
  findActiveIncidentByFingerprint,
  insertIncidentRow,
  listActiveDowntimeIncidentsForSite,
  markIncidentPendingClosure,
  markIncidentResolved,
  updateExistingIncidentRow,
} from "../repositories/incidents.repo";
import {
  getSiteRuntimeState,
  isSiteCurrentlyMuted,
  upsertSiteUptimeState,
} from "../repositories/uptime.repo";
import { getAllowedSite } from "../security/allowlist";
import type { Env, IncidentCategory, IncidentSeverity, IncidentSource } from "../types";
import { sanitizeMetadata } from "../validators/ingest.validator";
import { sendIncidentAlert } from "./alerts.service";

export interface UpsertIncidentInput {
  siteId: string;
  fingerprint: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  source: IncidentSource;
  title: string;
  description: string;
  occurrencesDelta?: number;
  metadata?: Record<string, unknown>;
}

export async function upsertIncident(
  env: Env,
  input: UpsertIncidentInput
): Promise<{ id: string; created: boolean }> {
  const site = getAllowedSite(env, input.siteId);
  if (!site) {
    throw new Error(`Sitio no autorizado en lista blanca: ${input.siteId}`);
  }

  const now = new Date().toISOString();
  const delta = Math.max(1, input.occurrencesDelta ?? 1);
  const safeIncomingMeta = sanitizeMetadata(input.metadata);

  const existing = await findActiveIncidentByFingerprint(
    env.DB,
    input.siteId,
    input.fingerprint
  );

  if (existing) {
    const prevRank = SEVERITY_RANK[existing.severity];
    const nextRank = SEVERITY_RANK[input.severity];
    const finalSeverity = nextRank > prevRank ? input.severity : existing.severity;

    let existingMeta: Record<string, unknown> = {};
    try {
      existingMeta = sanitizeMetadata(JSON.parse(existing.metadata_json || "{}"));
    } catch {
      existingMeta = {};
    }

    const mergedMeta = { ...existingMeta, ...safeIncomingMeta };
    const nextOccurrences = existing.occurrences + delta;

    await updateExistingIncidentRow(env.DB, {
      id: existing.id,
      severity: finalSeverity,
      title: input.title,
      description: input.description,
      occurrences: nextOccurrences,
      lastSeenAt: now,
      metadataJson: JSON.stringify(mergedMeta),
    });

    if (nextRank > prevRank && nextRank >= SEVERITY_RANK.high) {
      const muted = await isSiteCurrentlyMuted(env.DB, input.siteId);
      if (!muted) {
        await sendIncidentAlert(env, {
          event: "escalated",
          siteName: site.name,
          siteDomain: site.domain,
          category: input.category,
          severity: finalSeverity,
          title: input.title,
          description: input.description,
          occurrences: nextOccurrences,
        });
      }
    }

    return { id: existing.id, created: false };
  }

  const id = `inc_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;

  await insertIncidentRow(env.DB, {
    id,
    siteId: input.siteId,
    fingerprint: input.fingerprint,
    category: input.category,
    severity: input.severity,
    source: input.source,
    title: input.title,
    description: input.description,
    occurrences: delta,
    now,
    metadataJson: JSON.stringify(safeIncomingMeta),
  });

  const muted = await isSiteCurrentlyMuted(env.DB, input.siteId);
  if (!muted) {
    await sendIncidentAlert(env, {
      event: "opened",
      siteName: site.name,
      siteDomain: site.domain,
      category: input.category,
      severity: input.severity,
      title: input.title,
      description: input.description,
      occurrences: delta,
    });
  }

  return { id, created: true };
}

export async function markIncidentRecoveredPendingClosure(
  env: Env,
  siteId: string,
  fingerprint: string,
  recoveryDescription?: string
): Promise<boolean> {
  const site = getAllowedSite(env, siteId);
  if (!site) return false;

  const existing = await findActiveIncidentByFingerprint(env.DB, siteId, fingerprint);
  if (!existing) return false;

  let existingMeta: Record<string, unknown> = {};
  try {
    existingMeta = sanitizeMetadata(JSON.parse(existing.metadata_json || "{}"));
  } catch {
    existingMeta = {};
  }

  // Idempotente: si ya fue marcada como recuperada pendiente de cierre, no repetir alertas ni sobrescribir fecha
  if (typeof existingMeta.autoRecoveredAt === "string" && existingMeta.autoRecoveredAt.length > 0) {
    return false;
  }

  const now = new Date().toISOString();
  const recoveryMsg = recoveryDescription ?? "El servicio volvió a responder con normalidad.";
  const nextDesc = existing.description.includes(recoveryMsg)
    ? existing.description
    : `${existing.description} — Recuperado: ${recoveryMsg}`;

  const mergedMeta = {
    ...existingMeta,
    autoRecoveredAt: now,
    recoveryMessage: recoveryMsg,
    pendingResolutionNote: true,
  };

  await markIncidentPendingClosure(env.DB, {
    id: existing.id,
    lastSeenAt: now,
    description: nextDesc,
    metadataJson: JSON.stringify(mergedMeta),
  });

  const muted = await isSiteCurrentlyMuted(env.DB, siteId);
  if (!muted) {
    await sendIncidentAlert(env, {
      event: "resolved",
      siteName: site.name,
      siteDomain: site.domain,
      category: existing.category,
      severity: existing.severity,
      title: existing.title,
      description: `${recoveryMsg} (Pendiente de nota final y cierre manual en el libro de incidencias).`,
      occurrences: existing.occurrences,
    });
  }

  return true;
}

/**
 * Tras resolver manualmente una o más incidencias, reconcilia el estado operativo
 * en `site_runtime_state` para que ningún sitio quede atascado en "Caído" si ya no
 * tiene caídas activas sin recuperar.
 */
export async function reconcileSiteRuntimeAfterIncidentResolution(
  db: D1Database,
  siteIds: Iterable<string>
): Promise<void> {
  const uniqueIds = Array.from(new Set(siteIds));
  const now = new Date().toISOString();

  for (const siteId of uniqueIds) {
    const activeDowntimes = await listActiveDowntimeIncidentsForSite(db, siteId);
    const hasUnrecoveredDowntime = activeDowntimes.some((inc) => {
      try {
        const meta = JSON.parse(inc.metadata_json || "{}") as Record<string, unknown>;
        return !(typeof meta.autoRecoveredAt === "string" && meta.autoRecoveredAt.length > 0);
      } catch {
        return true;
      }
    });

    if (hasUnrecoveredDowntime) continue;

    const runtime = await getSiteRuntimeState(db, siteId);
    if (runtime && (runtime.last_status === "down" || runtime.last_status === "degraded")) {
      await upsertSiteUptimeState(db, siteId, 0, "up", runtime.last_checked_at ?? now);
    }
  }
}

export async function resolveIncidentByFingerprint(
  env: Env,
  siteId: string,
  fingerprint: string,
  recoveryDescription?: string
): Promise<boolean> {
  const site = getAllowedSite(env, siteId);
  if (!site) return false;

  const existing = await findActiveIncidentByFingerprint(env.DB, siteId, fingerprint);
  if (!existing) return false;

  const now = new Date().toISOString();
  const nextDesc = recoveryDescription
    ? `${existing.description} — ${recoveryDescription}`
    : existing.description;

  await markIncidentResolved(env.DB, existing.id, now, nextDesc);

  const muted = await isSiteCurrentlyMuted(env.DB, siteId);
  if (!muted) {
    await sendIncidentAlert(env, {
      event: "resolved",
      siteName: site.name,
      siteDomain: site.domain,
      category: existing.category,
      severity: existing.severity,
      title: existing.title,
      description: recoveryDescription ?? "Incidencia resuelta automáticamente.",
      occurrences: existing.occurrences,
    });
  }

  return true;
}

export async function pruneOldRecords(env: Env): Promise<void> {
  const retentionDays = Math.max(7, Number(env.RETENTION_DAYS ?? "90") || 90);
  const cutoff = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
  const analyticsCutoff30d = new Date(Date.now() - 30 * 86_400_000).toISOString();

  await env.DB.batch([
    env.DB.prepare("DELETE FROM uptime_checks WHERE checked_at < ?").bind(cutoff),
    env.DB.prepare("DELETE FROM security_events WHERE occurred_at < ?").bind(cutoff),
  ]);

  // Purga automática de 30 días para analíticas de audiencia, Speed Insights y tráfico Edge
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM analytics_events WHERE occurred_at < ?").bind(analyticsCutoff30d),
      env.DB.prepare("DELETE FROM edge_traffic_buckets WHERE bucket_time < ?").bind(
        analyticsCutoff30d
      ),
      env.DB.prepare("DELETE FROM web_vitals_events WHERE occurred_at < ?").bind(
        analyticsCutoff30d
      ),
    ]);
  } catch {
    // Ignorar si las tablas de las migraciones 0003/0004 aún no se han creado en remoto
  }
}
