/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/services/dashboard.service.ts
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
 * Servicio de Dominio — Agregación de Métricas y Resumen del Dashboard
 * ============================================================================
 * Calcula los KPIs globales (Uptime 24h, latencia media, incidencias activas,
 * eventos de seguridad) y arma el estado detallado de cada dominio permitido.
 */

import {
  countActiveIncidentsGrouped,
  getAverageMttrMinutes30d,
  listRecentIncidentsForBars,
  type IncidentBarWindowRow,
} from "../repositories/incidents.repo";
import { countSecurityEventsSinceBySite } from "../repositories/security-events.repo";
import {
  getAllSiteRuntimeStates,
  listRecentUptimeChecksSince,
} from "../repositories/uptime.repo";
import { getConfiguredSites } from "../security/allowlist";
import type { AuthContext, Env, IncidentSeverity, UptimeCheckRow } from "../types";

const SEVERITY_ORDER: Record<IncidentSeverity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function getRecoveredEndMs(inc: IncidentBarWindowRow): number | null {
  if (!inc.metadata_json) return null;
  try {
    const parsed = JSON.parse(inc.metadata_json) as Record<string, unknown>;
    if (typeof parsed.autoRecoveredAt === "string" && parsed.autoRecoveredAt.length > 0) {
      const ms = Date.parse(parsed.autoRecoveredAt);
      return Number.isFinite(ms) ? ms : null;
    }
  } catch {
    return null;
  }
  return null;
}

function findWorstIncidentForTimestamp(
  incidents: IncidentBarWindowRow[],
  checkMs: number,
  nowMs: number
): IncidentBarWindowRow | null {
  let worst: IncidentBarWindowRow | null = null;
  const toleranceMs = 90_000;
  for (const inc of incidents) {
    const startMs = Date.parse(inc.started_at);
    const recoveredMs = getRecoveredEndMs(inc);
    const endMs = inc.resolved_at
      ? Date.parse(inc.resolved_at)
      : recoveredMs !== null
        ? recoveredMs
        : inc.status === "resolved"
          ? Date.parse(inc.last_seen_at)
          : nowMs;
    if (!Number.isFinite(startMs)) continue;
    const effectiveEnd = Number.isFinite(endMs) ? Math.max(startMs, endMs) : nowMs;
    if (checkMs >= startMs - toleranceMs && checkMs <= effectiveEnd + toleranceMs) {
      if (!worst || SEVERITY_ORDER[inc.severity] > SEVERITY_ORDER[worst.severity]) {
        worst = inc;
      }
    }
  }
  return worst;
}

export async function buildDashboardOverview(env: Env, auth: AuthContext) {
  const sites = getConfiguredSites(env);
  const nowMs = Date.now();
  const since24h = new Date(nowMs - 24 * 3600_000).toISOString();
  const since30d = new Date(nowMs - 30 * 86_400_000).toISOString();

  const [
    runtimeRows,
    uptimeRows,
    openIncidentGroups,
    recentIncidents,
    securityCounts,
    mttrMinutes30d,
  ] = await Promise.all([
    getAllSiteRuntimeStates(env.DB),
    listRecentUptimeChecksSince(env.DB, since24h, 1500),
    countActiveIncidentsGrouped(env.DB),
    listRecentIncidentsForBars(env.DB, since24h, 100),
    countSecurityEventsSinceBySite(env.DB, since24h),
    getAverageMttrMinutes30d(env.DB, since30d),
  ]);

  const runtimeMap = new Map(runtimeRows.map((r) => [r.site_id, r]));
  const secMap = new Map(securityCounts.map((r) => [r.site_id, r.count]));
  const incidentsBySite = new Map<string, IncidentBarWindowRow[]>();
  for (const inc of recentIncidents) {
    const list = incidentsBySite.get(inc.site_id) ?? [];
    list.push(inc);
    incidentsBySite.set(inc.site_id, list);
  }

  const checksBySite = new Map<string, UptimeCheckRow[]>();
  for (const row of uptimeRows) {
    const list = checksBySite.get(row.site_id) ?? [];
    list.push(row);
    checksBySite.set(row.site_id, list);
  }

  let totalChecks = 0;
  let totalOkChecks = 0;
  let totalLatencySum = 0;
  let totalLatencyCount = 0;
  let totalOpenIncidents = 0;
  let criticalIncidents = 0;
  let totalSecurityEvents24h = 0;

  const siteSummaries = sites.map((site) => {
    const checks = checksBySite.get(site.id) ?? [];
    const runtime = runtimeMap.get(site.id);
    const okCount = checks.filter((ch) => ch.ok === 1).length;
    const uptime24h =
      checks.length > 0 ? Number(((okCount / checks.length) * 100).toFixed(2)) : null;

    const validLatencies = checks.filter((ch) => ch.ok === 1).map((ch) => ch.latency_ms);
    const avgLatencyMs =
      validLatencies.length > 0
        ? Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
        : null;

    totalChecks += checks.length;
    totalOkChecks += okCount;
    for (const ms of validLatencies) {
      totalLatencySum += ms;
      totalLatencyCount += 1;
    }

    const siteOpenRows = openIncidentGroups.filter((r) => r.site_id === site.id);
    const openIncidentsCount = siteOpenRows.reduce((acc, r) => acc + r.count, 0);
    const siteCriticals = siteOpenRows
      .filter((r) => r.severity === "critical")
      .reduce((acc, r) => acc + r.count, 0);
    const hasActiveAttack = siteOpenRows.some(
      (r) => r.category === "attack" && (r.severity === "high" || r.severity === "critical")
    );

    totalOpenIncidents += openIncidentsCount;
    criticalIncidents += siteCriticals;

    const securityEvents24h = secMap.get(site.id) ?? 0;
    totalSecurityEvents24h += securityEvents24h;

    const latestCheck = checks[0] ?? null;
    const hasOpenDowntime = siteOpenRows.some((r) => r.category === "downtime");
    let status = runtime?.last_status ?? "unknown";
    if (status === "down" && !hasOpenDowntime && latestCheck?.ok === 1) {
      status = latestCheck.latency_ms > site.latencyWarnMs ? "degraded" : "up";
    }
    if (status === "up" && hasActiveAttack) {
      status = "under_attack";
    }

    const mutedUntil =
      runtime?.muted_until && new Date(runtime.muted_until).getTime() > nowMs
        ? runtime.muted_until
        : null;

    // Presupuesto mensual SLA 99.9% = 43.2 minutos permitidos de indisponibilidad al mes
    const failedChecks = checks.length - okCount;
    const slaBudgetRemainingPct =
      checks.length > 0
        ? Math.max(0, Math.min(100, Math.round(((43.2 - failedChecks) / 43.2) * 100)))
        : 100;

    return {
      id: site.id,
      name: site.name,
      domain: site.domain,
      allowedHosts: site.allowedHosts,
      checkUrl: site.checkUrl,
      status,
      mutedUntil,
      slaBudgetRemainingPct,
      uptime24h,
      avgLatencyMs,
      lastLatencyMs: latestCheck?.latency_ms ?? null,
      lastStatusCode: latestCheck?.status_code ?? null,
      lastCheckedAt: runtime?.last_checked_at ?? latestCheck?.checked_at ?? null,
      securityScore: latestCheck?.security_score ?? 100,
      openIncidentsCount,
      securityEvents24h,
      hasCloudflareZone: Boolean(site.cloudflareZoneId?.trim()),
      hasVercelProject: Boolean(site.vercelProjectId?.trim()),
      lastVercelState: site.vercelProjectId?.trim()
        ? (runtime?.last_vercel_deployment_state ?? null)
        : null,
      provider: site.provider ?? null,
      recentBars: checks
        .slice(0, 24)
        .reverse()
        .map((ch) => {
          const checkMs = Date.parse(ch.checked_at);
          const matchedInc = Number.isFinite(checkMs)
            ? findWorstIncidentForTimestamp(incidentsBySite.get(site.id) ?? [], checkMs, nowMs)
            : null;
          let barStatus: "ok" | "degraded" | "outage" | "maintenance" = "ok";
          if (ch.ok !== 1) {
            barStatus = "outage";
          } else if (
            matchedInc &&
            matchedInc.category === "downtime" &&
            (matchedInc.severity === "critical" || matchedInc.severity === "high")
          ) {
            barStatus = "outage";
          } else if (
            ch.latency_ms > site.latencyWarnMs ||
            (matchedInc !== null && matchedInc.category === "downtime")
          ) {
            barStatus = "degraded";
          } else if (mutedUntil && Number.isFinite(checkMs) && checkMs <= Date.parse(mutedUntil)) {
            barStatus = "maintenance";
          }
          return {
            checkedAt: ch.checked_at,
            ok: ch.ok === 1,
            latencyMs: ch.latency_ms,
            statusCode: ch.status_code,
            status: barStatus,
            incidentTitle: matchedInc?.title ?? null,
            incidentSeverity: matchedInc?.severity ?? null,
          };
        }),
    };
  });

  const globalUptime24h =
    totalChecks > 0 ? Number(((totalOkChecks / totalChecks) * 100).toFixed(2)) : null;
  const globalAvgLatencyMs =
    totalLatencyCount > 0 ? Math.round(totalLatencySum / totalLatencyCount) : null;

  return {
    auth,
    integrations: {
      cloudflareConfigured: Boolean(env.CLOUDFLARE_API_TOKEN),
      vercelConfigured: Boolean(env.VERCEL_API_TOKEN),
      telegramConfigured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      discordConfigured: Boolean(env.DISCORD_WEBHOOK_URL),
      ingestSecretsConfigured: Boolean(env.SITE_SECRETS_JSON),
      cfAccessVerifiedConfigured: Boolean(env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD),
    },
    kpis: {
      totalSites: sites.length,
      globalUptime24h,
      globalAvgLatencyMs,
      openIncidents: totalOpenIncidents,
      criticalIncidents,
      securityEvents24h: totalSecurityEvents24h,
      mttrMinutes30d,
    },
    sites: siteSummaries,
  };
}
