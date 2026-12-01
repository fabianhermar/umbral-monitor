/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/telemetry/TelemetryWave.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Gráfica de latencia histórica (6h, 24h, 72h) y lectura estadística
 * de percentiles (`P50`, `P95`, `Pico máximo` y conteo de fallos).
 */

import { Activity } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SiteSummary, UptimePoint } from "../../types/dashboard.types";
import { computePercentile } from "../../utils/math";
import { InfoTip } from "../ui/InfoTip";
import { Card, CardHeader, EmptyState, Segmented, cx } from "../ui/primitives";

interface TelemetryWaveProps {
  checks: UptimePoint[];
  sites: SiteSummary[];
  hours: number;
  onChangeHours: (hours: number) => void;
}

const RANGE_OPTIONS = [
  { value: "6", label: "6h" },
  { value: "24", label: "24h" },
  { value: "72", label: "72h" },
] as const;

export function TelemetryWave({ checks, sites, hours, onChangeHours }: TelemetryWaveProps) {
  const siteNameMap = new Map(sites.map((s) => [s.id, s.domain]));

  const okLatencies = checks
    .filter((c) => c.ok === 1)
    .map((c) => c.latency_ms)
    .sort((a, b) => a - b);

  const p50 = computePercentile(okLatencies, 50);
  const p95 = computePercentile(okLatencies, 95);
  const maxMs = okLatencies.length ? okLatencies[okLatencies.length - 1] : null;
  const failedCount = checks.filter((c) => c.ok === 0).length;

  const data = checks.map((pt) => ({
    time: new Date(pt.checked_at).toLocaleTimeString("es-MX", {
      hour: "2-digit",
      minute: "2-digit",
    }),
    latencyMs: pt.latency_ms,
    ok: pt.ok === 1,
    statusCode: pt.status_code,
    siteName: siteNameMap.get(pt.site_id) ?? pt.site_id,
  }));

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Telemetría de latencia"
        description="Tiempos de respuesta medidos desde Cloudflare Edge hacia tus dominios."
        action={
          <Segmented
            options={RANGE_OPTIONS}
            value={String(hours)}
            onChange={(val) => onChangeHours(Number(val))}
          />
        }
      />

      {/* Franja de percentiles */}
      <div className="grid grid-cols-2 divide-x divide-y divide-line border-b border-line bg-surface-2 sm:grid-cols-4 sm:divide-y-0">
        <div className="px-5 py-3">
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span>P50 Mediana</span>
            <InfoTip glossaryKey="metric-p50" align="left" />
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">
            {p50 !== null ? `${p50} ms` : "—"}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span>P95 Percentil</span>
            <InfoTip glossaryKey="metric-p95" />
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-warn">
            {p95 !== null ? `${p95} ms` : "—"}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span>Pico máximo</span>
            <InfoTip glossaryKey="metric-max-fails" />
          </div>
          <div className="mt-1 font-mono text-base font-semibold tabular-nums text-ink">
            {maxMs !== null ? `${maxMs} ms` : "—"}
          </div>
        </div>

        <div className="px-5 py-3">
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span>Fallos ({hours}h)</span>
            <InfoTip glossaryKey="cf-52x" align="right" />
          </div>
          <div
            className={cx(
              "mt-1 font-mono text-base font-semibold tabular-nums",
              failedCount > 0 ? "text-crit" : "text-ok"
            )}
          >
            {failedCount}
          </div>
        </div>
      </div>

      {/* Área de gráfica */}
      <div className="p-5">
        {data.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={`Sin muestras en las últimas ${hours}h`}
            description="Pulsa «Ejecutar escaneo» en la barra superior para capturar la primera medición."
          />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="umbralLatencyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--signal-cobalt)" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="var(--signal-cobalt)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="time"
                  stroke="var(--ink-muted)"
                  tick={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={28}
                />
                <YAxis
                  stroke="var(--ink-muted)"
                  tick={{ fontSize: 11, fontFamily: "var(--font-mono)" }}
                  tickLine={false}
                  axisLine={false}
                  unit="ms"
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
                  formatter={(value, _name, item) => {
                    const p = item.payload as (typeof data)[number] | undefined;
                    return [
                      `${value ?? "—"} ms · HTTP ${p?.statusCode ?? "ERR"} (${p?.siteName ?? ""})`,
                      p?.ok ? "Respuesta OK" : "Fallo",
                    ];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="latencyMs"
                  stroke="var(--signal-cobalt)"
                  strokeWidth={1.75}
                  fillOpacity={1}
                  fill="url(#umbralLatencyFill)"
                  activeDot={{
                    r: 4,
                    fill: "var(--signal-cobalt)",
                    stroke: "var(--bg-surface)",
                    strokeWidth: 2,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Card>
  );
}
