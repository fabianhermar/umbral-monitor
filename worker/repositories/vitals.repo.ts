/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/repositories/vitals.repo.ts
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
 * Repositorio y Motor Estadístico — Speed Insights & Core Web Vitals (D1)
 * ============================================================================
 * Calcula percentiles reales P50, P75 (estándar Google CrUX / Vercel) y P95,
 * distribución Bueno / Mejorable / Deficiente y el Real Experience Score (RES)
 * global, por ruta y por país.
 */

export type VitalMetricKey = "lcp" | "inp" | "cls" | "fcp" | "ttfb" | "load";
export type VitalRating = "good" | "needs-improvement" | "poor" | "empty";

export interface InsertWebVitalsInput {
  id: string;
  siteId: string;
  occurredAt: string;
  host: string;
  path: string;
  country: string;
  deviceType: "desktop" | "mobile" | "tablet";
  browser: string;
  os: string;
  connectionType: string | null;
  lcpMs: number | null;
  fcpMs: number | null;
  inpMs: number | null;
  clsScore: number | null;
  ttfbMs: number | null;
  loadMs: number | null;
}

export interface VitalMetricSummary {
  p50: number | null;
  p75: number | null;
  p95: number | null;
  samples: number;
  rating: VitalRating;
  goodPct: number;
  needsImprovementPct: number;
  poorPct: number;
}

export interface SpeedInsightsResponsePayload {
  windowHours: number;
  deviceFilter: "all" | "desktop" | "mobile";
  sampleCount: number;
  realExperienceScore: number | null;
  scoreRating: VitalRating;
  metrics: Record<VitalMetricKey, VitalMetricSummary>;
  series: Array<{
    bucket: string;
    samples: number;
    resScore: number | null;
    lcpP75: number | null;
    fcpP75: number | null;
    inpP75: number | null;
    ttfbP75: number | null;
  }>;
  routes: Array<{
    path: string;
    host: string;
    samples: number;
    resScore: number;
    rating: VitalRating;
    lcpP75: number | null;
    inpP75: number | null;
    clsP75: number | null;
    fcpP75: number | null;
    ttfbP75: number | null;
  }>;
  countries: Array<{
    country: string;
    samples: number;
    resScore: number;
    lcpP75: number | null;
    ttfbP75: number | null;
  }>;
}

/** Umbrales oficiales de Core Web Vitals (Google Web.dev / Vercel Speed Insights) */
export const VITAL_THRESHOLDS: Record<VitalMetricKey, { good: number; poor: number }> = {
  lcp: { good: 2500, poor: 4000 },
  inp: { good: 200, poor: 500 },
  cls: { good: 0.1, poor: 0.25 },
  fcp: { good: 1800, poor: 3000 },
  ttfb: { good: 800, poor: 1800 },
  load: { good: 2800, poor: 5000 },
};

export function evaluateVitalRating(key: VitalMetricKey, value: number | null): VitalRating {
  if (value === null || !Number.isFinite(value)) return "empty";
  const t = VITAL_THRESHOLDS[key];
  if (value <= t.good) return "good";
  if (value <= t.poor) return "needs-improvement";
  return "poor";
}

/** Convierte el valor P75 de una métrica en un puntaje continuo 0–100 estilo Lighthouse/Vercel */
export function scoreSingleVital(key: VitalMetricKey, value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  const { good, poor } = VITAL_THRESHOLDS[key];
  if (value <= 0) return 100;
  if (value <= good) {
    // 90 a 100 en el rango óptimo
    const ratio = value / good;
    return Math.round(100 - ratio * 10);
  }
  if (value <= poor) {
    // 50 a 89 en el rango mejorable
    const ratio = (value - good) / (poor - good);
    return Math.round(89 - ratio * 39);
  }
  // < 50 en el rango deficiente, cayendo suavemente hasta 5
  const excessRatio = Math.min(1, (value - poor) / (poor * 1.2));
  return Math.max(5, Math.round(49 - excessRatio * 44));
}

/**
 * Calcula el Real Experience Score (RES 0–100) ponderando las métricas disponibles:
 * LCP (30%), INP (30%), CLS (25%), FCP (15%), con respaldo a TTFB si faltan otras.
 */
export function computeRealExperienceScore(input: {
  lcpP75: number | null;
  inpP75: number | null;
  clsP75: number | null;
  fcpP75: number | null;
  ttfbP75?: number | null;
}): number | null {
  const weights: Array<{ score: number | null; weight: number }> = [
    { score: scoreSingleVital("lcp", input.lcpP75), weight: 0.3 },
    { score: scoreSingleVital("inp", input.inpP75), weight: 0.3 },
    { score: scoreSingleVital("cls", input.clsP75), weight: 0.25 },
    { score: scoreSingleVital("fcp", input.fcpP75), weight: 0.15 },
  ];

  let weightedSum = 0;
  let totalWeight = 0;
  for (const item of weights) {
    if (item.score !== null) {
      weightedSum += item.score * item.weight;
      totalWeight += item.weight;
    }
  }

  if (totalWeight === 0) {
    return scoreSingleVital("ttfb", input.ttfbP75 ?? null);
  }

  return Math.max(0, Math.min(100, Math.round(weightedSum / totalWeight)));
}

export function evaluateResScoreRating(score: number | null): VitalRating {
  if (score === null) return "empty";
  if (score >= 90) return "good";
  if (score >= 50) return "needs-improvement";
  return "poor";
}

function percentileFromSorted(sorted: number[], p: number, decimals = 0): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  const factor = 10 ** decimals;
  return Math.round(sorted[idx] * factor) / factor;
}

function summarizeMetricValues(key: VitalMetricKey, rawValues: Array<number | null>): VitalMetricSummary {
  const valid = rawValues
    .filter((v): v is number => v !== null && Number.isFinite(v))
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return {
      p50: null,
      p75: null,
      p95: null,
      samples: 0,
      rating: "empty",
      goodPct: 0,
      needsImprovementPct: 0,
      poorPct: 0,
    };
  }

  const decimals = key === "cls" ? 3 : 0;
  const p50 = percentileFromSorted(valid, 50, decimals);
  const p75 = percentileFromSorted(valid, 75, decimals);
  const p95 = percentileFromSorted(valid, 95, decimals);

  const { good, poor } = VITAL_THRESHOLDS[key];
  let goodCount = 0;
  let niCount = 0;
  let poorCount = 0;

  for (const v of valid) {
    if (v <= good) goodCount += 1;
    else if (v <= poor) niCount += 1;
    else poorCount += 1;
  }

  const total = valid.length;
  const goodPct = Math.round((goodCount / total) * 100);
  const poorPct = Math.round((poorCount / total) * 100);
  const needsImprovementPct = Math.max(0, 100 - goodPct - poorPct);

  return {
    p50,
    p75,
    p95,
    samples: total,
    rating: evaluateVitalRating(key, p75),
    goodPct,
    needsImprovementPct,
    poorPct,
  };
}

function createEmptySpeedInsights(
  windowHours: number,
  deviceFilter: "all" | "desktop" | "mobile"
): SpeedInsightsResponsePayload {
  const emptyMetric: VitalMetricSummary = {
    p50: null,
    p75: null,
    p95: null,
    samples: 0,
    rating: "empty",
    goodPct: 0,
    needsImprovementPct: 0,
    poorPct: 0,
  };
  return {
    windowHours,
    deviceFilter,
    sampleCount: 0,
    realExperienceScore: null,
    scoreRating: "empty",
    metrics: {
      lcp: { ...emptyMetric },
      inp: { ...emptyMetric },
      cls: { ...emptyMetric },
      fcp: { ...emptyMetric },
      ttfb: { ...emptyMetric },
      load: { ...emptyMetric },
    },
    series: [],
    routes: [],
    countries: [],
  };
}

export async function insertWebVitalsEvent(
  db: D1Database,
  ev: InsertWebVitalsInput
): Promise<boolean> {
  try {
    await db
      .prepare(
        `INSERT OR IGNORE INTO web_vitals_events (
          id, site_id, occurred_at, host, path, country, device_type,
          browser, os, connection_type, lcp_ms, fcp_ms, inp_ms, cls_score, ttfb_ms, load_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ev.id,
        ev.siteId,
        ev.occurredAt,
        ev.host,
        ev.path,
        ev.country,
        ev.deviceType,
        ev.browser,
        ev.os,
        ev.connectionType,
        ev.lcpMs,
        ev.fcpMs,
        ev.inpMs,
        ev.clsScore,
        ev.ttfbMs,
        ev.loadMs
      )
      .run();
    return true;
  } catch {
    return false;
  }
}

interface RawVitalRow {
  occurred_at: string;
  host: string;
  path: string;
  country: string;
  lcp_ms: number | null;
  fcp_ms: number | null;
  inp_ms: number | null;
  cls_score: number | null;
  ttfb_ms: number | null;
  load_ms: number | null;
}

export async function getSpeedInsights(
  db: D1Database,
  options: {
    siteId?: string;
    hours: number;
    device: "all" | "desktop" | "mobile";
  }
): Promise<SpeedInsightsResponsePayload> {
  const { siteId, hours, device } = options;
  const sinceIso = new Date(Date.now() - hours * 3600_000).toISOString();

  const clauses: string[] = ["occurred_at >= ?"];
  const bindings: unknown[] = [sinceIso];

  if (siteId) {
    clauses.push("site_id = ?");
    bindings.push(siteId);
  }
  if (device === "desktop") {
    clauses.push("device_type = 'desktop'");
  } else if (device === "mobile") {
    clauses.push("device_type IN ('mobile', 'tablet')");
  }

  try {
    const res = await db
      .prepare(
        `SELECT occurred_at, host, path, country, lcp_ms, fcp_ms, inp_ms, cls_score, ttfb_ms, load_ms
         FROM web_vitals_events
         WHERE ${clauses.join(" AND ")}
         ORDER BY occurred_at DESC
         LIMIT 3000`
      )
      .bind(...bindings)
      .all<RawVitalRow>();

    const rows = res.results ?? [];
    if (rows.length === 0) {
      return createEmptySpeedInsights(hours, device);
    }

    const metrics: Record<VitalMetricKey, VitalMetricSummary> = {
      lcp: summarizeMetricValues("lcp", rows.map((r) => r.lcp_ms)),
      inp: summarizeMetricValues("inp", rows.map((r) => r.inp_ms)),
      cls: summarizeMetricValues("cls", rows.map((r) => r.cls_score)),
      fcp: summarizeMetricValues("fcp", rows.map((r) => r.fcp_ms)),
      ttfb: summarizeMetricValues("ttfb", rows.map((r) => r.ttfb_ms)),
      load: summarizeMetricValues("load", rows.map((r) => r.load_ms)),
    };

    const realExperienceScore = computeRealExperienceScore({
      lcpP75: metrics.lcp.p75,
      inpP75: metrics.inp.p75,
      clsP75: metrics.cls.p75,
      fcpP75: metrics.fcp.p75,
      ttfbP75: metrics.ttfb.p75,
    });

    // Serie temporal P75 por hora (<= 48h) o por día (> 48h)
    const byBucket = new Map<string, RawVitalRow[]>();
    for (const row of rows) {
      const key =
        hours <= 48
          ? `${row.occurred_at.slice(0, 13)}:00:00Z`
          : `${row.occurred_at.slice(0, 10)}T00:00:00Z`;
      const arr = byBucket.get(key) ?? [];
      arr.push(row);
      byBucket.set(key, arr);
    }

    const series = Array.from(byBucket.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([bucket, list]) => {
        const lcpP75 = summarizeMetricValues("lcp", list.map((r) => r.lcp_ms)).p75;
        const fcpP75 = summarizeMetricValues("fcp", list.map((r) => r.fcp_ms)).p75;
        const inpP75 = summarizeMetricValues("inp", list.map((r) => r.inp_ms)).p75;
        const clsP75 = summarizeMetricValues("cls", list.map((r) => r.cls_score)).p75;
        const ttfbP75 = summarizeMetricValues("ttfb", list.map((r) => r.ttfb_ms)).p75;
        return {
          bucket,
          samples: list.length,
          resScore: computeRealExperienceScore({ lcpP75, inpP75, clsP75, fcpP75, ttfbP75 }),
          lcpP75,
          fcpP75,
          inpP75,
          ttfbP75,
        };
      });

    // Agrupación por ruta
    const byRoute = new Map<string, RawVitalRow[]>();
    for (const row of rows) {
      const arr = byRoute.get(row.path) ?? [];
      arr.push(row);
      byRoute.set(row.path, arr);
    }

    const routes = Array.from(byRoute.entries())
      .map(([path, list]) => {
        const lcpP75 = summarizeMetricValues("lcp", list.map((r) => r.lcp_ms)).p75;
        const inpP75 = summarizeMetricValues("inp", list.map((r) => r.inp_ms)).p75;
        const clsP75 = summarizeMetricValues("cls", list.map((r) => r.cls_score)).p75;
        const fcpP75 = summarizeMetricValues("fcp", list.map((r) => r.fcp_ms)).p75;
        const ttfbP75 = summarizeMetricValues("ttfb", list.map((r) => r.ttfb_ms)).p75;
        const resScore =
          computeRealExperienceScore({ lcpP75, inpP75, clsP75, fcpP75, ttfbP75 }) ?? 100;
        return {
          path,
          host: list[0]?.host ?? "",
          samples: list.length,
          resScore,
          rating: evaluateResScoreRating(resScore),
          lcpP75,
          inpP75,
          clsP75,
          fcpP75,
          ttfbP75,
        };
      })
      .sort((a, b) => b.samples - a.samples)
      .slice(0, 12);

    // Agrupación por país
    const byCountry = new Map<string, RawVitalRow[]>();
    for (const row of rows) {
      const arr = byCountry.get(row.country) ?? [];
      arr.push(row);
      byCountry.set(row.country, arr);
    }

    const countries = Array.from(byCountry.entries())
      .map(([country, list]) => {
        const lcpP75 = summarizeMetricValues("lcp", list.map((r) => r.lcp_ms)).p75;
        const inpP75 = summarizeMetricValues("inp", list.map((r) => r.inp_ms)).p75;
        const clsP75 = summarizeMetricValues("cls", list.map((r) => r.cls_score)).p75;
        const fcpP75 = summarizeMetricValues("fcp", list.map((r) => r.fcp_ms)).p75;
        const ttfbP75 = summarizeMetricValues("ttfb", list.map((r) => r.ttfb_ms)).p75;
        const resScore =
          computeRealExperienceScore({ lcpP75, inpP75, clsP75, fcpP75, ttfbP75 }) ?? 100;
        return {
          country,
          samples: list.length,
          resScore,
          lcpP75,
          ttfbP75,
        };
      })
      .sort((a, b) => b.samples - a.samples)
      .slice(0, 8);

    return {
      windowHours: hours,
      deviceFilter: device,
      sampleCount: rows.length,
      realExperienceScore,
      scoreRating: evaluateResScoreRating(realExperienceScore),
      metrics,
      series,
      routes,
      countries,
    };
  } catch {
    return createEmptySpeedInsights(hours, device);
  }
}
