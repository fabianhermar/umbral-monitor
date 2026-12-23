/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  tests/integration/worker-api.test.ts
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
 * Suite de Integración 05 — Worker HTTP, Auth, Rate-Limiting, SDK y Demo Mode
 * ============================================================================
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { reportAppError, reportSecurityBlock } from "../../sdk/vercel-monitor";
import { runUptimeChecks } from "../../worker/collectors/uptime.collector";
import worker from "../../worker/index";
import type { Env } from "../../worker/types";

const mockExecutionCtx = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
  props: {},
} as unknown as ExecutionContext;

/** Simulador ligero de D1 en memoria para pruebas unitarias/integración rápidas */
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

function makeProdEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: createMockD1(),
    ENVIRONMENT: "production",
    DASHBOARD_ADMIN_EMAIL: "owner@ejemplo.com",
    DASHBOARD_API_KEY: "clave_maestra_produccion_super_larga_2026!",
    SITE_SECRETS_JSON: JSON.stringify({
      "mi-web-principal": "secreto_exclusivo_de_32_caracteres_ok",
    }),
    ...overrides,
  };
}

describe("Worker API — Cabeceras Defensivas, Autenticación y Fuerza Bruta", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aplica todas las cabeceras de seguridad HTTP (CSP, HSTS, XFO, XCTO, COOP) en /api/health", async () => {
    const res = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/health"),
      makeProdEnv(),
      mockExecutionCtx
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(res.headers.get("cache-control")).toContain("no-store");
  });

  it("impide suplantación de cabeceras Cf-Access-* en producción sin JWT RS256 válido", async () => {
    const spoofReq = new Request("https://umbral.ejemplo.com/api/dashboard/overview", {
      headers: {
        "Cf-Access-Authenticated-User-Email": "owner@ejemplo.com",
        "Cf-Access-Jwt-Assertion": "eyJhbGciOiJub25lIn0.eyJlbWFpbCI6Im93bmVyQGVqZW1wbG8uY29tIn0.",
      },
    });

    const res = await worker.fetch(spoofReq, makeProdEnv(), mockExecutionCtx);
    expect(res.status).toBe(401);
  });

  it("permite acceso con X-Dashboard-Key válida y bloquea fuerza bruta con HTTP 429", async () => {
    const env = makeProdEnv();

    // Clave correcta -> 200 OK
    const okRes = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/overview", {
        headers: { "X-Dashboard-Key": env.DASHBOARD_API_KEY! },
      }),
      env,
      mockExecutionCtx
    );
    expect(okRes.status).toBe(200);

    // 16 intentos fallidos desde la misma IP -> debe activar 429 Too Many Requests
    let lastStatus = 0;
    const attackerIp = "198.51.100.250";
    for (let i = 0; i < 16; i++) {
      const badRes = await worker.fetch(
        new Request("https://umbral.ejemplo.com/api/dashboard/overview", {
          headers: {
            "cf-connecting-ip": attackerIp,
            "X-Dashboard-Key": `intento-falso-${i}`,
          },
        }),
        env,
        mockExecutionCtx
      );
      lastStatus = badRes.status;
    }
    expect(lastStatus).toBe(429);
  });

  it("emite cookie HttpOnly firmada (máx. 7 días) en /auth/login, autentica rutas privadas y revoca en /auth/logout", async () => {
    const env = makeProdEnv();

    // 1. Login con clave incorrecta -> 401
    const badLogin = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "cf-connecting-ip": "198.51.100.88" },
        body: JSON.stringify({ apiKey: "clave_incorrecta", remember: true }),
      }),
      env,
      mockExecutionCtx
    );
    expect(badLogin.status).toBe(401);

    // 2. Login con clave correcta -> 200 + Set-Cookie HttpOnly; Secure; SameSite=Strict; Max-Age=604800
    const okLogin = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "cf-connecting-ip": "198.51.100.88" },
        body: JSON.stringify({ apiKey: env.DASHBOARD_API_KEY, remember: true }),
      }),
      env,
      mockExecutionCtx
    );
    expect(okLogin.status).toBe(200);
    const setCookie = okLogin.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("umbral_session=");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie).toContain("SameSite=Strict");
    expect(setCookie).toContain("Max-Age=604800");

    // 3. Acceder a /api/dashboard/overview usando únicamente la cookie (sin X-Dashboard-Key)
    const cookiePair = setCookie.split(";")[0];
    const authedOverview = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/overview", {
        headers: { Cookie: cookiePair },
      }),
      env,
      mockExecutionCtx
    );
    expect(authedOverview.status).toBe(200);
    const ov = (await authedOverview.json()) as { auth: { mode: string } };
    expect(ov.auth.mode).toBe("session");

    // 4. Cookie alterada -> 401
    const tampered = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/overview", {
        headers: { Cookie: `${cookiePair}tampered` },
      }),
      env,
      mockExecutionCtx
    );
    expect(tampered.status).toBe(401);

    // 5. Logout limpia la cookie (Max-Age=0)
    const logoutRes = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/auth/logout", {
        method: "POST",
        headers: { Cookie: cookiePair },
      }),
      env,
      mockExecutionCtx
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
  });
});

describe("Integración de punta a punta: SDK Vercel -> Worker /api/ingest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.MONITOR_INGEST_URL;
    delete process.env.MONITOR_SITE_ID;
    delete process.env.MONITOR_SITE_SECRET;
  });

  it("acepta eventos firmados por sdk/vercel-monitor.ts incluso con req.url relativa", async () => {
    const env = makeProdEnv();
    process.env.MONITOR_INGEST_URL = "https://umbral.ejemplo.com/api/ingest";
    process.env.MONITOR_SITE_ID = "mi-web-principal";
    process.env.MONITOR_SITE_SECRET = "secreto_exclusivo_de_32_caracteres_ok";

    // Redirigir el fetch saliente del SDK directamente al Worker en memoria
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const req = new Request(input as string, init);
      return worker.fetch(req, env, mockExecutionCtx);
    });

    const fakeVercelReq = new Request("https://ejemplo.com/api/checkout", {
      method: "POST",
      headers: {
        "cf-connecting-ip": "203.0.113.10",
        "cf-ipcountry": "MX",
      },
    });

    const okError = await reportAppError(new Error("Fallo de conexión DB"), fakeVercelReq);
    expect(okError).toBe(true);

    const okBlock = await reportSecurityBlock(fakeVercelReq, "Exceso de intentos", "high");
    expect(okBlock).toBe(true);
  });
});

describe("Aislamiento total del Modo Demo (DEMO_MODE=true)", () => {
  it("desactiva /api/ingest con 403 y aplica rate-limit en /demo/probe", async () => {
    const demoEnv = makeProdEnv({ DEMO_MODE: "true" });

    const ingestRes = await worker.fetch(
      new Request("https://demo.ejemplo.com/api/ingest", { method: "POST" }),
      demoEnv,
      mockExecutionCtx
    );
    expect(ingestRes.status).toBe(403);

    // 6 sondas seguidas desde la misma IP -> la 6ta debe recibir HTTP 429
    const probeIp = "203.0.113.200";
    let sixthStatus = 0;
    for (let i = 0; i < 6; i++) {
      const res = await worker.fetch(
        new Request("https://demo.ejemplo.com/api/dashboard/demo/probe", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "cf-connecting-ip": probeIp,
          },
          body: JSON.stringify({ url: "http://127.0.0.1" }),
        }),
        demoEnv,
        mockExecutionCtx
      );
      sixthStatus = res.status;
    }
    expect(sixthStatus).toBe(429);
  });
});

describe("Monitor HTTP Multi-Hosting — Retos Cloudflare WAF/Bot Fight Mode (403)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("no marca como caído un sitio operativo cuando Cloudflare responde 403 con reto anti-bot (cf-mitigated: challenge)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<html><title>Just a moment...</title></html>", {
        status: 403,
        headers: {
          server: "cloudflare",
          "cf-ray": "a6e43accfe1f4bb4-LAX",
          "cf-mitigated": "challenge",
        },
      })
    );

    const env = makeProdEnv({
      SITES_CONFIG_JSON: JSON.stringify([
        {
          id: "boxode",
          name: "Boxode",
          domain: "boxode.org",
          allowedHosts: ["boxode.org"],
          checkUrl: "https://boxode.org",
        },
      ]),
    });

    const results = await runUptimeChecks(env);
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(true);
    expect(results[0].status).toBe("up");
  });

  it("tampoco marca ca\u00eddo un 403 emitido por el borde de Cloudflare aunque no traiga cf-mitigated ni cuerpo de reto", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("Forbidden", {
        status: 403,
        headers: { server: "cloudflare", "cf-ray": "a6e43accfe1f4bb4-LAX" },
      })
    );
    const env = makeProdEnv({
      SITES_CONFIG_JSON: JSON.stringify([
        {
          id: "fabian",
          name: "Portfolio",
          domain: "fabianh.me",
          allowedHosts: ["fabianh.me"],
          checkUrl: "https://fabianh.me",
        },
      ]),
    });
    const results = await runUptimeChecks(env);
    expect(results[0].ok).toBe(true);
  });
});
