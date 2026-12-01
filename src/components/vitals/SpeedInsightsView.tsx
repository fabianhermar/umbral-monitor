/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/vitals/SpeedInsightsView.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Sección Speed Insights (`SpeedInsightsView`).
 * Analiza cómo carga e interactúa cada página en navegadores reales mediante
 * Core Web Vitals (P75): RES (0–100), LCP, INP, CLS, FCP, TTFB y Carga DOM,
 * segmentable por dispositivo (Escritorio / Móvil) y ventana temporal.
 */

import {
  Check,
  Code2,
  Copy,
  Download,
  Gauge,
  Globe2,
  Monitor,
  Route,
  Smartphone,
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
import { TONE_VAR } from "../../constants/status-meta";
import type {
  SiteSummary,
  SpeedInsightsResponse,
  VitalMetricKey,
  VitalRating,
  VitalsDeviceFilter,
} from "../../types/dashboard.types";
import type { Tone } from "../../types/ui.types";
import { exportSpeedInsightsToCsv, exportSpeedInsightsToJson } from "../../utils/export";
import { computeSvgArcDash } from "../../utils/math";
import { InfoTip } from "../ui/InfoTip";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
  cx,
} from "../ui/primitives";

interface SpeedInsightsViewProps {
  insights: SpeedInsightsResponse | null;
  sites: SiteSummary[];
  selectedSiteId: string;
  hours: number;
  onChangeHours: (hours: number) => void;
  device: VitalsDeviceFilter;
  onChangeDevice: (device: VitalsDeviceFilter) => void;
}

type TrendSeriesKey = "resScore" | "lcpP75" | "inpP75" | "fcpP75" | "ttfbP75";

const WINDOW_OPTIONS = [
  { value: "24", label: "24h" },
  { value: "168", label: "7d" },
  { value: "720", label: "30d" },
] as const;

const DEVICE_OPTIONS = [
  { value: "all", label: "Todos" },
  {
    value: "desktop",
    label: (
      <span className="inline-flex items-center gap-1">
        <Monitor className="h-3 w-3" />
        Escritorio
      </span>
    ),
  },
  {
    value: "mobile",
    label: (
      <span className="inline-flex items-center gap-1">
        <Smartphone className="h-3 w-3" />
        Móvil
      </span>
    ),
  },
] as const;

const TREND_OPTIONS: ReadonlyArray<{ value: TrendSeriesKey; label: string }> = [
  { value: "resScore", label: "RES Score" },
  { value: "lcpP75", label: "LCP" },
  { value: "inpP75", label: "INP" },
  { value: "fcpP75", label: "FCP" },
  { value: "ttfbP75", label: "TTFB" },
];

interface MetricCatalogItem {
  key: VitalMetricKey;
  code: string;
  name: string;
  target: string;
  glossaryKey: string;
  trendKey?: TrendSeriesKey;
}

const METRIC_CATALOG: readonly MetricCatalogItem[] = [
  {
    key: "fcp",
    code: "FCP",
    name: "First Contentful Paint",
    target: "≤ 1.8 s",
    glossaryKey: "vital-fcp",
    trendKey: "fcpP75",
  },
  {
    key: "lcp",
    code: "LCP",
    name: "Largest Contentful Paint",
    target: "≤ 2.5 s",
    glossaryKey: "vital-lcp",
    trendKey: "lcpP75",
  },
  {
    key: "inp",
    code: "INP",
    name: "Interaction to Next Paint",
    target: "≤ 200 ms",
    glossaryKey: "vital-inp",
    trendKey: "inpP75",
  },
  {
    key: "cls",
    code: "CLS",
    name: "Cumulative Layout Shift",
    target: "≤ 0.10",
    glossaryKey: "vital-cls",
  },
  {
    key: "ttfb",
    code: "TTFB",
    name: "Time to First Byte",
    target: "≤ 0.8 s",
    glossaryKey: "vital-ttfb",
    trendKey: "ttfbP75",
  },
  {
    key: "load",
    code: "LOAD",
    name: "Carga Completa DOM",
    target: "≤ 2.8 s",
    glossaryKey: "vital-load",
  },
];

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
  return String.fromCodePoint(127397 + upper.charCodeAt(0), 127397 + upper.charCodeAt(1));
}

function ratingMeta(rating: VitalRating): { label: string; tone: Tone } {
  switch (rating) {
    case "good":
      return { label: "Óptimo", tone: "ok" };
    case "needs-improvement":
      return { label: "Mejorable", tone: "warn" };
    case "poor":
      return { label: "Deficiente", tone: "crit" };
    default:
      return { label: "Sin datos", tone: "neutral" };
  }
}

function formatVitalValue(key: VitalMetricKey, val: number | null): string {
  if (val === null || !Number.isFinite(val)) return "—";
  if (key === "cls") return val.toFixed(3).replace(/0+$/, "").replace(/\.$/, "") || "0";
  if (key === "inp") return `${Math.round(val)} ms`;
  if (val >= 1000) return `${(val / 1000).toFixed(2)} s`;
  return `${Math.round(val)} ms`;
}

function cellToneClass(key: VitalMetricKey, val: number | null): string {
  if (val === null) return "text-ink-3";
  const limits: Record<VitalMetricKey, [number, number]> = {
    lcp: [2500, 4000],
    inp: [200, 500],
    cls: [0.1, 0.25],
    fcp: [1800, 3000],
    ttfb: [800, 1800],
    load: [2800, 5000],
  };
  const [good, poor] = limits[key];
  if (val <= good) return "text-ok";
  if (val <= poor) return "text-warn";
  return "text-crit";
}

function formatBucketLabel(iso: string, hours: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (hours <= 48) {
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
}

export function SpeedInsightsView({
  insights,
  sites,
  selectedSiteId,
  hours,
  onChangeHours,
  device,
  onChangeDevice,
}: SpeedInsightsViewProps) {
  const [trendKey, setTrendKey] = useState<TrendSeriesKey>("resScore");
  const [copied, setCopied] = useState(false);

  const targetSite = useMemo(() => {
    if (selectedSiteId !== "all") {
      return sites.find((s) => s.id === selectedSiteId) ?? sites[0];
    }
    return sites[0];
  }, [sites, selectedSiteId]);

  const beaconOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://umbral.tudominio.com";
  const beaconSnippet = `<script defer src="${beaconOrigin}/beacon.js" data-site-id="${targetSite?.id ?? "mi-web-principal"}"></script>`;

  async function copySnippet() {
    await navigator.clipboard.writeText(beaconSnippet).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  if (!insights) return null;

  const resMeta = ratingMeta(insights.scoreRating);
  const resArc = computeSvgArcDash(insights.realExperienceScore ?? 0, 62);
  const ringStroke = TONE_VAR[resMeta.tone];

  const chartData = insights.series.map((pt) => ({
    label: formatBucketLabel(pt.bucket, hours),
    resScore: pt.resScore,
    lcpP75: pt.lcpP75,
    inpP75: pt.inpP75,
    fcpP75: pt.fcpP75,
    ttfbP75: pt.ttfbP75,
  }));

  const chartStroke =
    trendKey === "resScore" ? "var(--signal-mint)" : "var(--signal-cobalt)";

  return (
    <div className="space-y-5">
      {/* Barra superior: Dispositivo + Ventana + Exportación */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            options={DEVICE_OPTIONS}
            value={device}
            onChange={(d) => onChangeDevice(d as VitalsDeviceFilter)}
          />
          <span className="text-xs text-ink-3">
            Percentil P75 · {insights.sampleCount.toLocaleString("es-MX")} muestra(s)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            options={WINDOW_OPTIONS}
            value={String(hours)}
            onChange={(v) => onChangeHours(Number(v))}
          />
          {insights.routes.length > 0 && (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => exportSpeedInsightsToCsv(insights)}
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => exportSpeedInsightsToJson(insights)}
              >
                <Download className="h-3.5 w-3.5" />
                JSON
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Hero: Real Experience Score + 6 tarjetas Core Web Vitals */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Real Experience Score */}
        <Card className="flex flex-col justify-between p-5 xl:col-span-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-3">
                Real Experience Score
                <InfoTip glossaryKey="vital-res" align="left" />
              </span>
              <h2 className="mt-0.5 text-sm font-semibold text-ink">
                Experiencia real de carga
              </h2>
            </div>
            <Badge tone={resMeta.tone} dot>
              {resMeta.label}
            </Badge>
          </div>

          <div className="my-6 flex flex-col items-center justify-center">
            <div className="relative h-40 w-40">
              <svg viewBox="0 0 148 148" className="h-full w-full -rotate-90" aria-hidden="true">
                <circle
                  cx="74"
                  cy="74"
                  r="62"
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth="8"
                />
                {insights.realExperienceScore !== null && (
                  <circle
                    cx="74"
                    cy="74"
                    r="62"
                    fill="none"
                    stroke={ringStroke}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={resArc.circumference}
                    strokeDashoffset={resArc.offset}
                    className="transition-all duration-700"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-ink">
                  {insights.realExperienceScore ?? "—"}
                </span>
                <span className="mt-0.5 font-mono text-[11px] text-ink-3">RES / 100</span>
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-line pt-3.5 text-xs">
            <div className="flex items-center justify-between text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-ok" />
                Óptimo
              </span>
              <span className="font-mono">90 – 100</span>
            </div>
            <div className="flex items-center justify-between text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-warn" />
                Mejorable
              </span>
              <span className="font-mono">50 – 89</span>
            </div>
            <div className="flex items-center justify-between text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-crit" />
                Deficiente
              </span>
              <span className="font-mono">0 – 49</span>
            </div>
          </div>
        </Card>

        {/* Grid de 6 métricas Core Web Vitals */}
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:col-span-8">
          {METRIC_CATALOG.map((item) => {
            const summary = insights.metrics[item.key];
            const meta = ratingMeta(summary.rating);
            const isSelectedTrend = item.trendKey && trendKey === item.trendKey;

            return (
              <Card
                key={item.key}
                onClick={() => {
                  if (item.trendKey) setTrendKey(item.trendKey);
                }}
                className={cx(
                  "flex flex-col justify-between p-4 transition-colors",
                  item.trendKey && "cursor-pointer hover:bg-hover/40",
                  isSelectedTrend && "ring-1 ring-info/60"
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-ink">
                      {item.code}
                      <InfoTip glossaryKey={item.glossaryKey} />
                    </span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[11.5px] text-ink-3" title={item.name}>
                    {item.name}
                  </p>

                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                      {formatVitalValue(item.key, summary.p75)}
                    </span>
                    <span className="font-mono text-[11px] text-ink-3">Meta {item.target}</span>
                  </div>
                </div>

                {/* Barra de distribución Bueno / Mejorable / Lento */}
                <div className="mt-4 space-y-1.5">
                  <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-inset">
                    {summary.samples > 0 && (
                      <>
                        <div
                          className="h-full bg-ok"
                          style={{ width: `${summary.goodPct}%` }}
                          title={`Óptimo: ${summary.goodPct}%`}
                        />
                        <div
                          className="h-full bg-warn"
                          style={{ width: `${summary.needsImprovementPct}%` }}
                          title={`Mejorable: ${summary.needsImprovementPct}%`}
                        />
                        <div
                          className="h-full bg-crit"
                          style={{ width: `${summary.poorPct}%` }}
                          title={`Deficiente: ${summary.poorPct}%`}
                        />
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between font-mono text-[10.5px] text-ink-3">
                    <span>P50 {formatVitalValue(item.key, summary.p50)}</span>
                    <span>
                      {summary.samples > 0 ? `${summary.goodPct}% óptimo` : "0 muestras"}
                    </span>
                    <span>P95 {formatVitalValue(item.key, summary.p95)}</span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Curva histórica P75 / RES */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Tendencia histórica de experiencia (P75)"
          description="Evolución real del puntaje RES o de cada fase de carga a lo largo del tiempo."
          action={
            <Segmented
              options={TREND_OPTIONS}
              value={trendKey}
              onChange={(k) => setTrendKey(k)}
            />
          }
        />

        <div className="p-5">
          {chartData.length === 0 ? (
            <div className="space-y-4 py-6">
              <EmptyState
                icon={Gauge}
                title="Esperando métricas Core Web Vitals reales"
                description="El mismo script /beacon.js mide automáticamente FCP, LCP, INP, CLS, TTFB y Carga DOM sin instalar librerías adicionales:"
              />
              <div className="mx-auto max-w-xl rounded-xl border border-line bg-inset p-3.5">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-2">
                    <Code2 className="h-3.5 w-3.5 text-accent" />
                    Etiqueta única Audiencia + Speed Insights
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => void copySnippet()}>
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-ok" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? "Copiado" : "Copiar"}
                  </Button>
                </div>
                <pre className="overflow-x-auto font-mono text-xs text-ink">{beaconSnippet}</pre>
              </div>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="vitalsTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={chartStroke} stopOpacity={0.24} />
                      <stop offset="95%" stopColor={chartStroke} stopOpacity={0} />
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
                    domain={trendKey === "resScore" ? [0, 100] : ["auto", "auto"]}
                    unit={trendKey === "resScore" ? "" : "ms"}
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
                    formatter={(value) => [
                      trendKey === "resScore"
                        ? `${value ?? "—"} / 100`
                        : `${value ?? "—"} ms`,
                      TREND_OPTIONS.find((o) => o.value === trendKey)?.label ?? trendKey,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey={trendKey}
                    stroke={chartStroke}
                    strokeWidth={1.8}
                    fillOpacity={1}
                    fill="url(#vitalsTrendFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </Card>

      {/* Desglose por ruta y por región */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Tabla de rendimiento por ruta */}
        <Card className="overflow-hidden xl:col-span-8">
          <CardHeader
            title={
              <span className="inline-flex items-center gap-2">
                <Route className="h-4 w-4 text-info" />
                Rendimiento por ruta
              </span>
            }
            description="Detecta qué páginas tienen cuellos de botella en renderizado, interactividad o servidor."
          />

          {insights.routes.length === 0 ? (
            <EmptyState
              icon={Route}
              title="Sin rutas evaluadas"
              description="Las páginas aparecerán aquí conforme el beacon envíe mediciones reales."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line bg-surface-2 text-[11px] font-medium text-ink-3">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Ruta</th>
                    <th className="px-3 py-2.5 font-medium">RES</th>
                    <th className="px-3 py-2.5 font-medium">FCP</th>
                    <th className="px-3 py-2.5 font-medium">LCP</th>
                    <th className="px-3 py-2.5 font-medium">INP</th>
                    <th className="px-3 py-2.5 font-medium">CLS</th>
                    <th className="px-5 py-2.5 text-right font-medium">TTFB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-mono text-[12px]">
                  {insights.routes.map((r) => {
                    const rm = ratingMeta(r.rating);
                    return (
                      <tr key={r.path} className="transition-colors hover:bg-hover/50">
                        <td className="max-w-[220px] truncate px-5 py-3 text-ink">
                          <span>{r.path}</span>
                          <span className="ml-2 text-[10.5px] text-ink-3">
                            ({r.samples})
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <Badge tone={rm.tone} className="font-mono">
                            {r.resScore}
                          </Badge>
                        </td>
                        <td
                          className={cx(
                            "whitespace-nowrap px-3 py-3 tabular-nums",
                            cellToneClass("fcp", r.fcpP75)
                          )}
                        >
                          {formatVitalValue("fcp", r.fcpP75)}
                        </td>
                        <td
                          className={cx(
                            "whitespace-nowrap px-3 py-3 tabular-nums",
                            cellToneClass("lcp", r.lcpP75)
                          )}
                        >
                          {formatVitalValue("lcp", r.lcpP75)}
                        </td>
                        <td
                          className={cx(
                            "whitespace-nowrap px-3 py-3 tabular-nums",
                            cellToneClass("inp", r.inpP75)
                          )}
                        >
                          {formatVitalValue("inp", r.inpP75)}
                        </td>
                        <td
                          className={cx(
                            "whitespace-nowrap px-3 py-3 tabular-nums",
                            cellToneClass("cls", r.clsP75)
                          )}
                        >
                          {formatVitalValue("cls", r.clsP75)}
                        </td>
                        <td
                          className={cx(
                            "whitespace-nowrap px-5 py-3 text-right tabular-nums",
                            cellToneClass("ttfb", r.ttfbP75)
                          )}
                        >
                          {formatVitalValue("ttfb", r.ttfbP75)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Velocidad percibida por país */}
        <Card className="p-5 xl:col-span-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Globe2 className="h-4 w-4 text-ok" />
              Experiencia por país
            </span>
            <span className="font-mono text-[11px] text-ink-3">RES · LCP · TTFB</span>
          </div>

          {insights.countries.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin datos geográficos de rendimiento aún.</p>
          ) : (
            <div className="mt-4 divide-y divide-line">
              {insights.countries.map((c) => {
                const tone: Tone =
                  c.resScore >= 90 ? "ok" : c.resScore >= 50 ? "warn" : "crit";
                return (
                  <div
                    key={c.country}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-ink">
                        <span aria-hidden="true">{countryCodeToFlag(c.country)}</span>
                        <span className="truncate font-medium">
                          {formatCountryName(c.country)}
                        </span>
                      </div>
                      <span className="font-mono text-[10.5px] text-ink-3">
                        {c.samples} muestra(s)
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 font-mono text-[11.5px] tabular-nums">
                      <Badge tone={tone} className="font-mono">
                        {c.resScore}
                      </Badge>
                      <span className="text-ink-2">
                        {formatVitalValue("lcp", c.lcpP75)}
                      </span>
                      <span className="text-ink-3">
                        {formatVitalValue("ttfb", c.ttfbP75)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
