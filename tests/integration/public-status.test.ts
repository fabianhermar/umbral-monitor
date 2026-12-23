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

  it("colorea las barras diarias (amarillo/rojo/azul) cuando hubo incidencias o mantenimiento ese día", async () => {
    const todayIso = new Date().toISOString();
    const todayDay = todayIso.slice(0, 10);
    const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString();
    const yesterdayDay = yesterdayIso.slice(0, 10);

    const incDb = {
      prepare(sql: string) {
        return {
          bind() {
            return this;
          },
          async all() {
            if (sql.includes("FROM uptime_daily_rollups")) {
              return {
                results: [
                  {
                    site_id: "mi-web-principal",
                    day: todayDay,
                    total_checks: 100,
                    ok_checks: 100,
                    avg_latency_ms: 120,
                  },
                  {
                    site_id: "mi-web-principal",
                    day: yesterdayDay,
                    total_checks: 100,
                    ok_checks: 100,
                    avg_latency_ms: 115,
                  },
                ],
                success: true,
                meta: {},
              };
            }
            if (sql.includes("FROM public_incidents")) {
              return {
                results: [
                  {
                    id: "pinc_test_crit",
                    title: "Interrupción crítica en Edge",
                    impact: "critical",
                    status: "resolved",
                    affected_components_json: JSON.stringify(["mi-web-principal"]),
                    started_at: todayIso,
                    updated_at: todayIso,
                    resolved_at: todayIso,
                  },
                  {
                    id: "pinc_test_minor",
                    title: "Latencia degradada temporal",
                    impact: "minor",
                    status: "resolved",
                    affected_components_json: JSON.stringify(["mi-web-principal"]),
                    started_at: yesterdayIso,
                    updated_at: yesterdayIso,
                    resolved_at: yesterdayIso,
                  },
                ],
                success: true,
                meta: {},
              };
            }
            return { results: [], success: true, meta: {} };
          },
          async first() {
            return null;
          },
          async run() {
            return { success: true, meta: { changes: 1 } };
          },
        };
      },
    } as unknown as D1Database;

    const res = await worker.fetch(
      new Request("https://bar-color-test.ejemplo.com/api/status/summary"),
      makeProdEnv({ DB: incDb }),
      mockExecutionCtx
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      groups: Array<{
        components: Array<{
          id: string;
          dailyHistory: Array<{
            date: string;
            status: string;
            incidentsCount?: number;
            incidentSummary?: string | null;
          }>;
        }>;
      }>;
    };

    const webComp = data.groups
      .flatMap((g) => g.components)
      .find((c) => c.id === "mi-web-principal");
    expect(webComp).toBeDefined();

    const todayBar = webComp!.dailyHistory.find((b) => b.date === todayDay);
    const yesterdayBar = webComp!.dailyHistory.find((b) => b.date === yesterdayDay);

    expect(todayBar?.status).toBe("outage");
    expect(todayBar?.incidentsCount).toBe(1);
    expect(todayBar?.incidentSummary).toContain("Interrupción crítica");

    expect(yesterdayBar?.status).toBe("degraded");
    expect(yesterdayBar?.incidentsCount).toBe(1);
    expect(yesterdayBar?.incidentSummary).toContain("Latencia degradada");
  });

  it("muestra las notas de investigación en el panel público durante y después de resolver, sin filtrar el correo del autor", async () => {
    const startedAt = new Date(Date.now() - 15 * 60_000).toISOString();
    const note1At = new Date(Date.now() - 10 * 60_000).toISOString();
    const recoveredAt = new Date(Date.now() - 5 * 60_000).toISOString();
    const note2At = new Date(Date.now() - 2 * 60_000).toISOString();
    const resolvedAt = new Date(Date.now() - 60_000).toISOString();

    let incidentStatus: "open" | "investigating" | "resolved" = "investigating";
    let incidentResolvedAt: string | null = null;

    const notesDb = {
      prepare(sql: string) {
        return {
          bind() {
            return this;
          },
          async all() {
            if (sql.includes("FROM incidents") && sql.includes("downtime")) {
              return {
                results: [
                  {
                    id: "inc_auto_notes_1",
                    site_id: "mi-web-principal",
                    severity: "critical",
                    status: incidentStatus,
                    title: "Sitio caído: Web Principal (503)",
                    started_at: startedAt,
                    last_seen_at: recoveredAt,
                    resolved_at: incidentResolvedAt,
                    metadata_json: JSON.stringify({
                      autoRecoveredAt: recoveredAt,
                      recoveryMessage: "Respondió HTTP 200 en 110 ms.",
                      pendingResolutionNote: incidentStatus !== "resolved",
                    }),
                  },
                ],
                success: true,
                meta: {},
              };
            }
            if (sql.includes("FROM incident_notes")) {
              return {
                results: [
                  {
                    id: "note_1",
                    incident_id: "inc_auto_notes_1",
                    author: "owner@ejemplo.com",
                    content: "Detectamos un fallo en el registro DNS del nuevo hosting.",
                    created_at: note1At,
                  },
                  {
                    id: "note_2",
                    incident_id: "inc_auto_notes_1",
                    author: "owner@ejemplo.com",
                    content: "Se resolvió corrigiendo el CNAME y limpiando caché del borde.",
                    created_at: note2At,
                  },
                ],
                success: true,
                meta: {},
              };
            }
            return { results: [], success: true, meta: {} };
          },
          async first() {
            if (sql.includes("FROM incidents WHERE id")) {
              return {
                id: "inc_auto_notes_1",
                site_id: "mi-web-principal",
                category: "downtime",
                status: incidentStatus,
              };
            }
            if (sql.includes("FROM site_runtime_state")) {
              return {
                site_id: "mi-web-principal",
                consecutive_failures: 2,
                last_status: "down",
                last_checked_at: recoveredAt,
              };
            }
            return null;
          },
          async run() {
            if (sql.includes("UPDATE incidents SET status = ?")) {
              incidentStatus = "resolved";
              incidentResolvedAt = resolvedAt;
            }
            return { success: true, meta: { changes: 1 } };
          },
        };
      },
    } as unknown as D1Database;

    const env = makeProdEnv({ DB: notesDb });

    // 1. Mientras está recuperada pero pendiente de cierre manual -> aparece en activeIncidents como monitoring con las notas
    const activeRes = await worker.fetch(
      new Request("https://notes-flow.ejemplo.com/api/status/summary"),
      env,
      mockExecutionCtx
    );
    expect(activeRes.status).toBe(200);
    const activeText = await activeRes.text();
    expect(activeText).not.toContain("owner@ejemplo.com");
    const activeData = JSON.parse(activeText) as {
      overallStatus: string;
      activeIncidents: Array<{
        id: string;
        status: string;
        updates: Array<{ status: string; message: string }>;
      }>;
      pastIncidents: Array<{
        id: string;
        status: string;
        updates: Array<{ status: string; message: string }>;
      }>;
    };
    expect(activeData.overallStatus).toBe("operational");
    expect(activeData.activeIncidents).toHaveLength(1);
    expect(activeData.activeIncidents[0].status).toBe("monitoring");
    expect(
      activeData.activeIncidents[0].updates.some((u) =>
        u.message.includes("fallo en el registro DNS")
      )
    ).toBe(true);

    // 2. El administrador pulsa "Marcar como resuelta" (PATCH /api/dashboard/incidents/:id)
    const resolveRes = await worker.fetch(
      new Request("https://notes-flow.ejemplo.com/api/dashboard/incidents/inc_auto_notes_1", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Dashboard-Key": env.DASHBOARD_API_KEY!,
        },
        body: JSON.stringify({ status: "resolved" }),
      }),
      env,
      mockExecutionCtx
    );
    expect(resolveRes.status).toBe(200);

    // 3. Tras resolver, la caché se invalidó, la incidencia pasa a pastIncidents y conserva TODAS las notas (incluida la de resolución)
    const resolvedRes = await worker.fetch(
      new Request("https://notes-flow.ejemplo.com/api/status/summary"),
      env,
      mockExecutionCtx
    );
    expect(resolvedRes.status).toBe(200);
    const resolvedText = await resolvedRes.text();
    expect(resolvedText).not.toContain("owner@ejemplo.com");
    const resolvedData = JSON.parse(resolvedText) as typeof activeData;
    expect(resolvedData.activeIncidents).toHaveLength(0);
    expect(resolvedData.pastIncidents).toHaveLength(1);
    expect(resolvedData.pastIncidents[0].status).toBe("resolved");
    expect(
      resolvedData.pastIncidents[0].updates.some(
        (u) =>
          u.status === "resolved" &&
          u.message.includes("Se resolvió corrigiendo el CNAME")
      )
    ).toBe(true);
    expect(
      resolvedData.pastIncidents[0].updates.some((u) =>
        u.message.includes("fallo en el registro DNS")
      )
    ).toBe(true);
  });
});
