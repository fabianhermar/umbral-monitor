/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/status/StatusLatencyChart.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { Activity } from "lucide-react";
import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { STATUS_I18N, type StatusLang } from "../../constants/status-i18n";
import { fetchPublicLatencySeries } from "../../services/status.client";
import type { PublicLatencyPoint, PublicServiceComponent } from "../../types/status.types";
import { Card, Segmented } from "../ui/primitives";

interface StatusLatencyChartProps {
  initialSeries: PublicLatencyPoint[];
  components: PublicServiceComponent[];
  lang: StatusLang;
}

function formatBucketTick(iso: string, hours: number, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (hours > 24) {
    return d.toLocaleDateString(locale, { day: "2-digit", month: "short" });
  }
  return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

export function StatusLatencyChart({ initialSeries, components, lang }: StatusLatencyChartProps) {
  const [hours, setHours] = useState<string>("24");
  const [selectedId, setSelectedId] = useState<string>("all");
  const [series, setSeries] = useState<PublicLatencyPoint[]>(initialSeries);
  const [loading, setLoading] = useState(false);
  const t = STATUS_I18N[lang];

  useEffect(() => {
    if (selectedId === "all" && hours === "24") {
      setSeries(initialSeries);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetchPublicLatencySeries(selectedId, Number(hours))
      .then((data) => {
        if (!cancelled) setSeries(data);
      })
      .catch(() => {
        if (!cancelled) setSeries([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, hours, initialSeries]);

  const validAvgs = series
    .map((p) => p.avgLatencyMs)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const overallAvg =
    validAvgs.length > 0
      ? Math.round(validAvgs.reduce((a, b) => a + b, 0) / validAvgs.length)
      : null;

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-ok" />
            <h2 className="text-sm font-semibold text-ink">{t.latencyChart.title}</h2>
          </div>
          <p className="mt-0.5 text-xs text-ink-3">
            {t.latencyChart.subtitle}
            {overallAvg !== null ? ` · ${t.latencyChart.currentAvg(overallAvg)}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.latencyChart.filterAria}
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="h-8 rounded-lg border border-line bg-inset px-2.5 text-xs text-ink focus:border-line-strong focus:outline-none"
          >
            <option value="all">{t.latencyChart.allServices}</option>
            {components.map((comp) => (
              <option key={comp.id} value={comp.id}>
                {comp.name}
              </option>
            ))}
          </select>

          <Segmented
            value={hours}
            onChange={setHours}
            options={[
              { value: "24", label: t.latencyChart.hours24 },
              { value: "168", label: t.latencyChart.days7 },
            ]}
          />
        </div>
      </div>

      <div className="mt-4 h-56 w-full">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-ink-3">
            {t.latencyChart.loading}
          </div>
        ) : series.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-line text-xs text-ink-3">
            {t.latencyChart.empty}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="statusAvgGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--signal-mint)" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="var(--signal-mint)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="statusP95Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--signal-cobalt)" stopOpacity={0.14} />
                  <stop offset="95%" stopColor="var(--signal-cobalt)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="bucket"
                tickFormatter={(val) => formatBucketTick(String(val), Number(hours), t.locale)}
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                tickFormatter={(v) => `${v}ms`}
                tick={{ fill: "var(--ink-muted)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "10px",
                  fontSize: "12px",
                  color: "var(--ink-primary)",
                }}
                labelFormatter={(val) =>
                  new Date(String(val)).toLocaleString(t.locale, {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                }
                formatter={(value, name) => [
                  `${value ?? "—"} ms`,
                  name === "avgLatencyMs" ? t.latencyChart.avgSeries : t.latencyChart.p95Series,
                ]}
              />
              <Area
                type="monotone"
                dataKey="p95LatencyMs"
                stroke="var(--signal-cobalt)"
                strokeWidth={1.5}
                strokeDasharray="4 3"
                fill="url(#statusP95Grad)"
                connectNulls
              />
              <Area
                type="monotone"
                dataKey="avgLatencyMs"
                stroke="var(--signal-mint)"
                strokeWidth={2}
                fill="url(#statusAvgGrad)"
                connectNulls
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
