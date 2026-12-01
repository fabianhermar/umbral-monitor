/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/overview/PerimeterRadar.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Índice ponderado de salud perimetral (`45% UP + 25% HDR + 30% DEF`) y
 * desglose proporcional de incidencias activas por categoría.
 */

import { CATEGORY_META, CATEGORY_ORDER, TONE_VAR } from "../../constants/status-meta";
import type { IncidentCategory, IncidentItem, OverviewResponse } from "../../types/dashboard.types";
import { computeHealthScores } from "../../utils/health";
import { computeSvgArcDash } from "../../utils/math";
import { InfoTip } from "../ui/InfoTip";
import { Badge, Card, CardHeader, toneSolidClass } from "../ui/primitives";

interface PerimeterRadarProps {
  overview: OverviewResponse;
  incidents: IncidentItem[];
}

export function PerimeterRadar({ overview, incidents }: PerimeterRadarProps) {
  const scores = computeHealthScores(overview);
  const outerArc = computeSvgArcDash(scores.uptime, 68);
  const midArc = computeSvgArcDash(scores.headers, 54);
  const innerArc = computeSvgArcDash(scores.defense, 40);

  const activeIncidents = incidents.filter((i) => i.status !== "resolved");
  const countsByCategory = new Map<IncidentCategory, number>();
  for (const inc of activeIncidents) {
    countsByCategory.set(inc.category, (countsByCategory.get(inc.category) ?? 0) + 1);
  }
  const maxCategoryCount = Math.max(1, ...Array.from(countsByCategory.values()));

  const indexTone = scores.index >= 90 ? "ok" : scores.index >= 70 ? "warn" : "crit";

  const pillars = [
    {
      key: "metric-up",
      code: "UP",
      label: "Disponibilidad (45%)",
      value: scores.uptime,
      color: "var(--signal-mint)",
    },
    {
      key: "metric-hdr",
      code: "HDR",
      label: "Cabeceras HTTP (25%)",
      value: scores.headers,
      color: "var(--signal-cobalt)",
    },
    {
      key: "metric-def",
      code: "DEF",
      label: "Calma operativa (30%)",
      value: scores.defense,
      color: "var(--signal-vermilion)",
    },
  ];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            Índice de salud
            <InfoTip glossaryKey="perimeter-score" align="left" />
          </span>
        }
        description="Postura combinada en las últimas 24 horas."
        action={
          <Badge tone={indexTone} dot>
            {scores.index}/100
          </Badge>
        }
      />

      <div className="flex flex-1 flex-col justify-between gap-5 p-5">
        {/* Anillos concéntricos + desglose ponderado */}
        <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col">
          <div className="relative h-40 w-40 shrink-0">
            <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="80" cy="80" r="68" fill="none" stroke="var(--border-subtle)" strokeWidth="5.5" />
              <circle cx="80" cy="80" r="54" fill="none" stroke="var(--border-subtle)" strokeWidth="5.5" />
              <circle cx="80" cy="80" r="40" fill="none" stroke="var(--border-subtle)" strokeWidth="5.5" />

              <circle
                cx="80"
                cy="80"
                r="68"
                fill="none"
                stroke="var(--signal-mint)"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={outerArc.circumference}
                strokeDashoffset={outerArc.offset}
                className="transition-all duration-700"
              />
              <circle
                cx="80"
                cy="80"
                r="54"
                fill="none"
                stroke="var(--signal-cobalt)"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={midArc.circumference}
                strokeDashoffset={midArc.offset}
                className="transition-all duration-700"
              />
              <circle
                cx="80"
                cy="80"
                r="40"
                fill="none"
                stroke="var(--signal-vermilion)"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={innerArc.circumference}
                strokeDashoffset={innerArc.offset}
                className="transition-all duration-700"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-ink">
                {scores.index}
              </span>
              <span className="text-[11px] text-ink-3">de 100</span>
            </div>
          </div>

          <div className="w-full space-y-3">
            {pillars.map((p) => (
              <div key={p.code} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-ink-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: p.color }}
                    />
                    <span className="font-mono text-[11px] font-medium text-ink">{p.code}</span>
                    <span className="text-ink-3">{p.label}</span>
                    <InfoTip glossaryKey={p.key} />
                  </span>
                  <span className="font-mono font-medium tabular-nums text-ink">{p.value}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(4, p.value)}%`, backgroundColor: p.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Distribución por categoría */}
        <div className="border-t border-line pt-4">
          <div className="mb-2.5 flex items-center justify-between text-xs">
            <span className="font-medium text-ink-2">Incidencias activas por tipo</span>
            <span className="font-mono text-ink-3">{activeIncidents.length} activa(s)</span>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
            {CATEGORY_ORDER.map((catId) => {
              const meta = CATEGORY_META[catId];
              const count = countsByCategory.get(catId) ?? 0;
              const widthPct = count > 0 ? Math.max(12, (count / maxCategoryCount) * 100) : 0;

              return (
                <div key={catId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 text-ink-2">
                      <span className={`h-1.5 w-1.5 rounded-full ${toneSolidClass[meta.tone]}`} />
                      {meta.label}
                    </span>
                    <span className="font-mono text-[11px] font-medium tabular-nums text-ink">
                      {count}
                    </span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${widthPct}%`, backgroundColor: TONE_VAR[meta.tone] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
}
