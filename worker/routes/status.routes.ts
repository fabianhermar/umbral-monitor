/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/routes/status.routes.ts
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
 * Rutas Públicas de Estado (`/api/status/*`, `/status.json`, `/rss.xml`, `/badge.svg`)
 * ============================================================================
 * Completamente públicas (sin autenticación) y seguras para exponer en
 * `status.dominio.com` o `/status`.
 *
 * Protección estricta de cuota D1 (Plan Free):
 *  - Caché en memoria por isolate (TTL 60–120s) + deduplicación de peticiones
 *    concurrentes (`inFlight`) para que 100 visitantes simultáneos ejecuten
 *    solo 1 tanda de lecturas SQL.
 *  - Caché en borde de Cloudflare (`caches.default`) compartido por PoP.
 *  - Respaldo `stale-if-error` (hasta 30 min): si D1 supera su cuota o falla
 *    transitoriamente, se sirve el último snapshot válido en lugar de HTTP 500.
 */

import { Hono, type Context } from "hono";
import { checkRateLimit } from "../middlewares/rate-limit";
import { isD1QuotaError } from "../repositories/status.repo";
import {
  buildPublicLatencySeries,
  buildPublicStatusSummary,
  renderStatusBadgeSvg,
  renderStatusRssXml,
} from "../services/status.service";
import type { Env } from "../types";

export const statusRoutes = new Hono<{ Bindings: Env }>();

interface CachedPayload {
  body: string;
  contentType: string;
  extraHeaders?: Record<string, string>;
  expiresAt: number;
  staleUntil: number;
}

const SUMMARY_TTL_SEC = 60;
const LATENCY_TTL_SEC = 120;
const BADGE_TTL_SEC = 120;
const RSS_TTL_SEC = 120;
const STALE_FALLBACK_MS = 30 * 60_000;

const memoryCache = new Map<string, CachedPayload>();
const inFlightBuilders = new Map<string, Promise<CachedPayload>>();

/**
 * Invalida la caché en memoria del isolate actual cuando el administrador
 * publica o actualiza una incidencia o mantenimiento desde el panel privado.
 */
export function invalidatePublicStatusCache(): void {
  memoryCache.clear();
}

function getEdgeCache(): Cache | null {
  try {
    if (typeof caches !== "undefined" && "default" in caches) {
      return (caches as unknown as { default: Cache }).default;
    }
  } catch {
    // Entornos sin Cache API (ej. Vitest / Node)
  }
  return null;
}

function buildEdgeCacheKey(requestUrl: string, cacheKey: string): Request {
  const origin = new URL(requestUrl).origin;
  return new Request(`${origin}/__umbral_status_cache__/${encodeURIComponent(cacheKey)}`, {
    method: "GET",
  });
}

function toHttpResponse(
  payload: CachedPayload,
  ttlSec: number,
  cacheStatus: "HIT-MEM" | "HIT-EDGE" | "MISS" | "STALE"
): Response {
  const headers = new Headers({
    "Content-Type": payload.contentType,
    "Cache-Control": `public, max-age=${ttlSec}, s-maxage=${ttlSec}, stale-while-revalidate=300`,
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "X-Status-Cache": cacheStatus,
    ...(payload.extraHeaders ?? {}),
  });
  return new Response(payload.body, { status: 200, headers });
}

async function serveCachedStatus(
  c: Context<{ Bindings: Env }>,
  cacheKey: string,
  ttlSec: number,
  build: () => Promise<{ body: string; contentType: string; extraHeaders?: Record<string, string> }>
): Promise<Response> {
  // En DEMO_MODE todo corre en memoria sin D1; no necesita caché persistente.
  if (c.env.DEMO_MODE === "true") {
    const built = await build();
    return toHttpResponse(
      {
        ...built,
        expiresAt: Date.now() + ttlSec * 1000,
        staleUntil: Date.now() + STALE_FALLBACK_MS,
      },
      ttlSec,
      "MISS"
    );
  }

  const now = Date.now();
  const memHit = memoryCache.get(cacheKey);
  if (memHit && memHit.expiresAt > now) {
    return toHttpResponse(memHit, ttlSec, "HIT-MEM");
  }

  // Intentar Edge Cache compartido del PoP antes de consultar D1
  const edgeCache = getEdgeCache();
  const edgeKey = edgeCache ? buildEdgeCacheKey(c.req.url, cacheKey) : null;
  if (edgeCache && edgeKey) {
    try {
      const edgeMatch = await edgeCache.match(edgeKey);
      if (edgeMatch) {
        const body = await edgeMatch.text();
        const contentType =
          edgeMatch.headers.get("content-type") ?? "application/json; charset=utf-8";
        const corp = edgeMatch.headers.get("cross-origin-resource-policy");
        const entry: CachedPayload = {
          body,
          contentType,
          extraHeaders: corp ? { "Cross-Origin-Resource-Policy": corp } : undefined,
          expiresAt: now + ttlSec * 1000,
          staleUntil: now + STALE_FALLBACK_MS,
        };
        memoryCache.set(cacheKey, entry);
        return toHttpResponse(entry, ttlSec, "HIT-EDGE");
      }
    } catch {
      // Ignorar fallos del Edge Cache y continuar con origen
    }
  }

  // Deduplicar peticiones concurrentes sobre la misma clave
  let pending = inFlightBuilders.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      const built = await build();
      const ts = Date.now();
      const entry: CachedPayload = {
        ...built,
        expiresAt: ts + ttlSec * 1000,
        staleUntil: ts + STALE_FALLBACK_MS,
      };
      memoryCache.set(cacheKey, entry);
      if (memoryCache.size > 64) {
        const oldestKey = memoryCache.keys().next().value;
        if (oldestKey) memoryCache.delete(oldestKey);
      }
      return entry;
    })();
    inFlightBuilders.set(cacheKey, pending);
  }

  try {
    const entry = await pending;
    const response = toHttpResponse(entry, ttlSec, "MISS");

    if (edgeCache && edgeKey) {
      const putPromise = edgeCache.put(edgeKey, response.clone()).catch(() => undefined);
      try {
        c.executionCtx.waitUntil(putPromise);
      } catch {
        // Sin executionCtx en algunos entornos de prueba
      }
    }

    return response;
  } catch (err) {
    // Respaldo stale-if-error: si tenemos snapshot reciente en memoria, devolverlo
    if (memHit && memHit.staleUntil > Date.now()) {
      return toHttpResponse(memHit, 30, "STALE");
    }

    if (isD1QuotaError(err)) {
      c.header("Retry-After", "300");
      return c.json(
        {
          error:
            "El servicio de métricas alcanzó temporalmente la cuota diaria de base de datos. Reintenta en unos minutos.",
          code: "D1_QUOTA_EXCEEDED",
        },
        503
      );
    }

    throw err;
  } finally {
    if (inFlightBuilders.get(cacheKey) === pending) {
      inFlightBuilders.delete(cacheKey);
    }
  }
}

statusRoutes.use("*", async (c, next) => {
  const clientIp = c.req.header("cf-connecting-ip") ?? "public-local";
  const rl = checkRateLimit(`public-status:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Demasiadas solicitudes al panel de estado. Reintenta pronto." }, 429);
  }

  c.header("Access-Control-Allow-Origin", "*");
  c.header("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }
  await next();
});

statusRoutes.get("/summary", async (c) => {
  const host = new URL(c.req.url).hostname;
  return serveCachedStatus(c, `summary:${host}`, SUMMARY_TTL_SEC, async () => {
    const summary = await buildPublicStatusSummary(c.env, c.req.url);
    return {
      body: JSON.stringify(summary),
      contentType: "application/json; charset=utf-8",
    };
  });
});

statusRoutes.get("/latency", async (c) => {
  const componentId = c.req.query("componentId")?.trim() || "all";
  const hours = Math.min(168, Math.max(1, Number(c.req.query("hours") ?? "24") || 24));
  return serveCachedStatus(
    c,
    `latency:${componentId}:${hours}`,
    LATENCY_TTL_SEC,
    async () => {
      const series = await buildPublicLatencySeries(
        c.env,
        componentId === "all" ? undefined : componentId,
        hours
      );
      return {
        body: JSON.stringify({ componentId, hours, series }),
        contentType: "application/json; charset=utf-8",
      };
    }
  );
});

statusRoutes.get("/badge.svg", async (c) => {
  const rawLang = c.req.query("lang")?.toLowerCase();
  const rawTheme = c.req.query("theme")?.toLowerCase();
  const lang = rawLang === "en" ? "en" : "es";
  const theme = rawTheme === "light" ? "light" : "dark";
  const host = new URL(c.req.url).hostname;

  return serveCachedStatus(
    c,
    `badge:${host}:${lang}:${theme}`,
    BADGE_TTL_SEC,
    async () => {
      const summary = await buildPublicStatusSummary(c.env, c.req.url);
      const svg = renderStatusBadgeSvg(summary.overallStatus, { lang, theme });
      return {
        body: svg,
        contentType: "image/svg+xml; charset=utf-8",
        extraHeaders: { "Cross-Origin-Resource-Policy": "cross-origin" },
      };
    }
  );
});

statusRoutes.get("/rss.xml", async (c) => {
  const origin = new URL(c.req.url).origin;
  return serveCachedStatus(c, `rss:${origin}`, RSS_TTL_SEC, async () => {
    const summary = await buildPublicStatusSummary(c.env, c.req.url);
    const xml = renderStatusRssXml(summary, origin);
    return {
      body: xml,
      contentType: "application/rss+xml; charset=utf-8",
    };
  });
});
