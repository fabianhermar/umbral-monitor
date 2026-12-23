/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/overview/DomainMonoliths.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Tarjeta principal de sitios monitorizados (`DomainMonoliths`).
 * Muestra el estado en vivo de cada dominio en lista blanca, su tira de 24
 * chequeos cronológicos, higiene de cabeceras, presupuesto SLA y acciones
 * operativas directas (Diagnóstico DNS/SSL y silencio de mantenimiento 1h).
 */

import {
  ArrowUpRight,
  BellOff,
  BellRing,
  FilterX,
  Stethoscope,
} from "lucide-react";
import { getSiteStatusMeta } from "../../constants/status-meta";
import type { SiteSummary } from "../../types/dashboard.types";
import { formatRelativeTime } from "../../utils/formatters";
import { InfoTip } from "../ui/InfoTip";
import { Badge, Button, Card, CardHeader, StatusDot, cx } from "../ui/primitives";

interface DomainMonolithsProps {
  sites: SiteSummary[];
  selectedSiteId: string;
  onSelectSite: (siteId: string) => void;
  onInspectSite: (site: SiteSummary) => void;
  onToggleMuteSite: (site: SiteSummary) => void;
}

export function DomainMonoliths({
  sites,
  selectedSiteId,
  onSelectSite,
  onInspectSite,
  onToggleMuteSite,
}: DomainMonolithsProps) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            Sitios vigilados
            <InfoTip glossaryKey="allowlist-strict" align="left" />
          </span>
        }
        description="Selecciona un dominio para acotar todas las métricas, o ejecuta diagnóstico profundo DNS/SSL."
        action={
          selectedSiteId !== "all" ? (
            <Button variant="ghost" size="sm" onClick={() => onSelectSite("all")}>
              <FilterX className="h-3.5 w-3.5" />
              Mostrar todos ({sites.length})
            </Button>
          ) : (
            <span className="font-mono text-xs text-ink-3">{sites.length} dominio(s)</span>
          )
        }
      />

      <div className="divide-y divide-line">
        {sites.map((site) => {
          const st = getSiteStatusMeta(site.status);
          const isSelected = selectedSiteId === site.id;
          const hdrTone =
            site.securityScore >= 100
              ? "text-ok"
              : site.securityScore >= 75
                ? "text-warn"
                : "text-crit";

          return (
            <article
              key={site.id}
              onClick={() => onSelectSite(isSelected ? "all" : site.id)}
              className={cx(
                "cursor-pointer px-5 py-4 transition-colors",
                isSelected ? "bg-hover/70" : "hover:bg-hover/40"
              )}
            >
              {/* Fila superior: identidad, estado y uptime */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot
                      tone={st.tone}
                      pulse={site.status === "down" || site.status === "under_attack"}
                    />
                    <h3 className="text-sm font-semibold text-ink">{site.name}</h3>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <InfoTip glossaryKey={`status-${site.status}`} align="left" />
                    {isSelected && <Badge tone="info">Filtrando vista</Badge>}
                    {site.mutedUntil && (
                      <Badge tone="warn" title="Alertas push silenciadas temporalmente">
                        Silenciado
                      </Badge>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
                    <a
                      href={site.checkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 font-mono text-ink-2 transition-colors hover:text-ink"
                    >
                      {site.domain}
                      <ArrowUpRight className="h-3 w-3 text-ink-3" />
                    </a>
                    <span>·</span>
                    <span>Último chequeo {formatRelativeTime(site.lastCheckedAt)}</span>
                    {site.lastStatusCode !== null && (
                      <>
                        <span>·</span>
                        <span className="font-mono">HTTP {site.lastStatusCode}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onInspectSite(site)}
                    title="Inspeccionar DNS, redirección HTTPS y 7 cabeceras en vivo"
                  >
                    <Stethoscope className="h-3.5 w-3.5 text-info" />
                    Diagnóstico
                  </Button>

                  <Button
                    variant={site.mutedUntil ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => onToggleMuteSite(site)}
                    className={cx(site.mutedUntil && "border-warn/40 text-warn")}
                    title="Silenciar o reanudar notificaciones push por 1 hora"
                  >
                    {site.mutedUntil ? (
                      <>
                        <BellOff className="h-3.5 w-3.5" />
                        Reanudar
                      </>
                    ) : (
                      <>
                        <BellRing className="h-3.5 w-3.5" />
                        Silenciar 1h
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {/* Tira cronológica de 24 pulsos */}
              <div className="mt-3.5 rounded-lg border border-line bg-inset px-3 py-2">
                <div className="flex h-6 items-end gap-[3px]">
                  {Array.from({ length: 24 }).map((_, i) => {
                    const point = site.recentBars[i - (24 - site.recentBars.length)];
                    if (!point) {
                      return (
                        <div
                          key={i}
                          className="h-2.5 flex-1 rounded-[2px] bg-line-strong/60"
                          title="Sin muestra registrada"
                        />
                      );
                    }
                    const barStatus =
                      point.status ??
                      (!point.ok
                        ? "outage"
                        : point.latencyMs > 2000
                          ? "degraded"
                          : "ok");
                    const barColor =
                      barStatus === "outage"
                        ? "var(--signal-crimson)"
                        : barStatus === "degraded"
                          ? "var(--signal-ochre)"
                          : barStatus === "maintenance"
                            ? "var(--signal-cobalt)"
                            : "var(--signal-mint)";
                    const heightPct =
                      barStatus === "outage"
                        ? 100
                        : barStatus === "degraded"
                          ? Math.max(75, Math.min(100, Math.round((point.latencyMs / 2500) * 100)))
                          : Math.min(100, Math.max(36, Math.round((point.latencyMs / 2500) * 100)));
                    const incidentSuffix = point.incidentTitle
                      ? ` · Incidencia: ${point.incidentTitle}`
                      : barStatus === "maintenance"
                        ? " · Mantenimiento"
                        : "";
                    return (
                      <div
                        key={i}
                        className="flex-1 rounded-[2px] transition-opacity hover:opacity-75"
                        style={{ height: `${heightPct}%`, backgroundColor: barColor }}
                        title={`${new Date(point.checkedAt).toLocaleTimeString("es-MX")} · HTTP ${point.statusCode ?? "ERR"} · ${point.latencyMs} ms${incidentSuffix}`}
                      />
                    );
                  })}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-ink-3">
                  <span className="inline-flex items-center gap-1">
                    Últimos 24 chequeos
                    <InfoTip glossaryKey="signal-strip" align="left" />
                  </span>
                  <span className="font-mono tabular-nums text-ink-2">
                    {site.uptime24h !== null ? `${site.uptime24h}% disponibilidad` : "Sin muestras"}
                  </span>
                </div>
              </div>

              {/* Pie de métricas tabulares y conectores */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <div>
                    <span className="text-ink-3">Latencia </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {site.lastLatencyMs !== null ? `${site.lastLatencyMs} ms` : "—"}
                    </span>
                  </div>

                  <div>
                    <span className="text-ink-3">Incidencias </span>
                    <span
                      className={cx(
                        "font-mono font-medium tabular-nums",
                        site.openIncidentsCount > 0 ? "text-warn" : "text-ink"
                      )}
                    >
                      {site.openIncidentsCount}
                    </span>
                  </div>

                  <div>
                    <span className="text-ink-3">Bloqueos 24h </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {site.securityEvents24h}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1">
                    <span className="text-ink-3">HDR </span>
                    <span className={cx("font-mono font-medium tabular-nums", hdrTone)}>
                      {site.securityScore}/100
                    </span>
                    <InfoTip glossaryKey="metric-hdr" />
                  </div>

                  <div className="inline-flex items-center gap-1">
                    <span className="text-ink-3">SLA </span>
                    <span className="font-mono font-medium tabular-nums text-ink">
                      {site.slaBudgetRemainingPct ?? 100}%
                    </span>
                    <InfoTip glossaryKey="sla-budget" />
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-ink-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={cx(
                        "h-1.5 w-1.5 rounded-full",
                        site.hasCloudflareZone ? "bg-accent" : "bg-ink-3/50"
                      )}
                    />
                    CF {site.hasCloudflareZone ? "Sync" : "Edge"}
                  </span>
                  <span>·</span>
                  {site.hasVercelProject ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={cx(
                          "h-1.5 w-1.5 rounded-full",
                          site.lastVercelState === "ERROR" ? "bg-crit" : "bg-ok"
                        )}
                      />
                      Vercel {site.lastVercelState ?? "Sync"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                      {site.provider || "HTTP Monitor"}
                    </span>
                  )}
                  <InfoTip glossaryKey="cf-vercel-sync" align="right" />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </Card>
  );
}
