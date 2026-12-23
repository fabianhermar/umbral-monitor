/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/repositories/status.repo.ts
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
 * Repositorio SQL D1 — Página Pública de Estado (`status.dominio.com`)
 * ============================================================================
 * Ejecuta consultas agregadas seguras para el panel público y gestiona las
 * tablas `public_incidents`, `public_incident_updates` y `scheduled_maintenances`.
 * Nunca selecciona IPs, reglas WAF, `cf_ray`, cabeceras ni metadatos internos.
 */

import type {
  IncidentSeverity,
  IncidentStatus,
  MaintenanceStatus,
  PublicIncidentImpact,
  PublicIncidentRow,
  PublicIncidentStatus,
  PublicIncidentUpdateRow,
  ScheduledMaintenanceRow,
} from "../types";

export interface DailyUptimeAggregateRow {
  site_id: string;
  day: string;
  total_checks: number;
  ok_checks: number;
  avg_latency_ms: number | null;
}

export interface Site24hUptimeSummaryRow {
  site_id: string;
  total_checks: number;
  ok_checks: number;
  avg_latency_ms: number | null;
  last_checked_at: string | null;
}

export interface HourlyLatencyRow {
  bucket: string;
  total_checks: number;
  ok_checks: number;
  avg_latency_ms: number | null;
  max_latency_ms: number | null;
}

export interface SafeDowntimeIncidentRow {
  id: string;
  site_id: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  title: string;
  started_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  metadata_json?: string;
}

function isMissingTableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes("no such table");
}

export function isD1QuotaError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("daily row read limit") ||
    msg.includes("exceeded d1") ||
    msg.includes("code: 7500") ||
    msg.includes("d1_error") && msg.includes("limit")
  );
}

/**
 * Lee los agregados diarios desde `uptime_daily_rollups` (≤90 filas por sitio).
 * Si la tabla aún no existe o está vacía (antes de aplicar la migración 0007),
 * recurre a un respaldo acotado a los últimos 7 días de `uptime_checks` para
 * proteger la cuota gratuita de lecturas D1.
 */
export async function getDailyUptimeAggregates(
  db: D1Database,
  sinceIso: string
): Promise<DailyUptimeAggregateRow[]> {
  const sinceDay = sinceIso.slice(0, 10);
  try {
    const rollupRes = await db
      .prepare(
        `SELECT
           site_id,
           day,
           total_checks,
           ok_checks,
           CASE
             WHEN latency_count > 0 THEN CAST(ROUND(CAST(latency_sum_ms AS REAL) / latency_count) AS INTEGER)
             ELSE NULL
           END AS avg_latency_ms
         FROM uptime_daily_rollups
         WHERE day >= ?
         ORDER BY day ASC`
      )
      .bind(sinceDay)
      .all<DailyUptimeAggregateRow>();
    if (rollupRes.results.length > 0) {
      return rollupRes.results;
    }
  } catch (err) {
    if (!isMissingTableError(err)) throw err;
  }

  // Respaldo seguro acotado a 7 días si aún no existe `uptime_daily_rollups`
  const fallbackSince = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const safeSince = sinceIso > fallbackSince ? sinceIso : fallbackSince;
  const res = await db
    .prepare(
      `SELECT
         site_id,
         substr(checked_at, 1, 10) AS day,
         COUNT(*) AS total_checks,
         SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_checks,
         CAST(ROUND(AVG(CASE WHEN ok = 1 THEN latency_ms END)) AS INTEGER) AS avg_latency_ms
       FROM uptime_checks
       WHERE checked_at >= ?
       GROUP BY site_id, substr(checked_at, 1, 10)
       ORDER BY day ASC`
    )
    .bind(safeSince)
    .all<DailyUptimeAggregateRow>();
  return res.results;
}

/**
 * Resumen agregado de últimas 24h por sitio/componente (evita transferir miles de filas crudas).
 */
export async function getUptime24hSiteSummaries(
  db: D1Database,
  sinceIso: string
): Promise<Site24hUptimeSummaryRow[]> {
  const res = await db
    .prepare(
      `SELECT
         site_id,
         COUNT(*) AS total_checks,
         SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_checks,
         CAST(ROUND(AVG(CASE WHEN ok = 1 THEN latency_ms END)) AS INTEGER) AS avg_latency_ms,
         MAX(checked_at) AS last_checked_at
       FROM uptime_checks
       WHERE checked_at >= ?
       GROUP BY site_id`
    )
    .bind(sinceIso)
    .all<Site24hUptimeSummaryRow>();
  return res.results;
}

export async function getHourlyLatencySeries(
  db: D1Database,
  sinceIso: string,
  siteId?: string
): Promise<HourlyLatencyRow[]> {
  const conditions = ["checked_at >= ?"];
  const bindings: unknown[] = [sinceIso];
  if (siteId) {
    conditions.push("site_id = ?");
    bindings.push(siteId);
  }

  const res = await db
    .prepare(
      `SELECT
         substr(checked_at, 1, 13) || ':00:00Z' AS bucket,
         COUNT(*) AS total_checks,
         SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_checks,
         CAST(ROUND(AVG(CASE WHEN ok = 1 THEN latency_ms END)) AS INTEGER) AS avg_latency_ms,
         MAX(CASE WHEN ok = 1 THEN latency_ms END) AS max_latency_ms
       FROM uptime_checks
       WHERE ${conditions.join(" AND ")}
       GROUP BY substr(checked_at, 1, 13)
       ORDER BY bucket ASC`
    )
    .bind(...bindings)
    .all<HourlyLatencyRow>();
  return res.results;
}

/**
 * Obtiene únicamente incidencias de disponibilidad (`downtime`) sin metadatos internos.
 */
export async function listPublicAutoDowntimeIncidents(
  db: D1Database,
  sinceIso: string,
  limit = 60
): Promise<SafeDowntimeIncidentRow[]> {
  const res = await db
    .prepare(
      `SELECT id, site_id, severity, status, title, started_at, last_seen_at, resolved_at, metadata_json
       FROM incidents
       WHERE (category = 'downtime' OR fingerprint LIKE 'downtime:%')
         AND (status IN ('open', 'investigating') OR started_at >= ?)
       ORDER BY CASE status WHEN 'open' THEN 1 WHEN 'investigating' THEN 2 ELSE 3 END,
                started_at DESC
       LIMIT ?`
    )
    .bind(sinceIso, limit)
    .all<SafeDowntimeIncidentRow>();
  return res.results;
}

export async function listPublicIncidentsSince(
  db: D1Database,
  sinceIso: string,
  limit = 50
): Promise<PublicIncidentRow[]> {
  try {
    const res = await db
      .prepare(
        `SELECT * FROM public_incidents
         WHERE status != 'resolved' OR started_at >= ?
         ORDER BY CASE status WHEN 'resolved' THEN 2 ELSE 1 END, updated_at DESC
         LIMIT ?`
      )
      .bind(sinceIso, limit)
      .all<PublicIncidentRow>();
    return res.results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

export async function listPublicIncidentUpdatesByIds(
  db: D1Database,
  incidentIds: string[]
): Promise<PublicIncidentUpdateRow[]> {
  if (incidentIds.length === 0) return [];
  try {
    const safeIds = incidentIds.slice(0, 60);
    const placeholders = safeIds.map(() => "?").join(", ");
    const res = await db
      .prepare(
        `SELECT * FROM public_incident_updates
         WHERE incident_id IN (${placeholders})
         ORDER BY created_at DESC`
      )
      .bind(...safeIds)
      .all<PublicIncidentUpdateRow>();
    return res.results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

export async function createPublicIncident(
  db: D1Database,
  params: {
    id: string;
    updateId: string;
    title: string;
    impact: PublicIncidentImpact;
    status: PublicIncidentStatus;
    message: string;
    affectedComponents: string[];
    now: string;
  }
): Promise<PublicIncidentRow> {
  const resolvedAt = params.status === "resolved" ? params.now : null;
  const affectedJson = JSON.stringify(params.affectedComponents);

  await db
    .prepare(
      `INSERT INTO public_incidents
         (id, title, impact, status, affected_components_json, started_at, updated_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.id,
      params.title,
      params.impact,
      params.status,
      affectedJson,
      params.now,
      params.now,
      resolvedAt
    )
    .run();

  await db
    .prepare(
      `INSERT INTO public_incident_updates (id, incident_id, status, message, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(params.updateId, params.id, params.status, params.message, params.now)
    .run();

  return {
    id: params.id,
    title: params.title,
    impact: params.impact,
    status: params.status,
    affected_components_json: affectedJson,
    started_at: params.now,
    updated_at: params.now,
    resolved_at: resolvedAt,
  };
}

export async function appendPublicIncidentUpdate(
  db: D1Database,
  params: {
    incidentId: string;
    updateId: string;
    status: PublicIncidentStatus;
    message: string;
    now: string;
  }
): Promise<boolean> {
  const resolvedAt = params.status === "resolved" ? params.now : null;
  const upd = await db
    .prepare(
      `UPDATE public_incidents
       SET status = ?, updated_at = ?, resolved_at = COALESCE(?, resolved_at)
       WHERE id = ?`
    )
    .bind(params.status, params.now, resolvedAt, params.incidentId)
    .run();

  if ((upd.meta?.changes ?? 0) === 0) return false;

  await db
    .prepare(
      `INSERT INTO public_incident_updates (id, incident_id, status, message, created_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(params.updateId, params.incidentId, params.status, params.message, params.now)
    .run();

  return true;
}

export async function listScheduledMaintenances(
  db: D1Database,
  sinceIso: string,
  limit = 20
): Promise<ScheduledMaintenanceRow[]> {
  try {
    const res = await db
      .prepare(
        `SELECT * FROM scheduled_maintenances
         WHERE status IN ('scheduled', 'in_progress') OR scheduled_until >= ?
         ORDER BY CASE status WHEN 'in_progress' THEN 1 WHEN 'scheduled' THEN 2 ELSE 3 END,
                  scheduled_for ASC
         LIMIT ?`
      )
      .bind(sinceIso, limit)
      .all<ScheduledMaintenanceRow>();
    return res.results;
  } catch (err) {
    if (isMissingTableError(err)) return [];
    throw err;
  }
}

export async function createScheduledMaintenance(
  db: D1Database,
  params: {
    id: string;
    title: string;
    description: string;
    status: MaintenanceStatus;
    affectedComponents: string[];
    scheduledFor: string;
    scheduledUntil: string;
    now: string;
  }
): Promise<ScheduledMaintenanceRow> {
  const affectedJson = JSON.stringify(params.affectedComponents);
  await db
    .prepare(
      `INSERT INTO scheduled_maintenances
         (id, title, description, status, affected_components_json, scheduled_for, scheduled_until, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      params.id,
      params.title,
      params.description,
      params.status,
      affectedJson,
      params.scheduledFor,
      params.scheduledUntil,
      params.now,
      params.now
    )
    .run();

  return {
    id: params.id,
    title: params.title,
    description: params.description,
    status: params.status,
    affected_components_json: affectedJson,
    scheduled_for: params.scheduledFor,
    scheduled_until: params.scheduledUntil,
    created_at: params.now,
    updated_at: params.now,
  };
}

export async function updateScheduledMaintenanceStatus(
  db: D1Database,
  id: string,
  status: MaintenanceStatus,
  now: string
): Promise<boolean> {
  const res = await db
    .prepare(
      `UPDATE scheduled_maintenances
       SET status = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(status, now, id)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}
