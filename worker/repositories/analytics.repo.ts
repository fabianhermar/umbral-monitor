/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/repositories/analytics.repo.ts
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
 * Repositorio SQL (D1) — Analíticas de Audiencia en Tiempo Real y Borde
 * ============================================================================
 * Ejecuta consultas agregadas indexadas sobre `analytics_events` y
 * `edge_traffic_buckets`. Si las tablas aún no existen en un despliegue
 * antiguo sin migrar, degrada de forma segura devolviendo estructuras vacías.
 */

export interface InsertAnalyticsEventInput {
  id: string;
  siteId: string;
  occurredAt: string;
  visitorHash: string;
  eventType: "pageview" | "heartbeat";
  host: string;
  path: string;
  referrerSource: string;
  utmSource: string | null;
  country: string;
  city: string | null;
  region: string | null;
  continent: string | null;
  deviceType: "desktop" | "mobile" | "tablet";
  browser: string;
  os: string;
  screenWidth: number | null;
  language: string | null;
}

export interface UpsertEdgeTrafficBucketInput {
  bucketId: string;
  siteId: string;
  bucketTime: string;
  requests: number;
  cachedRequests: number;
  bytes: number;
  uniqueVisitors: number;
  threats: number;
}

export interface AudienceResponsePayload {
  windowHours: number;
  realtime: {
    activeVisitors5m: number;
    pageviews5m: number;
    activePages: Array<{ path: string; visitors: number }>;
    recentArrivals: Array<{
      id: string;
      occurredAt: string;
      siteId: string;
      host: string;
      path: string;
      country: string;
      city: string | null;
      region: string | null;
      referrerSource: string;
      deviceType: string;
      browser: string;
      os: string;
    }>;
  };
  kpis: {
    uniqueVisitors: number;
    totalPageviews: number;
    viewsPerVisitor: number;
    bounceRatePct: number;
  };
  edgeTraffic: {
    totalRequests: number;
    cachedRequests: number;
    cacheHitRatioPct: number;
    bandwidthBytes: number;
  };
  series: Array<{ bucket: string; visitors: number; pageviews: number }>;
  countries: Array<{ country: string; visitors: number; pageviews: number }>;
  cities: Array<{ city: string; country: string; region: string | null; visitors: number }>;
  referrers: Array<{ source: string; visitors: number; pageviews: number }>;
  topPages: Array<{ path: string; host: string; visitors: number; pageviews: number }>;
  devices: Array<{ device: string; visitors: number }>;
  browsers: Array<{ browser: string; visitors: number }>;
  operatingSystems: Array<{ os: string; visitors: number }>;
}

const EMPTY_AUDIENCE = (windowHours: number): AudienceResponsePayload => ({
  windowHours,
  realtime: {
    activeVisitors5m: 0,
    pageviews5m: 0,
    activePages: [],
    recentArrivals: [],
  },
  kpis: {
    uniqueVisitors: 0,
    totalPageviews: 0,
    viewsPerVisitor: 0,
    bounceRatePct: 0,
  },
  edgeTraffic: {
    totalRequests: 0,
    cachedRequests: 0,
    cacheHitRatioPct: 0,
    bandwidthBytes: 0,
  },
  series: [],
  countries: [],
  cities: [],
  referrers: [],
  topPages: [],
  devices: [],
  browsers: [],
  operatingSystems: [],
});

export async function insertAnalyticsEvent(
  db: D1Database,
  ev: InsertAnalyticsEventInput
): Promise<boolean> {
  try {
    await db
      .prepare(
        `INSERT OR IGNORE INTO analytics_events (
          id, site_id, occurred_at, visitor_hash, event_type, host, path,
          referrer_source, utm_source, country, city, region, continent,
          device_type, browser, os, screen_width, language
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        ev.id,
        ev.siteId,
        ev.occurredAt,
        ev.visitorHash,
        ev.eventType,
        ev.host,
        ev.path,
        ev.referrerSource,
        ev.utmSource,
        ev.country,
        ev.city,
        ev.region,
        ev.continent,
        ev.deviceType,
        ev.browser,
        ev.os,
        ev.screenWidth,
        ev.language
      )
      .run();
    return true;
  } catch {
    return false;
  }
}

export async function upsertEdgeTrafficBucket(
  db: D1Database,
  b: UpsertEdgeTrafficBucketInput
): Promise<void> {
  try {
    await db
      .prepare(
        `INSERT INTO edge_traffic_buckets (
          bucket_id, site_id, bucket_time, requests, cached_requests, bytes, unique_visitors, threats
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(bucket_id) DO UPDATE SET
          requests = excluded.requests,
          cached_requests = excluded.cached_requests,
          bytes = excluded.bytes,
          unique_visitors = excluded.unique_visitors,
          threats = excluded.threats`
      )
      .bind(
        b.bucketId,
        b.siteId,
        b.bucketTime,
        b.requests,
        b.cachedRequests,
        b.bytes,
        b.uniqueVisitors,
        b.threats
      )
      .run();
  } catch {
    // Si la migración 0003 aún no se aplica en remoto, no interrumpir el recolector
  }
}

export async function getAudienceAnalytics(
  db: D1Database,
  options: { siteId?: string; hours: number }
): Promise<AudienceResponsePayload> {
  const { siteId, hours } = options;
  const nowMs = Date.now();
  const sinceWindow = new Date(nowMs - hours * 3600_000).toISOString();
  const since5m = new Date(nowMs - 5 * 60_000).toISOString();

  const siteClause = siteId ? "AND site_id = ?" : "";
  const winBindings: unknown[] = siteId ? [sinceWindow, siteId] : [sinceWindow];
  const rtBindings: unknown[] = siteId ? [since5m, siteId] : [since5m];

  // Agrupación temporal adaptativa: por minuto en 1h, por hora hasta 48h, por día en 7d/30d
  const bucketExpr =
    hours <= 2
      ? "substr(occurred_at, 1, 16) || ':00Z'"
      : hours <= 48
        ? "substr(occurred_at, 1, 13) || ':00:00Z'"
        : "substr(occurred_at, 1, 10) || 'T00:00:00Z'";

  try {
    const [
      rtSummary,
      rtPages,
      rtArrivals,
      winKpis,
      bounceRow,
      edgeRow,
      seriesRows,
      countryRows,
      cityRows,
      referrerRows,
      pageRows,
      deviceRows,
      browserRows,
      osRows,
    ] = await Promise.all([
      db
        .prepare(
          `SELECT
             COUNT(DISTINCT visitor_hash) AS active_visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageviews_5m
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}`
        )
        .bind(...rtBindings)
        .first<{ active_visitors: number | null; pageviews_5m: number | null }>(),

      db
        .prepare(
          `SELECT path, COUNT(DISTINCT visitor_hash) AS visitors
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY path
           ORDER BY visitors DESC
           LIMIT 6`
        )
        .bind(...rtBindings)
        .all<{ path: string; visitors: number }>(),

      db
        .prepare(
          `SELECT id, occurred_at, site_id, host, path, country, city, region,
                  referrer_source, device_type, browser, os
           FROM analytics_events
           WHERE event_type = 'pageview' AND occurred_at >= ? ${siteClause}
           ORDER BY occurred_at DESC
           LIMIT 12`
        )
        .bind(...winBindings)
        .all<{
          id: string;
          occurred_at: string;
          site_id: string;
          host: string;
          path: string;
          country: string;
          city: string | null;
          region: string | null;
          referrer_source: string;
          device_type: string;
          browser: string;
          os: string;
        }>(),

      db
        .prepare(
          `SELECT
             COUNT(DISTINCT visitor_hash) AS unique_visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS total_pageviews
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}`
        )
        .bind(...winBindings)
        .first<{ unique_visitors: number | null; total_pageviews: number | null }>(),

      db
        .prepare(
          `SELECT
             COUNT(*) AS total_v,
             SUM(CASE WHEN total_events = 1 THEN 1 ELSE 0 END) AS single_event_v
           FROM (
             SELECT visitor_hash, COUNT(*) AS total_events
             FROM analytics_events
             WHERE occurred_at >= ? ${siteClause}
             GROUP BY visitor_hash
           )`
        )
        .bind(...winBindings)
        .first<{ total_v: number | null; single_event_v: number | null }>(),

      db
        .prepare(
          `SELECT
             COALESCE(SUM(requests), 0) AS total_requests,
             COALESCE(SUM(cached_requests), 0) AS cached_requests,
             COALESCE(SUM(bytes), 0) AS total_bytes
           FROM edge_traffic_buckets
           WHERE bucket_time >= ? ${siteClause}`
        )
        .bind(...winBindings)
        .first<{
          total_requests: number | null;
          cached_requests: number | null;
          total_bytes: number | null;
        }>(),

      db
        .prepare(
          `SELECT
             ${bucketExpr} AS bucket,
             COUNT(DISTINCT visitor_hash) AS visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageviews
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY bucket
           ORDER BY bucket ASC
           LIMIT 180`
        )
        .bind(...winBindings)
        .all<{ bucket: string; visitors: number; pageviews: number }>(),

      db
        .prepare(
          `SELECT
             country,
             COUNT(DISTINCT visitor_hash) AS visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageviews
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY country
           ORDER BY visitors DESC, pageviews DESC
           LIMIT 10`
        )
        .bind(...winBindings)
        .all<{ country: string; visitors: number; pageviews: number }>(),

      db
        .prepare(
          `SELECT
             city,
             country,
             MAX(region) AS region,
             COUNT(DISTINCT visitor_hash) AS visitors
           FROM analytics_events
           WHERE occurred_at >= ? AND city IS NOT NULL AND city != '' ${siteClause}
           GROUP BY city, country
           ORDER BY visitors DESC
           LIMIT 10`
        )
        .bind(...winBindings)
        .all<{ city: string; country: string; region: string | null; visitors: number }>(),

      db
        .prepare(
          `SELECT
             referrer_source AS source,
             COUNT(DISTINCT visitor_hash) AS visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageviews
           FROM analytics_events
           WHERE event_type = 'pageview' AND occurred_at >= ? ${siteClause}
           GROUP BY referrer_source
           ORDER BY visitors DESC, pageviews DESC
           LIMIT 10`
        )
        .bind(...winBindings)
        .all<{ source: string; visitors: number; pageviews: number }>(),

      db
        .prepare(
          `SELECT
             path,
             MAX(host) AS host,
             COUNT(DISTINCT visitor_hash) AS visitors,
             SUM(CASE WHEN event_type = 'pageview' THEN 1 ELSE 0 END) AS pageviews
           FROM analytics_events
           WHERE event_type = 'pageview' AND occurred_at >= ? ${siteClause}
           GROUP BY path
           ORDER BY pageviews DESC, visitors DESC
           LIMIT 10`
        )
        .bind(...winBindings)
        .all<{ path: string; host: string; visitors: number; pageviews: number }>(),

      db
        .prepare(
          `SELECT device_type AS device, COUNT(DISTINCT visitor_hash) AS visitors
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY device_type
           ORDER BY visitors DESC`
        )
        .bind(...winBindings)
        .all<{ device: string; visitors: number }>(),

      db
        .prepare(
          `SELECT browser, COUNT(DISTINCT visitor_hash) AS visitors
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY browser
           ORDER BY visitors DESC
           LIMIT 6`
        )
        .bind(...winBindings)
        .all<{ browser: string; visitors: number }>(),

      db
        .prepare(
          `SELECT os, COUNT(DISTINCT visitor_hash) AS visitors
           FROM analytics_events
           WHERE occurred_at >= ? ${siteClause}
           GROUP BY os
           ORDER BY visitors DESC
           LIMIT 6`
        )
        .bind(...winBindings)
        .all<{ os: string; visitors: number }>(),
    ]);

    const uniqueVisitors = Number(winKpis?.unique_visitors ?? 0);
    const totalPageviews = Number(winKpis?.total_pageviews ?? 0);
    const viewsPerVisitor =
      uniqueVisitors > 0 ? Number((totalPageviews / uniqueVisitors).toFixed(2)) : 0;

    const totalVisitorsBounce = Number(bounceRow?.total_v ?? 0);
    const singleEventVisitors = Number(bounceRow?.single_event_v ?? 0);
    const bounceRatePct =
      totalVisitorsBounce > 0
        ? Math.round((singleEventVisitors / totalVisitorsBounce) * 100)
        : 0;

    const totalRequests = Number(edgeRow?.total_requests ?? 0);
    const cachedRequests = Number(edgeRow?.cached_requests ?? 0);
    const cacheHitRatioPct =
      totalRequests > 0 ? Number(((cachedRequests / totalRequests) * 100).toFixed(1)) : 0;

    return {
      windowHours: hours,
      realtime: {
        activeVisitors5m: Number(rtSummary?.active_visitors ?? 0),
        pageviews5m: Number(rtSummary?.pageviews_5m ?? 0),
        activePages: rtPages.results ?? [],
        recentArrivals: (rtArrivals.results ?? []).map((r) => ({
          id: r.id,
          occurredAt: r.occurred_at,
          siteId: r.site_id,
          host: r.host,
          path: r.path,
          country: r.country,
          city: r.city,
          region: r.region,
          referrerSource: r.referrer_source,
          deviceType: r.device_type,
          browser: r.browser,
          os: r.os,
        })),
      },
      kpis: {
        uniqueVisitors,
        totalPageviews,
        viewsPerVisitor,
        bounceRatePct,
      },
      edgeTraffic: {
        totalRequests,
        cachedRequests,
        cacheHitRatioPct,
        bandwidthBytes: Number(edgeRow?.total_bytes ?? 0),
      },
      series: (seriesRows.results ?? []).map((s) => ({
        bucket: s.bucket,
        visitors: Number(s.visitors ?? 0),
        pageviews: Number(s.pageviews ?? 0),
      })),
      countries: (countryRows.results ?? []).map((c) => ({
        country: c.country,
        visitors: Number(c.visitors ?? 0),
        pageviews: Number(c.pageviews ?? 0),
      })),
      cities: (cityRows.results ?? []).map((c) => ({
        city: c.city,
        country: c.country,
        region: c.region,
        visitors: Number(c.visitors ?? 0),
      })),
      referrers: (referrerRows.results ?? []).map((r) => ({
        source: r.source,
        visitors: Number(r.visitors ?? 0),
        pageviews: Number(r.pageviews ?? 0),
      })),
      topPages: (pageRows.results ?? []).map((p) => ({
        path: p.path,
        host: p.host,
        visitors: Number(p.visitors ?? 0),
        pageviews: Number(p.pageviews ?? 0),
      })),
      devices: (deviceRows.results ?? []).map((d) => ({
        device: d.device,
        visitors: Number(d.visitors ?? 0),
      })),
      browsers: (browserRows.results ?? []).map((b) => ({
        browser: b.browser,
        visitors: Number(b.visitors ?? 0),
      })),
      operatingSystems: (osRows.results ?? []).map((o) => ({
        os: o.os,
        visitors: Number(o.visitors ?? 0),
      })),
    };
  } catch {
    return EMPTY_AUDIENCE(hours);
  }
}
