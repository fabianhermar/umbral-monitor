/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  tests/integration/public-status.test.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { describe, expect, it } from "vitest";
import worker from "../../worker/index";
import type { Env } from "../../worker/types";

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

function makeProdEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: createMockD1(),
    ENVIRONMENT: "production",
    DASHBOARD_ADMIN_EMAIL: "owner@ejemplo.com",
    DASHBOARD_API_KEY: "clave_maestra_produccion_super_larga_2026!",
    STATUS_PAGE_TITLE: "Mi Plataforma Status",
    ...overrides,
  };
}

describe("Página Pública de Estado (`status.dominio.com` / `/api/status/*`)", () => {
  it("expone /api/status/summary y /status.json públicamente sin autenticación y sin filtrar secretos", async () => {
    const res = await worker.fetch(
      new Request("https://status.ejemplo.com/status.json"),
      makeProdEnv(),
      mockExecutionCtx
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toContain("public");

    const text = await res.text();
    const data = JSON.parse(text) as {
      page: { title: string; statusDomain: string };
      overallStatus: string;
      groups: Array<{ name: string; components: Array<{ dailyHistory: unknown[] }> }>;
    };

    expect(data.page.title).toBe("Mi Plataforma Status");
    expect(data.page.statusDomain).toBe("status.ejemplo.com");
    expect(data.overallStatus).toBe("operational");
    expect(data.groups.length).toBeGreaterThan(0);
    expect(data.groups[0].components[0].dailyHistory).toHaveLength(90);

    // Verificar que ningún dato privado/interno se filtre en la respuesta pública
    expect(text).not.toContain("cloudflareZoneId");
    expect(text).not.toContain("vercelProjectId");
    expect(text).not.toContain("DASHBOARD_API_KEY");
    expect(text).not.toContain("owner@ejemplo.com");
  });

  it("sirve insignia SVG pública (/badge.svg) y feed RSS 2.0 (/rss.xml)", async () => {
    const env = makeProdEnv({ DEMO_MODE: "true" });

    const badgeRes = await worker.fetch(
      new Request("https://status.ejemplo.com/badge.svg"),
      env,
      mockExecutionCtx
    );
    expect(badgeRes.status).toBe(200);
    expect(badgeRes.headers.get("content-type")).toContain("image/svg+xml");
    expect(badgeRes.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
    const svg = await badgeRes.text();
    expect(svg).toContain("<svg");
    expect(svg).toContain("status");

    const enBadgeRes = await worker.fetch(
      new Request("https://status.ejemplo.com/badge.svg?lang=en&theme=light"),
      makeProdEnv(),
      mockExecutionCtx
    );
    expect(enBadgeRes.status).toBe(200);
    const enSvg = await enBadgeRes.text();
    expect(enSvg).toContain("All operational");
    expect(enSvg).toContain("#ffffff");

    const rssRes = await worker.fetch(
      new Request("https://status.ejemplo.com/rss.xml"),
      env,
      mockExecutionCtx
    );
    expect(rssRes.status).toBe(200);
    expect(rssRes.headers.get("content-type")).toContain("application/rss+xml");
    const xml = await rssRes.text();
    expect(xml).toContain("<rss version=\"2.0\">");
    expect(xml).toContain("<channel>");
  });

  it("devuelve servicios agrupados completos (Web, API, Herramientas, Infraestructura) en DEMO_MODE", async () => {
    const res = await worker.fetch(
      new Request("https://status.nova-cloud.demo/api/status/summary"),
      makeProdEnv({ DEMO_MODE: "true" }),
      mockExecutionCtx
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      page: { isDemo: boolean };
      groups: Array<{ name: string; components: unknown[] }>;
      activeIncidents: unknown[];
      pastIncidents: unknown[];
      maintenances: unknown[];
      latencySeries: unknown[];
    };

    expect(data.page.isDemo).toBe(true);
    expect(data.groups.length).toBeGreaterThanOrEqual(4);
    expect(data.activeIncidents.length).toBeGreaterThan(0);
    expect(data.pastIncidents.length).toBeGreaterThan(0);
    expect(data.maintenances.length).toBeGreaterThan(0);
    expect(data.latencySeries.length).toBeGreaterThan(0);
  });

  it("protege las rutas administrativas de publicación (/api/dashboard/status/*) con autenticación estricta", async () => {
    const env = makeProdEnv();

    // Sin clave -> 401
    const unauth = await worker.fetch(
      new Request("https://status.ejemplo.com/api/dashboard/status/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Prueba no autorizada",
          message: "No debería pasar",
        }),
      }),
      env,
      mockExecutionCtx
    );
    expect(unauth.status).toBe(401);

    // Con X-Dashboard-Key válida -> 201 Created
    const authed = await worker.fetch(
      new Request("https://umbral.ejemplo.com/api/dashboard/status/incidents", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Dashboard-Key": env.DASHBOARD_API_KEY!,
        },
        body: JSON.stringify({
          title: "Latencia elevada en API",
          message: "Estamos investigando un incremento de latencia en los endpoints v2.",
          impact: "minor",
          status: "investigating",
          affectedComponents: ["mi-app"],
        }),
      }),
      env,
      mockExecutionCtx
    );
    expect(authed.status).toBe(201);
  });

  it("cachea /api/status/summary para evitar lecturas repetidas en D1 y responde 503 en cuota excedida", async () => {
    let prepareCalls = 0;
    const countingStmt = {
      bind() {
        return countingStmt;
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
    const countingDb = {
      prepare: () => {
        prepareCalls += 1;
        return countingStmt;
      },
      batch: async () => [],
      exec: async () => ({ count: 0, duration: 0 }),
      withSession: () => ({}) as D1DatabaseSession,
      dump: async () => new ArrayBuffer(0),
    } as unknown as D1Database;

    const env = makeProdEnv({ DB: countingDb });
    const req1 = new Request("https://cache-test.ejemplo.com/api/status/summary");
    const res1 = await worker.fetch(req1, env, mockExecutionCtx);
    expect(res1.status).toBe(200);
    expect(res1.headers.get("x-status-cache")).toBe("MISS");
    const callsAfterFirst = prepareCalls;
    expect(callsAfterFirst).toBeGreaterThan(0);

    // Segunda petición inmediata debe servirse desde caché sin tocar D1
    const res2 = await worker.fetch(
      new Request("https://cache-test.ejemplo.com/api/status/summary"),
      env,
      mockExecutionCtx
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get("x-status-cache")).toBe("HIT-MEM");
    expect(prepareCalls).toBe(callsAfterFirst);

    // Si D1 excede cuota diaria (sin caché previo), responde 503 amigable en vez de 500
    const quotaDb = {
      prepare: () => ({
        bind() {
          return this;
        },
        async all() {
          throw new Error(
            "Your account has exceeded D1's free tier daily row read limit. [code: 7500]"
          );
        },
      }),
    } as unknown as D1Database;
    const quotaRes = await worker.fetch(
      new Request("https://quota-test.ejemplo.com/api/status/summary"),
      makeProdEnv({ DB: quotaDb }),
      mockExecutionCtx
    );
    expect(quotaRes.status).toBe(503);
    expect(quotaRes.headers.get("retry-after")).toBe("300");
  });
});
