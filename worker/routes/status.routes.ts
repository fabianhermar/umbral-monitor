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
 * Protegidas con rate-limit generoso por IP y caché corto en borde (30s).
 */

import { Hono } from "hono";
import { checkRateLimit } from "../middlewares/rate-limit";
import {
  buildPublicLatencySeries,
  buildPublicStatusSummary,
  renderStatusBadgeSvg,
  renderStatusRssXml,
} from "../services/status.service";
import type { Env } from "../types";

export const statusRoutes = new Hono<{ Bindings: Env }>();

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
  const summary = await buildPublicStatusSummary(c.env, c.req.url);
  c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  return c.json(summary);
});

statusRoutes.get("/latency", async (c) => {
  const componentId = c.req.query("componentId")?.trim();
  const hours = Number(c.req.query("hours") ?? "24") || 24;
  const series = await buildPublicLatencySeries(c.env, componentId, hours);
  c.header("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
  return c.json({ componentId: componentId || "all", hours, series });
});

statusRoutes.get("/badge.svg", async (c) => {
  const summary = await buildPublicStatusSummary(c.env, c.req.url);
  const rawLang = c.req.query("lang")?.toLowerCase();
  const rawTheme = c.req.query("theme")?.toLowerCase();
  const lang = rawLang === "en" ? "en" : "es";
  const theme = rawTheme === "light" ? "light" : "dark";
  const svg = renderStatusBadgeSvg(summary.overallStatus, { lang, theme });
  return c.body(svg, 200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, max-age=60",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
});

statusRoutes.get("/rss.xml", async (c) => {
  const summary = await buildPublicStatusSummary(c.env, c.req.url);
  const origin = new URL(c.req.url).origin;
  const xml = renderStatusRssXml(summary, origin);
  return c.body(xml, 200, {
    "Content-Type": "application/rss+xml; charset=utf-8",
    "Cache-Control": "public, max-age=60",
  });
});
