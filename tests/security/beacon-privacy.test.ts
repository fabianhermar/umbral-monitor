/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  tests/security/beacon-privacy.test.ts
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
 * Suite de Seguridad 06 — Privacidad del Beacon, Anti-Bots y CORS Estricto
 * ============================================================================
 */

import { describe, expect, it } from "vitest";
import worker from "../../worker/index";
import {
  computeRealExperienceScore,
  evaluateVitalRating,
} from "../../worker/repositories/vitals.repo";
import type { Env } from "../../worker/types";
import {
  computeDailyVisitorHash,
  isKnownBotUserAgent,
  normalizeReferrerSource,
  parseVisitorTech,
  sanitizePagePath,
  validateBeaconPayload,
} from "../../worker/validators/beacon.validator";

const mockExecutionCtx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
  props: {},
} as unknown as ExecutionContext;

function createMockD1(): D1Database {
  const stmt = {
    bind() {
      return stmt;
    },
    async first() {
      return null;
    },
    async all() {
      return { results: [], success: true, meta: {} };
    },
    async run() {
      return { success: true, meta: { changes: 1 } };
    },
  };
  return {
    prepare: () => stmt,
    batch: async () => [],
    exec: async () => ({ count: 0, duration: 0 }),
    withSession: () => ({}) as D1DatabaseSession,
    dump: async () => new ArrayBuffer(0),
  } as unknown as D1Database;
}

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: createMockD1(),
    ENVIRONMENT: "production",
    DASHBOARD_ADMIN_EMAIL: "owner@ejemplo.com",
    DASHBOARD_API_KEY: "clave_maestra_produccion_super_larga_2026!",
    ...overrides,
  };
}

describe("Beacon Privacy & Anti-Bot Validation", () => {
  it("filtra crawlers, scrapers y sondas sintéticas permitiendo navegadores humanos", () => {
    expect(isKnownBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isKnownBotUserAgent("curl/8.5.0")).toBe(true);
    expect(isKnownBotUserAgent("HeadlessChrome/124.0.0.0")).toBe(true);
    expect(isKnownBotUserAgent("UMBRAL-Probe/1.0")).toBe(true);
    expect(isKnownBotUserAgent("")).toBe(true);

    expect(
      isKnownBotUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
      )
    ).toBe(false);
  });

  it("elimina query strings y fragmentos sensibles al sanitizar rutas", () => {
    expect(sanitizePagePath("/checkout?session_token=sec_999&email=a@b.com#card")).toBe(
      "/checkout"
    );
    expect(sanitizePagePath("https://ejemplo.com//docs///guia?utm_source=x")).toBe("/docs/guia");
  });

  it("normaliza referrers externos y descarta auto-referencias del propio dominio", () => {
    const allowed = ["ejemplo.com", "www.ejemplo.com"];
    expect(normalizeReferrerSource("https://www.ejemplo.com/login", undefined, allowed)).toBe(
      "Directo"
    );
    expect(normalizeReferrerSource("https://www.google.com.mx/search?q=x", undefined, allowed)).toBe(
      "Google"
    );
    expect(normalizeReferrerSource("https://t.co/abc123", undefined, allowed)).toBe("X / Twitter");
    expect(normalizeReferrerSource("https://github.com/org/repo", "newsletter", allowed)).toBe(
      "UTM: newsletter"
    );
  });

  it("clasifica dispositivo, navegador y sistema operativo y genera hash diario sin IP", async () => {
    const tech = parseVisitorTech(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      390
    );
    expect(tech).toEqual({ deviceType: "mobile", browser: "Safari", os: "iOS" });

    const h1 = await computeDailyVisitorHash("mi-web-principal", "203.0.113.9", "UA-1");
    const h2 = await computeDailyVisitorHash("mi-web-principal", "203.0.113.9", "UA-1");
    const hOtherSite = await computeDailyVisitorHash("otro-sitio", "203.0.113.9", "UA-1");

    expect(h1).toBe(h2);
    expect(h1).not.toBe(hOtherSite);
    expect(h1).not.toContain("203.0.113.9");
  });

  it("sirve /beacon.js con CORP cross-origin y bloquea orígenes externos no permitidos en /api/beacon", async () => {
    const env = makeEnv();

    const scriptRes = await worker.fetch(
      new Request("https://umbral.ejemplo.com/beacon.js"),
      env,
      mockExecutionCtx
    );
    expect(scriptRes.status).toBe(200);
    expect(scriptRes.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    expect(scriptRes.headers.get("content-type")).toContain("application/javascript");

    // Origen malicioso fuera de lista blanca -> 403 Forbidden
    const badOriginRes = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/beacon", {
        method: "POST",
        headers: {
          Origin: "https://sitio-atacante.evil",
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0",
        },
        body: JSON.stringify({
          siteId: "mi-web-principal",
          type: "pageview",
          host: "ejemplo.com",
          path: "/",
        }),
      }),
      env,
      mockExecutionCtx
    );
    expect(badOriginRes.status).toBe(403);

    // Origen legítimo en lista blanca -> 202 Accepted con CORS restringido a ese origen
    const okBeaconRes = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/beacon", {
        method: "POST",
        headers: {
          Origin: "https://ejemplo.com",
          "Content-Type": "application/json",
          "cf-connecting-ip": "203.0.113.55",
          "cf-ipcountry": "MX",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        },
        body: JSON.stringify({
          siteId: "mi-web-principal",
          type: "pageview",
          host: "ejemplo.com",
          path: "/precios?secret=ignore",
          referrer: "https://github.com/umbral",
          screenWidth: 1440,
          language: "es-MX",
        }),
      }),
      env,
      mockExecutionCtx
    );
    expect(okBeaconRes.status).toBe(202);
    expect(okBeaconRes.headers.get("access-control-allow-origin")).toBe("https://ejemplo.com");
  });

  it("valida eventos Core Web Vitals (LCP, INP, CLS, FCP, TTFB) y calcula el Real Experience Score (RES)", () => {
    const emptyVitals = validateBeaconPayload({
      siteId: "mi-web-principal",
      type: "vitals",
      path: "/",
      vitals: { lcp: -10, cls: 999 },
    });
    expect(emptyVitals.ok).toBe(false);

    const validVitals = validateBeaconPayload({
      siteId: "mi-web-principal",
      type: "vitals",
      path: "/checkout?secret=123",
      vitals: {
        lcp: 1620,
        fcp: 890,
        inp: 95,
        cls: 0.031,
        ttfb: 210,
        load: 1980,
        ect: "4g",
      },
    });
    expect(validVitals.ok).toBe(true);
    if (validVitals.ok) {
      expect(validVitals.data.path).toBe("/checkout");
      expect(validVitals.data.vitals?.lcpMs).toBe(1620);
      expect(validVitals.data.vitals?.clsScore).toBe(0.031);
    }

    expect(evaluateVitalRating("lcp", 1800)).toBe("good");
    expect(evaluateVitalRating("inp", 320)).toBe("needs-improvement");
    expect(evaluateVitalRating("cls", 0.35)).toBe("poor");

    const fastRes = computeRealExperienceScore({
      lcpP75: 1400,
      inpP75: 80,
      clsP75: 0.02,
      fcpP75: 850,
    });
    const slowRes = computeRealExperienceScore({
      lcpP75: 5200,
      inpP75: 680,
      clsP75: 0.38,
      fcpP75: 3800,
    });
    expect(fastRes).toBeGreaterThanOrEqual(90);
    expect(slowRes).toBeLessThan(50);
  });
});
