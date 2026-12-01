/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/overview/OverviewKpis.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Franja superior de métricas clave (KPIs) para la vista general.
 * Adapta automáticamente los valores cuando hay un dominio filtrado.
 */

import type { OverviewResponse, UptimePoint } from "../../types/dashboard.types";
import type { Tone } from "../../types/ui.types";
import { InfoTip } from "../ui/InfoTip";
import { Sparkline } from "../ui/Sparkline";
import { Badge, Card } from "../ui/primitives";

interface OverviewKpisProps {
  overview: OverviewResponse;
  selectedSiteId: string;
  uptimeChecks: UptimePoint[];
}

export function OverviewKpis({ overview, selectedSiteId, uptimeChecks }: OverviewKpisProps) {
  const scopedSite =
    selectedSiteId !== "all"
      ? overview.sites.find((s) => s.id === selectedSiteId) ?? null
      : null;

  const uptime24h = scopedSite ? scopedSite.uptime24h : overview.kpis.globalUptime24h;
  const openIncidents = scopedSite
    ? scopedSite.openIncidentsCount
    : overview.kpis.openIncidents;
  const criticalIncidents = scopedSite ? 0 : overview.kpis.criticalIncidents;
  const securityEvents24h = scopedSite
    ? scopedSite.securityEvents24h
    : overview.kpis.securityEvents24h;
  const avgLatencyMs = scopedSite
    ? (scopedSite.avgLatencyMs ?? scopedSite.lastLatencyMs)
    : overview.kpis.globalAvgLatencyMs;
  const mttr = overview.kpis.mttrMinutes30d;

  // Series compactas para mini-gráficas sin sobrecargar el DOM
  const recentChecks = uptimeChecks.slice(-24);
  const latencySeries =
    recentChecks.length >= 2
      ? recentChecks.map((c) => c.latency_ms)
      : overview.sites.flatMap((s) => s.recentBars.slice(-12).map((b) => b.latencyMs));

  const uptimeSeries =
    recentChecks.length >= 2
      ? recentChecks.map((c) => (c.ok === 1 ? 100 : 25))
      : overview.sites.flatMap((s) => s.recentBars.slice(-12).map((b) => (b.ok ? 100 : 25)));

  const uptimeTone: Tone =
    uptime24h === null
      ? "neutral"
      : uptime24h >= 99.5
        ? "ok"
        : uptime24h >= 95
          ? "warn"
          : "crit";

  const incidentTone: Tone =
    criticalIncidents > 0 ? "crit" : openIncidents > 0 ? "warn" : "ok";

  const latencyTone: Tone =
    avgLatencyMs === null
      ? "neutral"
      : avgLatencyMs < 600
        ? "info"
        : avgLatencyMs < 1800
          ? "warn"
          : "crit";

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {/* 1. Disponibilidad 24h */}
      <Card className="flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
            Disponibilidad (24h)
            <InfoTip glossaryKey="metric-up" align="left" />
          </span>
          <Badge tone={uptimeTone} dot>
            {uptime24h === null ? "Sin datos" : uptime24h >= 99.5 ? "SLA óptimo" : "Revisar"}
          </Badge>
        </div>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
              {uptime24h !== null ? `${uptime24h}%` : "—"}
            </div>
            <p className="mt-0.5 text-xs text-ink-3">
              {scopedSite
                ? scopedSite.domain
                : `${overview.kpis.totalSites} sitio(s) vigilado(s)`}
            </p>
          </div>
          <div className="w-24 shrink-0">
            <Sparkline values={uptimeSeries} tone={uptimeTone} height={26} />
          </div>
        </div>
      </Card>

      {/* 2. Incidencias abiertas */}
      <Card className="flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
            Incidencias activas
            <InfoTip glossaryKey="incident-lifecycle" />
          </span>
          {criticalIncidents > 0 ? (
            <Badge tone="crit" dot>
              {criticalIncidents} crítica(s)
            </Badge>
          ) : openIncidents > 0 ? (
            <Badge tone="warn" dot>
              Atención
            </Badge>
          ) : (
            <Badge tone="ok" dot>
              Despejado
            </Badge>
          )}
        </div>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
              {openIncidents}
            </div>
            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-ink-3">
              <span>MTTR 30d:</span>
              <span className="font-mono font-medium text-ink-2">
                {mttr !== null && mttr !== undefined ? `${mttr}m` : "—"}
              </span>
              <InfoTip glossaryKey="metric-mttr" />
            </p>
          </div>
          <span
            className="h-1.5 w-16 rounded-full"
            style={{
              backgroundColor:
                incidentTone === "crit"
                  ? "var(--signal-crimson)"
                  : incidentTone === "warn"
                    ? "var(--signal-ochre)"
                    : "var(--signal-mint)",
            }}
          />
        </div>
      </Card>

      {/* 3. Mitigaciones y bloqueos 24h */}
      <Card className="flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
            Eventos mitigados (24h)
            <InfoTip glossaryKey="waf-block" />
          </span>
          <Badge tone={securityEvents24h > 0 ? "accent" : "neutral"}>WAF · SDK</Badge>
        </div>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
              {securityEvents24h.toLocaleString("es-MX")}
            </div>
            <p className="mt-0.5 text-xs text-ink-3">
              Bloqueos, retos y límites de tasa
            </p>
          </div>
        </div>
      </Card>

      {/* 4. Latencia media Edge */}
      <Card className="flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
            Latencia media
            <InfoTip glossaryKey="metric-p50" align="right" />
          </span>
          <Badge tone={latencyTone}>Edge → Origen</Badge>
        </div>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div>
            <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
              {avgLatencyMs !== null ? `${avgLatencyMs} ms` : "—"}
            </div>
            <p className="mt-0.5 text-xs text-ink-3">
              Sondeo HTTPS cada 60 segundos
            </p>
          </div>
          <div className="w-24 shrink-0">
            <Sparkline values={latencySeries} tone={latencyTone} height={26} />
          </div>
        </div>
      </Card>
    </div>
  );
}
