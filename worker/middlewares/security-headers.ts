/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/middlewares/security-headers.ts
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
 * Middleware de Cabeceras Defensivas HTTP
 * ============================================================================
 * Aplica CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Permissions-Policy
 * y Cache-Control estricto a todas las respuestas servidas por el Worker.
 */

import type { Context, Next } from "hono";
import { DASHBOARD_CSP } from "../constants/security";

export async function securityHeadersMiddleware(c: Context, next: Next) {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");

  // El script /beacon.js y la insignia pública /badge.svg se incrustan en sitios externos
  if (
    c.req.path === "/beacon.js" ||
    c.req.path === "/badge.svg" ||
    c.req.path === "/api/status/badge.svg"
  ) {
    c.header("Cross-Origin-Resource-Policy", "cross-origin");
    return;
  }

  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
  c.header("Cross-Origin-Opener-Policy", "same-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  c.header("Content-Security-Policy", DASHBOARD_CSP);

  const isPublicStatusEndpoint =
    c.req.path.startsWith("/api/status") ||
    c.req.path === "/status.json" ||
    c.req.path === "/rss.xml";

  if (c.req.path.startsWith("/api/") && !isPublicStatusEndpoint) {
    c.header("Cache-Control", "no-store, max-age=0");
  }
}
