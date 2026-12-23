/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/services/status.service.ts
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
 * Servicio de Dominio — Página Pública de Estado (`status.dominio.com`)
 * ============================================================================
 * Construye la vista pública completamente libre de secretos, IPs, cabeceras
 * internas, reglas WAF o notas privadas SRE.
 * Soporta tanto producción real (Cloudflare D1 + `sites.config.ts`) como
 * Modo Demo público (`DEMO_MODE=true`).
 */

import type { SiteComponentKind } from "../../config/sites.config";
import { listIncidentNotesByIncidentIds } from "../repositories/notes.repo";
import {
  getDailyUptimeAggregates,
  getHourlyLatencySeries,
  getUptime24hSiteSummaries,
  listPublicAutoDowntimeIncidents,
  listPublicIncidentsSince,
  listPublicIncidentUpdatesByIds,
  listScheduledMaintenances,
  type DailyUptimeAggregateRow,
} from "../repositories/status.repo";
import { getAllSiteRuntimeStates } from "../repositories/uptime.repo";
import { getConfiguredSites } from "../security/allowlist";
import type {
  Env,
  MaintenanceStatus,
  PublicComponentStatus,
  PublicIncidentImpact,
  PublicIncidentStatus,
  SiteOperationalStatus,
} from "../types";

export interface PublicDailyBar {
  date: string;
  status: "operational" | "degraded" | "outage" | "maintenance" | "no_data";
  uptimePct: number | null;
  totalChecks: number;
  failedChecks: number;
  avgLatencyMs: number | null;
  incidentsCount?: number;
  incidentSummary?: string | null;
  incidentDetails?: string[];
}

export interface PublicServiceComponent {
  id: string;
  siteId: string;
  name: string;
  domain: string;
  description: string;
  group: string;
  kind: SiteComponentKind;
  status: PublicComponentStatus;
  uptime24h: number | null;
  uptime30d: number | null;
  uptime90d: number | null;
  avgLatencyMs: number | null;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  dailyHistory: PublicDailyBar[];
}

export interface PublicServiceGroup {
  name: string;
  status: PublicComponentStatus;
  uptime90d: number | null;
  components: PublicServiceComponent[];
}

export interface PublicIncidentTimelineItem {
  id: string;
  status: PublicIncidentStatus;
  message: string;
  createdAt: string;
}

export interface PublicIncidentView {
  id: string;
  title: string;
  impact: PublicIncidentImpact;
  status: PublicIncidentStatus;
  source: "manual" | "automated";
  affectedComponents: Array<{ id: string; name: string }>;
  startedAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  durationMinutes: number | null;
  updates: PublicIncidentTimelineItem[];
}

export interface PublicMaintenanceView {
  id: string;
  title: string;
  description: string;
  status: MaintenanceStatus;
  affectedComponents: Array<{ id: string; name: string }>;
  scheduledFor: string;
  scheduledUntil: string;
}

export interface PublicLatencyPoint {
  bucket: string;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  availabilityPct: number | null;
}

export interface PublicStatusSummary {
  page: {
    title: string;
    subtitle: string;
    brandUrl: string | null;
    statusDomain: string;
    timezone: string;
    updatedAt: string;
    isDemo: boolean;
  };
  overallStatus: PublicComponentStatus;
  overallMessage: string;
  metrics: {
    uptime90d: number | null;
    uptime30d: number | null;
    uptime24h: number | null;
    avgLatencyMs: number | null;
    operationalCount: number;
    totalComponents: number;
    activeIncidentsCount: number;
    activeMaintenancesCount: number;
  };
  groups: PublicServiceGroup[];
  latencySeries: PublicLatencyPoint[];
  activeIncidents: PublicIncidentView[];
  pastIncidents: PublicIncidentView[];
  maintenances: PublicMaintenanceView[];
}

const STATUS_SEVERITY_ORDER: Record<PublicComponentStatus, number> = {
  operational: 0,
  under_maintenance: 1,
  degraded_performance: 2,
  partial_outage: 3,
  major_outage: 4,
};

function worstStatus(a: PublicComponentStatus, b: PublicComponentStatus): PublicComponentStatus {
  return STATUS_SEVERITY_ORDER[b] > STATUS_SEVERITY_ORDER[a] ? b : a;
}

export function getOverallBannerMessage(status: PublicComponentStatus): string {
  switch (status) {
    case "operational":
      return "Todos los sistemas operativos";
    case "under_maintenance":
      return "Mantenimiento programado en curso";
    case "degraded_performance":
      return "Rendimiento degradado en algunos servicios";
    case "partial_outage":
      return "Interrupción parcial del servicio";
    case "major_outage":
      return "Interrupción mayor detectada";
  }
}

function mapRuntimeToPublicStatus(
  runtimeStatus: SiteOperationalStatus | undefined,
  isInMaintenance: boolean
): PublicComponentStatus {
  if (isInMaintenance) return "under_maintenance";
  switch (runtimeStatus) {
    case "down":
      return "major_outage";
    case "degraded":
      return "degraded_performance";
    case "under_attack":
      // No filtramos detalles de ataques en el panel público; si responde lento o normal, lo mostramos de forma neutral.
      return "operational";
    case "up":
    case "unknown":
    default:
      return "operational";
  }
}

function generateLastNDays(days: number, nowMs: number): string[] {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(nowMs - i * 86_400_000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

const BAR_SEVERITY_RANK: Record<PublicDailyBar["status"], number> = {
  no_data: 0,
  operational: 1,
  maintenance: 2,
  degraded: 3,
  outage: 4,
};

function worstBarStatus(
  a: PublicDailyBar["status"],
  b: PublicDailyBar["status"]
): PublicDailyBar["status"] {
  return BAR_SEVERITY_RANK[b] > BAR_SEVERITY_RANK[a] ? b : a;
}

interface DayEventSummary {
  status: PublicDailyBar["status"];
  count: number;
  summary: string | null;
  details: string[];
}

function expandIsoRangeToUtcDays(
  startIso: string,
  endIso: string,
  minDay: string,
  maxDay: string
): string[] {
  const startMs = Date.parse(startIso);
  const endMs = Date.parse(endIso);
  if (!Number.isFinite(startMs)) return [];
  const effectiveEndMs = Number.isFinite(endMs) && endMs >= startMs ? endMs : startMs;

  const startDay = new Date(startMs).toISOString().slice(0, 10);
  const endDay = new Date(effectiveEndMs).toISOString().slice(0, 10);
  const clampedStart = startDay < minDay ? minDay : startDay;
  const clampedEnd = endDay > maxDay ? maxDay : endDay;
  if (clampedStart > clampedEnd) return [];

  const days: string[] = [];
  let cursor = Date.parse(`${clampedStart}T00:00:00.000Z`);
  const endCursor = Date.parse(`${clampedEnd}T00:00:00.000Z`);
  let guard = 0;
  while (cursor <= endCursor && guard < 95) {
    days.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86_400_000;
    guard += 1;
  }
  return days;
}

function buildDailyHistoryFromAggregates(
  dayList: string[],
  aggregates: Map<string, DailyUptimeAggregateRow>,
  dayEvents?: Map<string, DayEventSummary>
): {
  bars: PublicDailyBar[];
  uptime90d: number | null;
  uptime30d: number | null;
} {
  let total90 = 0;
  let ok90 = 0;
  let total30 = 0;
  let ok30 = 0;
  const last30Start = dayList.length - 30;

  const bars: PublicDailyBar[] = dayList.map((day, idx) => {
    const row = aggregates.get(day);
    const ev = dayEvents?.get(day);

    if (!row || row.total_checks === 0) {
      return {
        date: day,
        status: ev ? ev.status : "no_data",
        uptimePct: null,
        totalChecks: 0,
        failedChecks: 0,
        avgLatencyMs: null,
        incidentsCount: ev?.count ?? 0,
        incidentSummary: ev?.summary ?? null,
        incidentDetails: ev?.details ?? [],
      };
    }

    total90 += row.total_checks;
    ok90 += row.ok_checks;
    if (idx >= last30Start) {
      total30 += row.total_checks;
      ok30 += row.ok_checks;
    }

    const failed = Math.max(0, row.total_checks - row.ok_checks);
    const pct = Number(((row.ok_checks / row.total_checks) * 100).toFixed(2));
    let status: PublicDailyBar["status"] = "operational";
    if (pct < 95) status = "outage";
    else if (pct < 99.5 || failed >= 2) status = "degraded";

    if (ev) {
      status = worstBarStatus(status, ev.status);
    }

    return {
      date: day,
      status,
      uptimePct: pct,
      totalChecks: row.total_checks,
      failedChecks: failed,
      avgLatencyMs: row.avg_latency_ms,
      incidentsCount: ev?.count ?? 0,
      incidentSummary: ev?.summary ?? null,
      incidentDetails: ev?.details ?? [],
    };
  });

  return {
    bars,
    uptime90d: total90 > 0 ? Number(((ok90 / total90) * 100).toFixed(2)) : null,
    uptime30d: total30 > 0 ? Number(((ok30 / total30) * 100).toFixed(2)) : null,
  };
}

function parseJsonStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string")
      : [];
  } catch {
    return [];
  }
}

function sanitizeAutoIncidentTitle(rawTitle: string, siteName: string): string {
  const lower = rawTitle.toLowerCase();
  if (lower.includes("latencia")) {
    return `Latencia elevada detectada en ${siteName}`;
  }
  return `Interrupción de disponibilidad en ${siteName}`;
}

function durationInMinutes(startedAt: string, resolvedAt: string | null): number | null {
  if (!resolvedAt) return null;
  const diff = new Date(resolvedAt).getTime() - new Date(startedAt).getTime();
  if (!Number.isFinite(diff) || diff < 0) return null;
  return Math.max(1, Math.round(diff / 60_000));
}

/**
 * Construye el resumen público completo en producción desde D1.
 */
export async function buildPublicStatusSummary(
  env: Env,
  requestUrl: string
): Promise<PublicStatusSummary> {
  const url = new URL(requestUrl);
  const statusDomain = url.hostname;

  if (env.DEMO_MODE === "true") {
    return buildDemoPublicStatusSummary(statusDomain);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const since90d = new Date(nowMs - 90 * 86_400_000).toISOString();
  const since30d = new Date(nowMs - 30 * 86_400_000).toISOString();
  const since24h = new Date(nowMs - 24 * 3600_000).toISOString();

  const publicSites = getConfiguredSites(env).filter((s) => s.public !== false);

  const [
    runtimeRows,
    dailyRows,
    summary24hRows,
    hourlyLatencyRows,
    autoDowntimes,
    manualIncidents,
    maintenancesRows,
  ] = await Promise.all([
    getAllSiteRuntimeStates(env.DB),
    getDailyUptimeAggregates(env.DB, since90d),
    getUptime24hSiteSummaries(env.DB, since24h),
    getHourlyLatencySeries(env.DB, since24h),
    listPublicAutoDowntimeIncidents(env.DB, since30d, 60),
    listPublicIncidentsSince(env.DB, since30d, 50),
    listScheduledMaintenances(env.DB, since30d, 20),
  ]);

  const [manualUpdates, autoIncidentNotes] = await Promise.all([
    listPublicIncidentUpdatesByIds(
      env.DB,
      manualIncidents.map((i) => i.id)
    ),
    listIncidentNotesByIncidentIds(
      env.DB,
      autoDowntimes.map((a) => a.id)
    ),
  ]);
  const updatesByIncident = new Map<string, PublicIncidentTimelineItem[]>();
  for (const upd of manualUpdates) {
    const list = updatesByIncident.get(upd.incident_id) ?? [];
    list.push({
      id: upd.id,
      status: upd.status,
      message: upd.message,
      createdAt: upd.created_at,
    });
    updatesByIncident.set(upd.incident_id, list);
  }
  const notesByAutoIncident = new Map<string, Array<{ id: string; content: string; createdAt: string }>>();
  for (const note of autoIncidentNotes) {
    const list = notesByAutoIncident.get(note.incident_id) ?? [];
    // Nunca exponer `author` (correo del administrador) en la respuesta pública
    list.push({
      id: note.id,
      content: note.content,
      createdAt: note.created_at,
    });
    notesByAutoIncident.set(note.incident_id, list);
  }

  const runtimeMap = new Map(runtimeRows.map((r) => [r.site_id, r]));

  // Agrupar agregados diarios por site_id
  const dailyByKey = new Map<string, Map<string, DailyUptimeAggregateRow>>();
  for (const row of dailyRows) {
    let byDay = dailyByKey.get(row.site_id);
    if (!byDay) {
      byDay = new Map();
      dailyByKey.set(row.site_id, byDay);
    }
    byDay.set(row.day, row);
  }

  // Resumen agregado de últimas 24h por site_id
  const summary24hByKey = new Map(summary24hRows.map((row) => [row.site_id, row]));

  // Determinar componentes en mantenimiento activo
  const activeMaintenanceComponentIds = new Set<string>();
  for (const m of maintenancesRows) {
    const isNowInWindow =
      m.status === "in_progress" ||
      (m.status === "scheduled" &&
        new Date(m.scheduled_for).getTime() <= nowMs &&
        new Date(m.scheduled_until).getTime() >= nowMs);
    if (isNowInWindow) {
      for (const compId of parseJsonStringArray(m.affected_components_json)) {
        activeMaintenanceComponentIds.add(compId);
      }
    }
  }

  const dayList = generateLastNDays(90, nowMs);
  const minDay = dayList[0];
  const maxDay = dayList[dayList.length - 1];

  // Correlacionar incidencias (manuales y automáticas) y mantenimientos con las barras diarias
  const dayEventsByTarget = new Map<string, Map<string, DayEventSummary>>();
  const activeIncidentStatusByTarget = new Map<string, PublicComponentStatus>();

  const recordDayEvent = (
    targetKey: string,
    day: string,
    status: PublicDailyBar["status"],
    summary: string,
    countAsIncident: boolean
  ) => {
    let byDay = dayEventsByTarget.get(targetKey);
    if (!byDay) {
      byDay = new Map();
      dayEventsByTarget.set(targetKey, byDay);
    }
    const prev = byDay.get(day);
    if (!prev) {
      byDay.set(day, {
        status,
        count: countAsIncident ? 1 : 0,
        summary,
        details: [summary],
      });
      return;
    }
    const nextStatus = worstBarStatus(prev.status, status);
    const details = prev.details.includes(summary)
      ? prev.details
      : [...prev.details, summary].slice(0, 3);
    byDay.set(day, {
      status: nextStatus,
      count: prev.count + (countAsIncident ? 1 : 0),
      summary:
        BAR_SEVERITY_RANK[status] >= BAR_SEVERITY_RANK[prev.status]
          ? summary
          : prev.summary,
      details,
    });
  };

  for (const inc of manualIncidents) {
    const affectedIds = parseJsonStringArray(inc.affected_components_json);
    const targets = affectedIds.length > 0 ? affectedIds : ["*"];
    const barStatus: PublicDailyBar["status"] =
      inc.impact === "critical" || inc.impact === "major" ? "outage" : "degraded";
    const days = expandIsoRangeToUtcDays(
      inc.started_at,
      inc.resolved_at ?? nowIso,
      minDay,
      maxDay
    );
    for (const target of targets) {
      for (const day of days) {
        recordDayEvent(target, day, barStatus, inc.title, true);
      }
      if (inc.status !== "resolved") {
        const compStatus: PublicComponentStatus =
          inc.impact === "critical"
            ? "major_outage"
            : inc.impact === "major"
              ? "partial_outage"
              : "degraded_performance";
        const prev = activeIncidentStatusByTarget.get(target) ?? "operational";
        activeIncidentStatusByTarget.set(target, worstStatus(prev, compStatus));
      }
    }
  }

  const siteDisplayNameMap = new Map(publicSites.map((s) => [s.id, s.name]));
  for (const auto of autoDowntimes) {
    const barStatus: PublicDailyBar["status"] =
      auto.severity === "critical" || auto.severity === "high" ? "outage" : "degraded";
    const siteName = siteDisplayNameMap.get(auto.site_id) ?? auto.site_id;
    const label = sanitizeAutoIncidentTitle(auto.title, siteName);
    let autoEndIso = auto.resolved_at ?? nowIso;
    if (!auto.resolved_at && auto.metadata_json) {
      try {
        const parsed = JSON.parse(auto.metadata_json) as Record<string, unknown>;
        if (typeof parsed.autoRecoveredAt === "string" && parsed.autoRecoveredAt.length > 0) {
          autoEndIso = parsed.autoRecoveredAt;
        }
      } catch {
        // usar nowIso
      }
    }
    const days = expandIsoRangeToUtcDays(
      auto.started_at,
      autoEndIso,
      minDay,
      maxDay
    );
    for (const day of days) {
      recordDayEvent(auto.site_id, day, barStatus, label, true);
    }
  }

  for (const m of maintenancesRows) {
    const affectedIds = parseJsonStringArray(m.affected_components_json);
    const targets = affectedIds.length > 0 ? affectedIds : ["*"];
    // Solo marcar días ya transcurridos o activos hoy (no colorear días futuros)
    if (Date.parse(m.scheduled_for) > nowMs && m.status === "scheduled") continue;
    const days = expandIsoRangeToUtcDays(m.scheduled_for, m.scheduled_until, minDay, maxDay);
    for (const target of targets) {
      for (const day of days) {
        recordDayEvent(target, day, "maintenance", m.title, false);
      }
    }
  }

  const mergeDayEventsForComponent = (compId: string, siteId: string) => {
    const merged = new Map<string, DayEventSummary>();
    const sources = [
      dayEventsByTarget.get("*"),
      dayEventsByTarget.get(siteId),
      compId !== siteId ? dayEventsByTarget.get(compId) : undefined,
    ];
    for (const src of sources) {
      if (!src) continue;
      for (const [day, ev] of src.entries()) {
        const prev = merged.get(day);
        if (!prev) {
          merged.set(day, { ...ev, details: [...ev.details] });
        } else {
          const combinedDetails = [...prev.details];
          for (const d of ev.details) {
            if (!combinedDetails.includes(d) && combinedDetails.length < 3) {
              combinedDetails.push(d);
            }
          }
          merged.set(day, {
            status: worstBarStatus(prev.status, ev.status),
            count: prev.count + ev.count,
            summary:
              BAR_SEVERITY_RANK[ev.status] >= BAR_SEVERITY_RANK[prev.status]
                ? ev.summary
                : prev.summary,
            details: combinedDetails,
          });
        }
      }
    }
    return merged;
  };

  const allComponents: PublicServiceComponent[] = [];
  const componentNameMap = new Map<string, string>();

  const pushComponent = (params: {
    id: string;
    siteId: string;
    metricKey: string;
    name: string;
    domain: string;
    description: string;
    group: string;
    kind: SiteComponentKind;
  }) => {
    const runtime = runtimeMap.get(params.metricKey) ?? runtimeMap.get(params.siteId);
    const agg24h = summary24hByKey.get(params.metricKey) ?? summary24hByKey.get(params.siteId);
    const total24h = agg24h?.total_checks ?? 0;
    const ok24h = agg24h?.ok_checks ?? 0;
    const uptime24h =
      total24h > 0 ? Number(((ok24h / total24h) * 100).toFixed(2)) : null;

    const avgLatencyMs = agg24h?.avg_latency_ms ?? null;

    const aggMap = dailyByKey.get(params.metricKey) ?? dailyByKey.get(params.siteId) ?? new Map();
    const dayEvents = mergeDayEventsForComponent(params.id, params.siteId);
    const { bars, uptime90d, uptime30d } = buildDailyHistoryFromAggregates(
      dayList,
      aggMap,
      dayEvents
    );

    const isMutedMaintenance = Boolean(
      runtime?.muted_until && new Date(runtime.muted_until).getTime() > nowMs
    );
    const isInMaintenance =
      isMutedMaintenance ||
      activeMaintenanceComponentIds.has(params.id) ||
      activeMaintenanceComponentIds.has(params.siteId);

    let status = mapRuntimeToPublicStatus(runtime?.last_status, isInMaintenance);
    const manualActiveStatus =
      activeIncidentStatusByTarget.get(params.id) ??
      activeIncidentStatusByTarget.get(params.siteId) ??
      activeIncidentStatusByTarget.get("*");
    if (manualActiveStatus) {
      status = worstStatus(status, manualActiveStatus);
    }

    componentNameMap.set(params.id, params.name);
    allComponents.push({
      id: params.id,
      siteId: params.siteId,
      name: params.name,
      domain: params.domain,
      description: params.description,
      group: params.group,
      kind: params.kind,
      status,
      uptime24h,
      uptime30d,
      uptime90d,
      avgLatencyMs,
      lastLatencyMs: avgLatencyMs,
      lastCheckedAt: runtime?.last_checked_at ?? agg24h?.last_checked_at ?? null,
      dailyHistory: bars,
    });
  };

  for (const site of publicSites) {
    componentNameMap.set(site.id, site.name);
    if (site.components && site.components.length > 0) {
      for (const comp of site.components) {
        const compMetricKey = comp.checkUrl ? `comp:${site.id}:${comp.id}` : site.id;
        pushComponent({
          id: compMetricKey,
          siteId: site.id,
          metricKey: compMetricKey,
          name: comp.name,
          domain: site.domain,
          description: comp.description ?? site.description ?? `Servicio operativo en ${site.domain}`,
          group: comp.group ?? site.group ?? "Servicios Principales",
          kind: comp.kind ?? site.kind ?? "service",
        });
      }
    } else {
      pushComponent({
        id: site.id,
        siteId: site.id,
        metricKey: site.id,
        name: site.name,
        domain: site.domain,
        description: site.description ?? `Disponibilidad y respuesta HTTPS de ${site.domain}`,
        group: site.group ?? "Servicios Principales",
        kind: site.kind ?? "web",
      });
    }
  }

  // Agrupar componentes manteniendo orden de aparición
  const groupOrder: string[] = [];
  const groupMap = new Map<string, PublicServiceComponent[]>();
  for (const comp of allComponents) {
    if (!groupMap.has(comp.group)) {
      groupOrder.push(comp.group);
      groupMap.set(comp.group, []);
    }
    groupMap.get(comp.group)!.push(comp);
  }

  const groups: PublicServiceGroup[] = groupOrder.map((groupName) => {
    const comps = groupMap.get(groupName)!;
    let groupStatus: PublicComponentStatus = "operational";
    const uptimes = comps.map((c) => c.uptime90d).filter((v): v is number => v !== null);
    for (const c of comps) {
      groupStatus = worstStatus(groupStatus, c.status);
    }
    const uptime90d =
      uptimes.length > 0
        ? Number((uptimes.reduce((a, b) => a + b, 0) / uptimes.length).toFixed(2))
        : null;
    return {
      name: groupName,
      status: groupStatus,
      uptime90d,
      components: comps,
    };
  });

  // Construir incidencias públicas (manuales + automáticas sanitizadas de downtime)
  const publicSiteIds = new Set(publicSites.map((s) => s.id));
  const combinedIncidents: PublicIncidentView[] = [];

  for (const inc of manualIncidents) {
    const affectedIds = parseJsonStringArray(inc.affected_components_json);
    combinedIncidents.push({
      id: inc.id,
      title: inc.title,
      impact: inc.impact,
      status: inc.status,
      source: "manual",
      affectedComponents: affectedIds.map((id) => ({
        id,
        name: componentNameMap.get(id) ?? id,
      })),
      startedAt: inc.started_at,
      updatedAt: inc.updated_at,
      resolvedAt: inc.resolved_at,
      durationMinutes: durationInMinutes(inc.started_at, inc.resolved_at),
      updates: updatesByIncident.get(inc.id) ?? [],
    });
  }

  for (const auto of autoDowntimes) {
    if (!publicSiteIds.has(auto.site_id)) continue;
    const siteName = componentNameMap.get(auto.site_id) ?? auto.site_id;
    let autoRecoveredAt: string | null = null;
    if (auto.metadata_json) {
      try {
        const parsed = JSON.parse(auto.metadata_json) as Record<string, unknown>;
        if (typeof parsed.autoRecoveredAt === "string" && parsed.autoRecoveredAt.length > 0) {
          autoRecoveredAt = parsed.autoRecoveredAt;
        }
      } catch {
        autoRecoveredAt = null;
      }
    }

    const mappedStatus: PublicIncidentStatus =
      auto.status === "resolved"
        ? "resolved"
        : autoRecoveredAt
          ? "monitoring"
          : auto.status === "investigating"
            ? "investigating"
            : "identified";
    const mappedImpact: PublicIncidentImpact =
      auto.severity === "critical"
        ? "critical"
        : auto.severity === "high"
          ? "major"
          : "minor";

    const adminNotes = notesByAutoIncident.get(auto.id) ?? [];
    const updates: PublicIncidentTimelineItem[] = [];

    // 1. Detección inicial automatizada
    updates.push({
      id: `${auto.id}_init`,
      status: "identified",
      message: `Nuestro sistema de monitoreo detectó una anomalía de disponibilidad o respuesta en ${siteName}.`,
      createdAt: auto.started_at,
    });

    // 2. Recuperación técnica automática (si aplica)
    if (autoRecoveredAt && auto.status !== "resolved") {
      updates.push({
        id: `${auto.id}_mon`,
        status: "monitoring",
        message: `El monitoreo automatizado confirmó que ${siteName} volvió a responder normalmente. Monitoreando estabilidad.`,
        createdAt: autoRecoveredAt,
      });
    }

    // 3. Notas de investigación escritas por el equipo (se conservan durante y después de resolver)
    const recoveredMs = autoRecoveredAt ? Date.parse(autoRecoveredAt) : NaN;
    adminNotes.forEach((note, idx) => {
      const isLastNote = idx === adminNotes.length - 1;
      const noteMs = Date.parse(note.createdAt);
      let noteStatus: PublicIncidentStatus = "investigating";
      if (auto.status === "resolved" && isLastNote) {
        noteStatus = "resolved";
      } else if (Number.isFinite(recoveredMs) && Number.isFinite(noteMs) && noteMs >= recoveredMs) {
        noteStatus = "monitoring";
      }
      updates.push({
        id: note.id,
        status: noteStatus,
        message: note.content,
        createdAt: note.createdAt,
      });
    });

    // 4. Cierre automatizado si se resolvió sin notas escritas por el equipo
    if (auto.status === "resolved" && auto.resolved_at && adminNotes.length === 0) {
      updates.push({
        id: `${auto.id}_res`,
        status: "resolved",
        message: `El monitoreo automatizado confirmó la recuperación normal del servicio ${siteName}.`,
        createdAt: auto.resolved_at,
      });
    }

    // Orden cronológico inverso (más reciente primero)
    updates.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const effectiveEnd = auto.resolved_at ?? autoRecoveredAt;
    combinedIncidents.push({
      id: auto.id,
      title: sanitizeAutoIncidentTitle(auto.title, siteName),
      impact: mappedImpact,
      status: mappedStatus,
      source: "automated",
      affectedComponents: [{ id: auto.site_id, name: siteName }],
      startedAt: auto.started_at,
      updatedAt: updates[0]?.createdAt ?? auto.resolved_at ?? auto.last_seen_at,
      resolvedAt: auto.resolved_at,
      durationMinutes: durationInMinutes(auto.started_at, effectiveEnd),
      updates,
    });
  }

  combinedIncidents.sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
  );

  const activeIncidents = combinedIncidents.filter((i) => i.status !== "resolved");
  const pastIncidents = combinedIncidents.filter((i) => i.status === "resolved");

  const maintenances: PublicMaintenanceView[] = maintenancesRows.map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    status: m.status,
    affectedComponents: parseJsonStringArray(m.affected_components_json).map((id) => ({
      id,
      name: componentNameMap.get(id) ?? id,
    })),
    scheduledFor: m.scheduled_for,
    scheduledUntil: m.scheduled_until,
  }));

  // Calcular estado global (incidencias en estado "monitoring" tras recuperación no marcan caída mayor)
  let overallStatus: PublicComponentStatus = "operational";
  for (const comp of allComponents) {
    overallStatus = worstStatus(overallStatus, comp.status);
  }
  for (const inc of activeIncidents) {
    if (inc.status === "monitoring") continue;
    if (inc.impact === "critical") overallStatus = worstStatus(overallStatus, "major_outage");
    else if (inc.impact === "major") overallStatus = worstStatus(overallStatus, "partial_outage");
    else if (inc.impact === "minor")
      overallStatus = worstStatus(overallStatus, "degraded_performance");
  }

  const operationalCount = allComponents.filter((c) => c.status === "operational").length;
  const uptimes90 = allComponents.map((c) => c.uptime90d).filter((v): v is number => v !== null);
  const uptimes30 = allComponents.map((c) => c.uptime30d).filter((v): v is number => v !== null);
  const uptimes24 = allComponents.map((c) => c.uptime24h).filter((v): v is number => v !== null);
  const latencies = allComponents.map((c) => c.avgLatencyMs).filter((v): v is number => v !== null);

  const avg = (arr: number[], decimals = 2) =>
    arr.length > 0
      ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(decimals))
      : null;

  const latencySeries: PublicLatencyPoint[] = hourlyLatencyRows.map((row) => ({
    bucket: row.bucket,
    avgLatencyMs: row.avg_latency_ms,
    p95LatencyMs: row.max_latency_ms,
    availabilityPct:
      row.total_checks > 0
        ? Number(((row.ok_checks / row.total_checks) * 100).toFixed(2))
        : null,
  }));

  return {
    page: {
      title: env.STATUS_PAGE_TITLE?.trim() || "Estado del Sistema",
      subtitle:
        env.STATUS_PAGE_SUBTITLE?.trim() ||
        "Disponibilidad en tiempo real de plataformas web, APIs y herramientas",
      brandUrl: env.STATUS_PAGE_BRAND_URL?.trim() || null,
      statusDomain,
      timezone: "UTC",
      updatedAt: nowIso,
      isDemo: false,
    },
    overallStatus,
    overallMessage: getOverallBannerMessage(overallStatus),
    metrics: {
      uptime90d: avg(uptimes90, 2),
      uptime30d: avg(uptimes30, 2),
      uptime24h: avg(uptimes24, 2),
      avgLatencyMs: latencies.length > 0 ? Math.round(avg(latencies, 0)!) : null,
      operationalCount,
      totalComponents: allComponents.length,
      activeIncidentsCount: activeIncidents.length,
      activeMaintenancesCount: maintenances.filter((m) => m.status !== "completed").length,
    },
    groups,
    latencySeries,
    activeIncidents,
    pastIncidents,
    maintenances,
  };
}

export async function buildPublicLatencySeries(
  env: Env,
  componentId?: string,
  hours = 24
): Promise<PublicLatencyPoint[]> {
  const safeHours = Math.min(168, Math.max(1, hours));

  if (env.DEMO_MODE === "true") {
    return buildDemoLatencySeries(componentId, safeHours);
  }

  const sinceIso = new Date(Date.now() - safeHours * 3600_000).toISOString();
  const rows = await getHourlyLatencySeries(
    env.DB,
    sinceIso,
    componentId && componentId !== "all" ? componentId : undefined
  );
  return rows.map((row) => ({
    bucket: row.bucket,
    avgLatencyMs: row.avg_latency_ms,
    p95LatencyMs: row.max_latency_ms,
    availabilityPct:
      row.total_checks > 0
        ? Number(((row.ok_checks / row.total_checks) * 100).toFixed(2))
        : null,
  }));
}

function estimateBadgeTextWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (ch === " ") width += 3.2;
    else if ("iltfrjI1.,!|".includes(ch)) width += 3.6;
    else if ("mwMW@".includes(ch)) width += 8.6;
    else if (ch >= "A" && ch <= "Z") width += 6.9;
    else width += 5.95;
  }
  return Math.ceil(width);
}

/**
 * Genera una insignia SVG embebible (para README, footers y apps externas).
 * Soporta `?lang=es|en` y `?theme=dark|light`.
 */
export function renderStatusBadgeSvg(
  status: PublicComponentStatus,
  options: { lang?: "es" | "en"; theme?: "dark" | "light" } = {}
): string {
  const lang = options.lang === "en" ? "en" : "es";
  const isLight = options.theme === "light";

  const labels: Record<"es" | "en", Record<PublicComponentStatus, string>> = {
    es: {
      operational: "Todos operativos",
      under_maintenance: "En mantenimiento",
      degraded_performance: "Degradado",
      partial_outage: "Interrupción parcial",
      major_outage: "Interrupción mayor",
    },
    en: {
      operational: "All operational",
      under_maintenance: "Maintenance",
      degraded_performance: "Degraded",
      partial_outage: "Partial outage",
      major_outage: "Major outage",
    },
  };

  const palette: Record<PublicComponentStatus, { dot: string; tint: string }> = {
    operational: { dot: isLight ? "#0f9f68" : "#3ecf8e", tint: isLight ? "#0f9f68" : "#3ecf8e" },
    under_maintenance: { dot: isLight ? "#2f6fe4" : "#6c9bff", tint: isLight ? "#2f6fe4" : "#6c9bff" },
    degraded_performance: { dot: isLight ? "#b86e00" : "#f5a524", tint: isLight ? "#b86e00" : "#f5a524" },
    partial_outage: { dot: isLight ? "#d92d3a" : "#f2555a", tint: isLight ? "#d92d3a" : "#f2555a" },
    major_outage: { dot: isLight ? "#d92d3a" : "#f2555a", tint: isLight ? "#d92d3a" : "#f2555a" },
  };

  const label = labels[lang][status];
  const { dot, tint } = palette[status];
  const leftText = "status";
  const leftWidth = 48;
  const dotX = leftWidth + 13;
  const textX = leftWidth + 23;
  const labelWidth = estimateBadgeTextWidth(label);
  const rightPadding = 11;
  const totalWidth = textX + labelWidth + rightPadding;
  const rightWidth = totalWidth - leftWidth;

  const bgTop = isLight ? "#ffffff" : "#16161a";
  const bgBottom = isLight ? "#f4f4f6" : "#0e0e11";
  const borderStroke = isLight ? "rgba(24,24,27,0.14)" : "rgba(255,255,255,0.13)";
  const dividerStroke = isLight ? "rgba(24,24,27,0.10)" : "rgba(255,255,255,0.10)";
  const leftInk = isLight ? "#52525b" : "#9c9ca6";
  const rightInk = isLight ? "#18181b" : "#f1f1f3";
  const tintOpacity = isLight ? "0.10" : "0.14";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="24" viewBox="0 0 ${totalWidth} 24" role="img" aria-label="${leftText}: ${label}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${bgTop}"/>
      <stop offset="100%" stop-color="${bgBottom}"/>
    </linearGradient>
    <clipPath id="clip">
      <rect width="${totalWidth}" height="24" rx="6"/>
    </clipPath>
  </defs>
  <g clip-path="url(#clip)">
    <rect width="${totalWidth}" height="24" fill="url(#bg)"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="24" fill="${tint}" fill-opacity="${tintOpacity}"/>
    <line x1="${leftWidth}" y1="0" x2="${leftWidth}" y2="24" stroke="${dividerStroke}" stroke-width="1"/>
  </g>
  <rect x="0.5" y="0.5" width="${totalWidth - 1}" height="23" rx="5.5" fill="none" stroke="${borderStroke}"/>
  <circle cx="${dotX}" cy="12" r="5.5" fill="${dot}" fill-opacity="0.22"/>
  <circle cx="${dotX}" cy="12" r="3" fill="${dot}"/>
  <g font-family="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="11" letter-spacing="-0.01em">
    <text x="${leftWidth / 2}" y="15.5" text-anchor="middle" font-weight="500" fill="${leftInk}">${leftText}</text>
    <text x="${textX}" y="15.5" font-weight="600" fill="${rightInk}">${label}</text>
  </g>
</svg>`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Genera un feed RSS 2.0 estándar con incidencias públicas y mantenimientos.
 */
export function renderStatusRssXml(summary: PublicStatusSummary, origin: string): string {
  const items: string[] = [];

  for (const inc of [...summary.activeIncidents, ...summary.pastIncidents].slice(0, 25)) {
    const latestMsg = inc.updates[0]?.message ?? `Estado actual: ${inc.status}`;
    items.push(`    <item>
      <title>${escapeXml(`[${inc.status.toUpperCase()}] ${inc.title}`)}</title>
      <guid isPermaLink="false">${escapeXml(inc.id)}</guid>
      <pubDate>${new Date(inc.updatedAt).toUTCString()}</pubDate>
      <description>${escapeXml(latestMsg)}</description>
      <link>${escapeXml(`${origin}/status`)}</link>
    </item>`);
  }

  for (const m of summary.maintenances.slice(0, 10)) {
    items.push(`    <item>
      <title>${escapeXml(`[MANTENIMIENTO] ${m.title}`)}</title>
      <guid isPermaLink="false">${escapeXml(m.id)}</guid>
      <pubDate>${new Date(m.scheduledFor).toUTCString()}</pubDate>
      <description>${escapeXml(m.description)}</description>
      <link>${escapeXml(`${origin}/status`)}</link>
    </item>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(summary.page.title)}</title>
    <link>${escapeXml(`${origin}/status`)}</link>
    <description>${escapeXml(summary.page.subtitle)}</description>
    <lastBuildDate>${new Date(summary.page.updatedAt).toUTCString()}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>`;
}

/* ============================================================================
 * Generador determinista de Modo Demo Público (`DEMO_MODE=true`)
 * ============================================================================ */

function buildDemoDailyHistory(
  seedOffset: number,
  baseLatency: number,
  degradedDays: number[],
  outageDays: number[]
): { bars: PublicDailyBar[]; uptime90d: number; uptime30d: number } {
  const dayList = generateLastNDays(90, Date.now());
  let sum90 = 0;
  let sum30 = 0;

  const bars: PublicDailyBar[] = dayList.map((date, idx) => {
    const daysAgo = 89 - idx;
    const totalChecks = 1440;
    let failedChecks = 0;
    let status: PublicDailyBar["status"] = "operational";

    if (outageDays.includes(daysAgo)) {
      failedChecks = 28 + ((seedOffset + idx) % 15);
      status = "outage";
    } else if (degradedDays.includes(daysAgo)) {
      failedChecks = 6 + ((seedOffset + idx) % 8);
      status = "degraded";
    }

    const uptimePct = Number((((totalChecks - failedChecks) / totalChecks) * 100).toFixed(2));
    sum90 += uptimePct;
    if (idx >= 60) sum30 += uptimePct;

    return {
      date,
      status,
      uptimePct,
      totalChecks,
      failedChecks,
      avgLatencyMs: Math.round(baseLatency + Math.sin(idx * 0.45 + seedOffset) * 18),
    };
  });

  return {
    bars,
    uptime90d: Number((sum90 / 90).toFixed(2)),
    uptime30d: Number((sum30 / 30).toFixed(2)),
  };
}

function buildDemoLatencySeries(componentId: string | undefined, hours: number): PublicLatencyPoint[] {
  const now = Date.now();
  const points: PublicLatencyPoint[] = [];
  const stepMs = hours <= 24 ? 3600_000 : 4 * 3600_000;
  const count = hours <= 24 ? hours : Math.floor(hours / 4);
  const seed = componentId ? componentId.length * 13 : 7;
  const base = componentId?.includes("api") ? 185 : componentId?.includes("store") ? 295 : 132;

  for (let i = count - 1; i >= 0; i--) {
    const ts = new Date(now - i * stepMs);
    ts.setMinutes(0, 0, 0);
    const wave = Math.sin((count - i) * 0.55 + seed) * 24 + Math.cos(i * 0.3) * 12;
    const avgMs = Math.max(48, Math.round(base + wave));
    const p95Ms = Math.round(avgMs * 1.48 + 18);
    points.push({
      bucket: ts.toISOString(),
      avgLatencyMs: avgMs,
      p95LatencyMs: p95Ms,
      availabilityPct: 100,
    });
  }
  return points;
}

function buildDemoPublicStatusSummary(statusDomain: string): PublicStatusSummary {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const specs: Array<{
    id: string;
    siteId: string;
    name: string;
    domain: string;
    description: string;
    group: string;
    kind: SiteComponentKind;
    status: PublicComponentStatus;
    baseLatency: number;
    degradedDays: number[];
    outageDays: number[];
  }> = [
    {
      id: "nova-web",
      siteId: "nova-web",
      name: "Página Web Principal",
      domain: "nova-cloud.demo",
      description: "Portal público, landing pages y contenido servido desde red Edge global.",
      group: "Sitio Web y Frontend",
      kind: "web",
      status: "operational",
      baseLatency: 124,
      degradedDays: [41],
      outageDays: [],
    },
    {
      id: "nova-docs",
      siteId: "nova-docs",
      name: "Centro de Documentación",
      domain: "docs.nova-cloud.demo",
      description: "Guías técnicas, referencias de API y búsqueda instantánea.",
      group: "Sitio Web y Frontend",
      kind: "web",
      status: "operational",
      baseLatency: 98,
      degradedDays: [],
      outageDays: [],
    },
    {
      id: "nova-api",
      siteId: "nova-api",
      name: "API REST Pública (v2)",
      domain: "api.nova-cloud.demo",
      description: "Endpoints principales de datos, webhooks y consultas de clientes.",
      group: "API y Servicios Core",
      kind: "api",
      status: "operational",
      baseLatency: 186,
      degradedDays: [19, 64],
      outageDays: [],
    },
    {
      id: "comp:nova-api:auth",
      siteId: "nova-api",
      name: "Autenticación y OAuth / SSO",
      domain: "api.nova-cloud.demo",
      description: "Inicio de sesión, emisión de tokens JWT y verificación de sesiones.",
      group: "API y Servicios Core",
      kind: "api",
      status: "operational",
      baseLatency: 142,
      degradedDays: [52],
      outageDays: [],
    },
    {
      id: "nova-store",
      siteId: "nova-store",
      name: "Panel de Herramientas y Checkout",
      domain: "store.nova-cloud.demo",
      description: "Suite de herramientas interactivas, carrito y procesamiento de pagos.",
      group: "Herramientas y Plataforma",
      kind: "tool",
      status: "degraded_performance",
      baseLatency: 345,
      degradedDays: [0, 12, 37],
      outageDays: [],
    },
    {
      id: "comp:nova-web:cdn",
      siteId: "nova-web",
      name: "Red Edge CDN y DNS Global",
      domain: "nova-cloud.demo",
      description: "Resolución DNS Anycast, certificados TLS y caché perimetral.",
      group: "Infraestructura",
      kind: "infra",
      status: "operational",
      baseLatency: 46,
      degradedDays: [],
      outageDays: [],
    },
  ];

  const components: PublicServiceComponent[] = specs.map((s, idx) => {
    const hist = buildDemoDailyHistory(idx * 7, s.baseLatency, s.degradedDays, s.outageDays);
    return {
      id: s.id,
      siteId: s.siteId,
      name: s.name,
      domain: s.domain,
      description: s.description,
      group: s.group,
      kind: s.kind,
      status: s.status,
      uptime24h: s.status === "degraded_performance" ? 99.45 : 100,
      uptime30d: hist.uptime30d,
      uptime90d: hist.uptime90d,
      avgLatencyMs: s.baseLatency,
      lastLatencyMs: s.baseLatency + (idx % 2 === 0 ? 8 : -6),
      lastCheckedAt: new Date(now - 35_000).toISOString(),
      dailyHistory: hist.bars,
    };
  });

  const groupNames = Array.from(new Set(components.map((c) => c.group)));
  const groups: PublicServiceGroup[] = groupNames.map((name) => {
    const list = components.filter((c) => c.group === name);
    let status: PublicComponentStatus = "operational";
    for (const c of list) status = worstStatus(status, c.status);
    const uptime90d = Number(
      (list.reduce((acc, c) => acc + (c.uptime90d ?? 100), 0) / list.length).toFixed(2)
    );
    return { name, status, uptime90d, components: list };
  });

  const activeIncidents: PublicIncidentView[] = [
    {
      id: "pinc_demo_latency",
      title: "Latencia elevada en Panel de Herramientas y Checkout",
      impact: "minor",
      status: "monitoring",
      source: "manual",
      affectedComponents: [{ id: "nova-store", name: "Panel de Herramientas y Checkout" }],
      startedAt: new Date(now - 42 * 60_000).toISOString(),
      updatedAt: new Date(now - 11 * 60_000).toISOString(),
      resolvedAt: null,
      durationMinutes: null,
      updates: [
        {
          id: "pupd_demo_2",
          status: "monitoring",
          message:
            "Aplicamos ajuste de caché en el borde y los tiempos de respuesta están descendiendo. Continuamos monitoreando la estabilidad.",
          createdAt: new Date(now - 11 * 60_000).toISOString(),
        },
        {
          id: "pupd_demo_1",
          status: "investigating",
          message:
            "Detectamos tiempos de respuesta superiores a lo habitual en las herramientas interactivas y el flujo de checkout.",
          createdAt: new Date(now - 42 * 60_000).toISOString(),
        },
      ],
    },
  ];

  const pastIncidents: PublicIncidentView[] = [
    {
      id: "pinc_demo_past_1",
      title: "Interrupción breve en webhooks de la API REST v2",
      impact: "minor",
      status: "resolved",
      source: "manual",
      affectedComponents: [{ id: "nova-api", name: "API REST Pública (v2)" }],
      startedAt: new Date(now - 4 * 86_400_000 - 38 * 60_000).toISOString(),
      updatedAt: new Date(now - 4 * 86_400_000).toISOString(),
      resolvedAt: new Date(now - 4 * 86_400_000).toISOString(),
      durationMinutes: 38,
      updates: [
        {
          id: "pupd_demo_p1_3",
          status: "resolved",
          message: "La cola de entrega de webhooks se vació por completo y opera con normalidad.",
          createdAt: new Date(now - 4 * 86_400_000).toISOString(),
        },
        {
          id: "pupd_demo_p1_2",
          status: "identified",
          message: "Identificamos saturación en un worker de reintentos y escalamos la capacidad.",
          createdAt: new Date(now - 4 * 86_400_000 - 20 * 60_000).toISOString(),
        },
        {
          id: "pupd_demo_p1_1",
          status: "investigating",
          message: "Estamos investigando retrasos en la entrega de notificaciones webhook.",
          createdAt: new Date(now - 4 * 86_400_000 - 38 * 60_000).toISOString(),
        },
      ],
    },
    {
      id: "pinc_demo_past_2",
      title: "Degradación momentánea en emisión de sesiones SSO",
      impact: "minor",
      status: "resolved",
      source: "automated",
      affectedComponents: [{ id: "comp:nova-api:auth", name: "Autenticación y OAuth / SSO" }],
      startedAt: new Date(now - 11 * 86_400_000 - 14 * 60_000).toISOString(),
      updatedAt: new Date(now - 11 * 86_400_000).toISOString(),
      resolvedAt: new Date(now - 11 * 86_400_000).toISOString(),
      durationMinutes: 14,
      updates: [
        {
          id: "pupd_demo_p2_2",
          status: "resolved",
          message: "El servicio de autenticación volvió a responder por debajo de 150 ms.",
          createdAt: new Date(now - 11 * 86_400_000).toISOString(),
        },
        {
          id: "pupd_demo_p2_1",
          status: "identified",
          message: "El monitoreo detectó incremento de latencia al validar llaves públicas JWKS.",
          createdAt: new Date(now - 11 * 86_400_000 - 14 * 60_000).toISOString(),
        },
      ],
    },
  ];

  const maintenances: PublicMaintenanceView[] = [
    {
      id: "mnt_demo_1",
      title: "Actualización de índices y réplicas de base de datos",
      description:
        "Ventana de mantenimiento preventivo sin interrupción esperada para optimizar el rendimiento de consultas de la API.",
      status: "scheduled",
      affectedComponents: [
        { id: "nova-api", name: "API REST Pública (v2)" },
        { id: "nova-store", name: "Panel de Herramientas y Checkout" },
      ],
      scheduledFor: new Date(now + 2 * 86_400_000).toISOString(),
      scheduledUntil: new Date(now + 2 * 86_400_000 + 45 * 60_000).toISOString(),
    },
  ];

  const overallStatus: PublicComponentStatus = "degraded_performance";

  return {
    page: {
      title: "Nova Cloud Status",
      subtitle: "Estado público en tiempo real de sitios web, API REST y herramientas",
      brandUrl: "https://nova-cloud.demo",
      statusDomain: statusDomain === "localhost" ? "status.nova-cloud.demo" : statusDomain,
      timezone: "UTC",
      updatedAt: nowIso,
      isDemo: true,
    },
    overallStatus,
    overallMessage: getOverallBannerMessage(overallStatus),
    metrics: {
      uptime90d: 99.94,
      uptime30d: 99.96,
      uptime24h: 99.91,
      avgLatencyMs: 157,
      operationalCount: 5,
      totalComponents: 6,
      activeIncidentsCount: activeIncidents.length,
      activeMaintenancesCount: maintenances.length,
    },
    groups,
    latencySeries: buildDemoLatencySeries(undefined, 24),
    activeIncidents,
    pastIncidents,
    maintenances,
  };
}
