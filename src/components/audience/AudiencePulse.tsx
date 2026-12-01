/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/audience/AudiencePulse.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Vista de Audiencia y Visitantes en Tiempo Real (`AudiencePulse`).
 * Combina el beacon privado sin cookies (`/beacon.js` + `/api/beacon`) con
 * métricas de borde de Cloudflare GraphQL (`edge_traffic_buckets`).
 */

import {
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  Globe2,
  Laptop,
  Link2,
  Monitor,
  Smartphone,
  Tablet,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AudienceResponse, SiteSummary } from "../../types/dashboard.types";
import { exportAudienceToCsv, exportAudienceToJson } from "../../utils/export";
import { formatRelativeTime } from "../../utils/formatters";
import { InfoTip } from "../ui/InfoTip";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
  StatusDot,
} from "../ui/primitives";

interface AudiencePulseProps {
  audience: AudienceResponse | null;
  sites: SiteSummary[];
  selectedSiteId: string;
  hours: number;
  onChangeHours: (hours: number) => void;
}

const WINDOW_OPTIONS = [
  { value: "1", label: "1h" },
  { value: "24", label: "24h" },
  { value: "168", label: "7d" },
  { value: "720", label: "30d" },
] as const;

const GEO_TABS = [
  { value: "countries", label: "Países" },
  { value: "cities", label: "Ciudades" },
] as const;

const TECH_TABS = [
  { value: "devices", label: "Dispositivos" },
  { value: "browsers", label: "Navegadores" },
  { value: "os", label: "Sistemas" },
] as const;

const regionDisplay =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["es"], { type: "region" })
    : null;

function formatCountryName(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!upper || upper === "XX") return "Desconocido";
  try {
    return regionDisplay?.of(upper) ?? upper;
  } catch {
    return upper;
  }
}

function countryCodeToFlag(code: string): string {
  const upper = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === "XX") return "🌐";
  return String.fromCodePoint(
    127397 + upper.charCodeAt(0),
    127397 + upper.charCodeAt(1)
  );
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / 1024 ** i;
  return `${val >= 10 || i === 0 ? Math.round(val) : val.toFixed(1)} ${units[i]}`;
}

function formatBucketLabel(iso: string, hours: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (hours <= 48) {
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
}

function DeviceIcon({ type }: { type: string }) {
  if (type === "mobile") return <Smartphone className="h-3.5 w-3.5 text-ink-3" />;
  if (type === "tablet") return <Tablet className="h-3.5 w-3.5 text-ink-3" />;
  return <Monitor className="h-3.5 w-3.5 text-ink-3" />;
}

export function AudiencePulse({
  audience,
  sites,
  selectedSiteId,
  hours,
  onChangeHours,
}: AudiencePulseProps) {
  const [geoTab, setGeoTab] = useState<"countries" | "cities">("countries");
  const [techTab, setTechTab] = useState<"devices" | "browsers" | "os">("devices");
  const [copiedBeacon, setCopiedBeacon] = useState(false);

  const targetSite = useMemo(() => {
    if (selectedSiteId !== "all") {
      return sites.find((s) => s.id === selectedSiteId) ?? sites[0];
    }
    return sites[0];
  }, [sites, selectedSiteId]);

  const beaconOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://umbral.tudominio.com";
  const beaconSnippet = `<script defer src="${beaconOrigin}/beacon.js" data-site-id="${targetSite?.id ?? "mi-web-principal"}"></script>`;

  async function copyBeaconTag() {
    await navigator.clipboard.writeText(beaconSnippet).catch(() => undefined);
    setCopiedBeacon(true);
    window.setTimeout(() => setCopiedBeacon(false), 1800);
  }

  if (!audience) return null;

  const chartData = audience.series.map((pt) => ({
    label: formatBucketLabel(pt.bucket, hours),
    visitors: pt.visitors,
    pageviews: pt.pageviews,
  }));

  const maxPageViews = Math.max(1, ...audience.topPages.map((p) => p.pageviews));
  const maxRefVisitors = Math.max(1, ...audience.referrers.map((r) => r.visitors));
  const maxCountryVisitors = Math.max(1, ...audience.countries.map((c) => c.visitors));
  const maxCityVisitors = Math.max(1, ...audience.cities.map((c) => c.visitors));
  const totalVisitorsForShare = Math.max(1, audience.kpis.uniqueVisitors);

  const techItems =
    techTab === "devices"
      ? audience.devices.map((d) => ({
          key: d.device,
          label:
            d.device === "mobile"
              ? "Móvil"
              : d.device === "tablet"
                ? "Tablet"
                : "Escritorio",
          visitors: d.visitors,
        }))
      : techTab === "browsers"
        ? audience.browsers.map((b) => ({
            key: b.browser,
            label: b.browser,
            visitors: b.visitors,
          }))
        : audience.operatingSystems.map((o) => ({
            key: o.os,
            label: o.os,
            visitors: o.visitors,
          }));
  const maxTechVisitors = Math.max(1, ...techItems.map((t) => t.visitors));

  return (
    <div className="space-y-5">
      {/* Barra superior de control de ventana y exportación */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-ink-3">
          <Badge tone="ok" dot>
            Zero-Cookies · Sin guardar IPs
          </Badge>
          <span>Retención automática de 30 días en D1</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            options={WINDOW_OPTIONS}
            value={String(hours)}
            onChange={(v) => onChangeHours(Number(v))}
          />
          {audience.realtime.recentArrivals.length > 0 && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => exportAudienceToCsv(audience)}
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => exportAudienceToJson(audience)}
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 4 KPIs de Audiencia e Híbrido Edge */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              Activos ahora (5m)
              <InfoTip glossaryKey="audience-live" align="left" />
            </span>
            <StatusDot tone="ok" pulse={audience.realtime.activeVisitors5m > 0} />
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
            {audience.realtime.activeVisitors5m.toLocaleString("es-MX")}
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            {audience.realtime.pageviews5m.toLocaleString("es-MX")} vista(s) en los últimos 5 min
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              Visitantes únicos
              <InfoTip glossaryKey="visitor-hash" />
            </span>
            <Badge tone="info">Humanos</Badge>
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
            {audience.kpis.uniqueVisitors.toLocaleString("es-MX")}
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            {audience.kpis.viewsPerVisitor} páginas por visitante
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              Vistas de página
              <InfoTip glossaryKey="bounce-rate" />
            </span>
            <Badge tone="neutral">Rebote {audience.kpis.bounceRatePct}%</Badge>
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
            {audience.kpis.totalPageviews.toLocaleString("es-MX")}
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            Rutas limpias sin query strings ni PII
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
              Tráfico y Caché Edge
              <InfoTip glossaryKey="edge-cache-hit" align="right" />
            </span>
            <Badge tone={audience.edgeTraffic.cacheHitRatioPct >= 70 ? "ok" : "neutral"}>
              {audience.edgeTraffic.totalRequests > 0
                ? `${audience.edgeTraffic.cacheHitRatioPct}% HIT`
                : "CF Edge"}
            </Badge>
          </div>
          <div className="mt-3 font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
            {audience.edgeTraffic.totalRequests.toLocaleString("es-MX")}
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            {formatBytes(audience.edgeTraffic.bandwidthBytes)} servidos desde Cloudflare
          </p>
        </Card>
      </div>

      {/* Gráfica principal + Actividad en vivo */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="overflow-hidden xl:col-span-8">
          <CardHeader
            title="Evolución de visitantes y vistas"
            description="Comparativa temporal entre visitantes únicos reales y páginas abiertas."
          />
          <div className="p-5">
            {chartData.length === 0 ? (
              <div className="space-y-4 py-6">
                <EmptyState
                  icon={Users}
                  title="Esperando las primeras visitas reales"
                  description="Inserta esta etiqueta ligera (< 1 KB) en el <head> de tu proyecto en Vercel para activar el conteo en tiempo real:"
                />
                <div className="mx-auto max-w-xl rounded-xl border border-line bg-inset p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
                      <Code2 className="h-3.5 w-3.5 text-accent" />
                      Beacon para {targetSite?.domain ?? "tu dominio"}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => void copyBeaconTag()}>
                      {copiedBeacon ? (
                        <Check className="h-3.5 w-3.5 text-ok" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedBeacon ? "Copiado" : "Copiar etiqueta"}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto font-mono text-xs text-ink">
                    {beaconSnippet}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="audViewsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--signal-cobalt)" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="var(--signal-cobalt)" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="audVisitorsFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--signal-mint)" stopOpacity={0.24} />
                        <stop offset="95%" stopColor="var(--signal-mint)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--border-subtle)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      stroke="var(--ink-muted)"
                      tick={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={26}
                    />
                    <YAxis
                      stroke="var(--ink-muted)"
                      tick={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-strong)",
                        borderRadius: "10px",
                        fontSize: "12px",
                        fontFamily: "var(--font-mono)",
                        color: "var(--ink-primary)",
                        boxShadow: "var(--shadow-elevated)",
                      }}
                      formatter={(value, name) => [
                        `${value ?? 0}`,
                        name === "visitors" ? "Visitantes únicos" : "Vistas de página",
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="pageviews"
                      stroke="var(--signal-cobalt)"
                      strokeWidth={1.6}
                      fillOpacity={1}
                      fill="url(#audViewsFill)"
                    />
                    <Area
                      type="monotone"
                      dataKey="visitors"
                      stroke="var(--signal-mint)"
                      strokeWidth={1.8}
                      fillOpacity={1}
                      fill="url(#audVisitorsFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </Card>

        {/* Panel derecho: rutas activas en este instante + etiqueta rápida */}
        <Card className="flex flex-col justify-between xl:col-span-4">
          <div>
            <CardHeader
              title="En este instante"
              description="Rutas con personas activas en los últimos 5 minutos."
              action={
                <Badge tone="ok" dot>
                  {audience.realtime.activeVisitors5m} en línea
                </Badge>
              }
            />
            <div className="p-5">
              {audience.realtime.activePages.length === 0 ? (
                <p className="py-6 text-center text-xs text-ink-3">
                  Sin páginas activas en los últimos 5 minutos.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {audience.realtime.activePages.map((ap) => (
                    <div
                      key={ap.path}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-mono text-ink" title={ap.path}>
                        {ap.path}
                      </span>
                      <Badge tone="ok" className="font-mono">
                        {ap.visitors} activo(s)
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-line bg-surface-2 px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs text-ink-3">
                Script para <strong className="font-mono text-ink-2">{targetSite?.domain}</strong>
              </span>
              <Button variant="secondary" size="sm" onClick={() => void copyBeaconTag()}>
                {copiedBeacon ? (
                  <Check className="h-3.5 w-3.5 text-ok" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedBeacon ? "Copiado" : "Copiar <script>"}
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Matriz de 3 columnas: Páginas, Fuentes, Geografía */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* 1. Páginas más visitadas */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <FileText className="h-4 w-4 text-info" />
              Páginas más vistas
            </span>
            <span className="font-mono text-[11px] text-ink-3">Vistas · Únicos</span>
          </div>

          {audience.topPages.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin páginas registradas en esta ventana.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {audience.topPages.map((page) => (
                <div key={page.path} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono text-ink" title={page.path}>
                      {page.path}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-ink-2">
                      {page.pageviews} · <span className="text-ink-3">{page.visitors}u</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full bg-info/80"
                      style={{
                        width: `${Math.max(8, (page.pageviews / maxPageViews) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* 2. Fuentes de tráfico / Referrers */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Link2 className="h-4 w-4 text-accent" />
              Origen / Referrers
            </span>
            <span className="font-mono text-[11px] text-ink-3">Visitantes</span>
          </div>

          {audience.referrers.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin referrers registrados en esta ventana.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {audience.referrers.map((ref) => {
                const share = Math.min(
                  100,
                  Math.round((ref.visitors / totalVisitorsForShare) * 100)
                );
                return (
                  <div key={ref.source} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-ink">{ref.source}</span>
                      <span className="shrink-0 font-mono tabular-nums text-ink-2">
                        {ref.visitors} <span className="text-ink-3">({share}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                      <div
                        className="h-full rounded-full bg-accent/80"
                        style={{
                          width: `${Math.max(8, (ref.visitors / maxRefVisitors) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* 3. Ubicación geográfica (Países / Ciudades) */}
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Globe2 className="h-4 w-4 text-ok" />
              Ubicación
            </span>
            <Segmented options={GEO_TABS} value={geoTab} onChange={setGeoTab} />
          </div>

          {geoTab === "countries" ? (
            audience.countries.length === 0 ? (
              <p className="mt-6 text-xs text-ink-3">Sin países registrados en esta ventana.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {audience.countries.map((c) => {
                  const share = Math.min(
                    100,
                    Math.round((c.visitors / totalVisitorsForShare) * 100)
                  );
                  return (
                    <div key={c.country} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex min-w-0 items-center gap-1.5 text-ink">
                          <span aria-hidden="true">{countryCodeToFlag(c.country)}</span>
                          <span className="truncate">{formatCountryName(c.country)}</span>
                          <span className="font-mono text-[10.5px] text-ink-3">{c.country}</span>
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-ink-2">
                          {c.visitors} <span className="text-ink-3">({share}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                        <div
                          className="h-full rounded-full bg-ok/80"
                          style={{
                            width: `${Math.max(8, (c.visitors / maxCountryVisitors) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : audience.cities.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin ciudades registradas en esta ventana.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {audience.cities.map((c) => (
                <div key={`${c.city}-${c.country}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-ink">
                      <span aria-hidden="true">{countryCodeToFlag(c.country)}</span>
                      <span className="truncate">{c.city}</span>
                      {c.region && <span className="truncate text-ink-3">· {c.region}</span>}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-ink-2">
                      {c.visitors}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full bg-ok/80"
                      style={{
                        width: `${Math.max(8, (c.visitors / maxCityVisitors) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Tecnología del visitante + Flujo en vivo */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Tecnología */}
        <Card className="p-5 xl:col-span-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Laptop className="h-4 w-4 text-warn" />
              Entorno cliente
            </span>
            <Segmented options={TECH_TABS} value={techTab} onChange={setTechTab} />
          </div>

          {techItems.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin muestras de dispositivos aún.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {techItems.map((item) => {
                const share = Math.min(
                  100,
                  Math.round((item.visitors / totalVisitorsForShare) * 100)
                );
                return (
                  <div key={item.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-ink">
                        {techTab === "devices" && <DeviceIcon type={item.key} />}
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono tabular-nums text-ink-2">
                        {item.visitors} <span className="text-ink-3">({share}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                      <div
                        className="h-full rounded-full bg-warn/85"
                        style={{
                          width: `${Math.max(8, (item.visitors / maxTechVisitors) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Últimas llegadas reales */}
        <Card className="overflow-hidden xl:col-span-8">
          <CardHeader
            title="Flujo reciente de visitantes"
            description="Últimas vistas de página humanas verificadas en tiempo real (sin almacenar IPs)."
          />
          {audience.realtime.recentArrivals.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Sin llegadas recientes"
              description="Aquí aparecerán en vivo las rutas, países y fuentes conforme entren visitantes."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-surface-2 text-[11px] font-medium text-ink-3">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Hace</th>
                    <th className="px-4 py-2.5 font-medium">Ruta</th>
                    <th className="px-4 py-2.5 font-medium">Procedencia</th>
                    <th className="px-4 py-2.5 font-medium">Fuente</th>
                    <th className="px-5 py-2.5 font-medium">Dispositivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {audience.realtime.recentArrivals.map((ev) => (
                    <tr key={ev.id} className="transition-colors hover:bg-hover/50">
                      <td className="whitespace-nowrap px-5 py-2.5 font-mono text-ink-3">
                        {formatRelativeTime(ev.occurredAt)}
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-2.5 font-mono text-ink">
                        <span className="text-ink-3">{ev.host}</span>
                        {ev.path}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">
                        <span className="mr-1.5" aria-hidden="true">
                          {countryCodeToFlag(ev.country)}
                        </span>
                        {ev.city ? `${ev.city}, ` : ""}
                        {formatCountryName(ev.country)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <Badge tone="neutral">{ev.referrerSource}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ink-3">
                        <span className="inline-flex items-center gap-1.5">
                          <DeviceIcon type={ev.deviceType} />
                          <span>
                            {ev.browser} · {ev.os}
                          </span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
