/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/routes/dashboard.routes.ts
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
 * Rutas Privadas del Dashboard (`/api/dashboard/*`)
 * ============================================================================
 * Incluye:
 *  - Resumen general (`GET /overview`) con KPIs, MTTR y presupuesto SLA.
 *  - Gestión de incidencias, actualización en bloque (`POST /incidents/bulk-status`)
 *    y bitácora de notas post-mortem (`GET/POST /incidents/:id/notes`).
 *  - Modo Mantenimiento / Silenciado por sitio (`POST /sites/:siteId/mute`).
 *  - Diagnóstico profundo en vivo DNS/SSL/HTTP (`POST /sites/:siteId/inspect`).
 *  - Prueba inmediata de alertas Telegram/Discord (`POST /alerts/test`).
 */

import { Hono } from "hono";
import { syncCloudflareSecurity } from "../collectors/cloudflare.collector";
import { runUptimeChecks } from "../collectors/uptime.collector";
import { syncVercelDeployments } from "../collectors/vercel.collector";
import { SECURITY_LIMITS, VALID_STATUSES } from "../constants/security";
import { requireDashboardAuth } from "../middlewares/auth";
import { checkManualScanCooldown, checkRateLimit } from "../middlewares/rate-limit";
import { getAudienceAnalytics } from "../repositories/analytics.repo";
import {
  bulkUpdateIncidentStatus,
  getIncidentById,
  getIncidentsByIds,
  listIncidentsFiltered,
  updateIncidentStatusById,
} from "../repositories/incidents.repo";
import { insertIncidentNote, listIncidentNotes } from "../repositories/notes.repo";
import { getSecurityBreakdown24h } from "../repositories/security-events.repo";
import {
  appendPublicIncidentUpdate,
  createPublicIncident,
  createScheduledMaintenance,
  updateScheduledMaintenanceStatus,
} from "../repositories/status.repo";
import { listUptimeSeries, setSiteMutedUntil } from "../repositories/uptime.repo";
import { getSpeedInsights } from "../repositories/vitals.repo";
import { getAllowedSite } from "../security/allowlist";
import { timingSafeEqualStrings } from "../security/crypto";
import {
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  createSessionToken,
  EPHEMERAL_SESSION_TTL_SEC,
  MAX_SESSION_TTL_SEC,
} from "../security/session";
import { sendTestAlertNotification } from "../services/alerts.service";
import { buildDashboardOverview } from "../services/dashboard.service";
import { runSiteDeepDiagnostics } from "../services/diagnostics.service";
import { reconcileSiteRuntimeAfterIncidentResolution } from "../services/incidents.service";
import { invalidatePublicStatusCache } from "./status.routes";
import type {
  AuthContext,
  Env,
  IncidentStatus,
  MaintenanceStatus,
  PublicIncidentImpact,
  PublicIncidentStatus,
} from "../types";
import { cleanText, sanitizeMetadata } from "../validators/ingest.validator";

export const dashboardRoutes = new Hono<{
  Bindings: Env;
  Variables: { auth: AuthContext };
}>();

// Rutas públicas de autenticación por cookie de sesión firmada (HttpOnly, máx. 7 días)
dashboardRoutes.post("/auth/login", async (c) => {
  const configuredApiKey = c.env.DASHBOARD_API_KEY?.trim();
  if (!configuredApiKey) {
    if (c.env.ENVIRONMENT === "development") {
      return c.json({ ok: true, user: "local-dev", expiresAt: null });
    }
    return c.json({ error: "Autenticación por clave no configurada en este entorno." }, 503);
  }

  const clientIp = c.req.header("cf-connecting-ip") ?? "local";
  const body = (await c.req.json().catch(() => null)) as {
    apiKey?: unknown;
    remember?: unknown;
  } | null;

  const provided = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const remember = body?.remember !== false;

  const isValid = provided.length > 0 && (await timingSafeEqualStrings(provided, configuredApiKey));
  if (!isValid) {
    const rl = checkRateLimit(
      `auth-fail:${clientIp}`,
      SECURITY_LIMITS.AUTH_MAX_FAILURES_PER_MIN,
      60_000
    );
    if (!rl.allowed) {
      c.header("Retry-After", String(rl.retryAfterSec));
      return c.json(
        { error: "Demasiados intentos fallidos. Espera un minuto antes de reintentar." },
        429
      );
    }
    return c.json({ error: "Clave de acceso incorrecta." }, 401);
  }

  const user = c.env.DASHBOARD_ADMIN_EMAIL?.trim() || "admin";
  const ttlSec = remember ? MAX_SESSION_TTL_SEC : EPHEMERAL_SESSION_TTL_SEC;
  const { token, expiresAt } = await createSessionToken(configuredApiKey, user, ttlSec);
  const isSecure = new URL(c.req.url).protocol === "https:";

  c.header(
    "Set-Cookie",
    buildSessionSetCookieHeader(token, {
      persistentMaxAgeSec: remember ? MAX_SESSION_TTL_SEC : undefined,
      isSecure,
    })
  );

  return c.json({
    ok: true,
    user,
    remember,
    expiresAt,
  });
});

dashboardRoutes.post("/auth/logout", (c) => {
  const isSecure = new URL(c.req.url).protocol === "https:";
  c.header("Set-Cookie", buildClearSessionCookieHeader(isSecure));
  return c.json({ ok: true });
});

dashboardRoutes.use("*", requireDashboardAuth);

dashboardRoutes.get("/overview", async (c) => {
  const overview = await buildDashboardOverview(c.env, c.get("auth"));
  return c.json(overview);
});

dashboardRoutes.get("/incidents", async (c) => {
  const siteIdParam = c.req.query("siteId")?.trim();
  const category = c.req.query("category")?.trim();
  const severity = c.req.query("severity")?.trim();
  const status = c.req.query("status")?.trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") ?? "100") || 100));

  let validSiteId: string | undefined;
  if (siteIdParam && siteIdParam !== "all") {
    if (!getAllowedSite(c.env, siteIdParam)) {
      return c.json({ error: "Sitio no permitido en lista blanca." }, 400);
    }
    validSiteId = siteIdParam;
  }

  const rows = await listIncidentsFiltered(c.env.DB, {
    siteId: validSiteId,
    category,
    severity,
    status,
    limit,
  });

  const incidents = rows.map((row) => {
    let metadata: Record<string, unknown> = {};
    try {
      metadata = sanitizeMetadata(JSON.parse(row.metadata_json || "{}"));
    } catch {
      metadata = {};
    }
    return { ...row, metadata };
  });

  return c.json({ incidents });
});

dashboardRoutes.patch("/incidents/:id", async (c) => {
  const id = c.req.param("id").trim();
  if (!/^inc_[a-zA-Z0-9_-]{4,40}$/.test(id)) {
    return c.json({ error: "Identificador de incidencia inválido." }, 400);
  }

  const body = (await c.req.json().catch(() => null)) as { status?: IncidentStatus } | null;
  if (!body?.status || !VALID_STATUSES.has(body.status)) {
    return c.json({ error: "Estado inválido. Usa open, investigating o resolved." }, 400);
  }

  const existing = await getIncidentById(c.env.DB, id);
  const now = new Date().toISOString();
  const resolvedAt = body.status === "resolved" ? now : null;
  const updated = await updateIncidentStatusById(c.env.DB, id, body.status, resolvedAt);

  if (!updated) {
    return c.json({ error: "Incidencia no encontrada." }, 404);
  }

  if (body.status === "resolved" && existing) {
    await reconcileSiteRuntimeAfterIncidentResolution(c.env.DB, [existing.site_id]);
  }
  invalidatePublicStatusCache();

  return c.json({ ok: true, id, status: body.status, resolved_at: resolvedAt });
});

dashboardRoutes.post("/incidents/bulk-status", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    ids?: unknown;
    status?: IncidentStatus;
  } | null;

  if (!body?.status || !VALID_STATUSES.has(body.status) || !Array.isArray(body.ids)) {
    return c.json({ error: "Proporciona un arreglo `ids` y un `status` válido." }, 400);
  }

  const validIds = body.ids
    .filter((id): id is string => typeof id === "string" && /^inc_[a-zA-Z0-9_-]{4,40}$/.test(id))
    .slice(0, 100);

  if (validIds.length === 0) {
    return c.json({ error: "No se recibieron IDs de incidencia válidos." }, 400);
  }

  const affectedRows = body.status === "resolved" ? await getIncidentsByIds(c.env.DB, validIds) : [];
  const resolvedAt = body.status === "resolved" ? new Date().toISOString() : null;
  const updatedCount = await bulkUpdateIncidentStatus(c.env.DB, validIds, body.status, resolvedAt);
  if (body.status === "resolved" && affectedRows.length > 0) {
    await reconcileSiteRuntimeAfterIncidentResolution(
      c.env.DB,
      affectedRows.map((r) => r.site_id)
    );
  }
  invalidatePublicStatusCache();
  return c.json({ ok: true, updatedCount });
});

dashboardRoutes.get("/incidents/:id/notes", async (c) => {
  const id = c.req.param("id").trim();
  if (!/^inc_[a-zA-Z0-9_-]{4,40}$/.test(id)) {
    return c.json({ error: "Identificador de incidencia inválido." }, 400);
  }

  const notes = await listIncidentNotes(c.env.DB, id);
  return c.json({ notes });
});

dashboardRoutes.post("/incidents/:id/notes", async (c) => {
  const id = c.req.param("id").trim();
  if (!/^inc_[a-zA-Z0-9_-]{4,40}$/.test(id)) {
    return c.json({ error: "Identificador de incidencia inválido." }, 400);
  }

  const body = (await c.req.json().catch(() => null)) as { content?: unknown } | null;
  const content = cleanText(body?.content, 800, true);
  if (!content) {
    return c.json({ error: "El contenido de la nota no puede estar vacío." }, 400);
  }

  const auth = c.get("auth");
  const note = await insertIncidentNote(c.env.DB, {
    id: `note_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    incidentId: id,
    author: auth.user,
    content,
    createdAt: new Date().toISOString(),
  });

  // Reflejar inmediatamente la nota en el panel público de estado (`/status`)
  invalidatePublicStatusCache();

  return c.json({ ok: true, note }, 201);
});

dashboardRoutes.post("/sites/:siteId/mute", async (c) => {
  const siteId = c.req.param("siteId").trim();
  const site = getAllowedSite(c.env, siteId);
  if (!site) {
    return c.json({ error: "Sitio no permitido en lista blanca." }, 404);
  }

  const body = (await c.req.json().catch(() => null)) as { minutes?: number } | null;
  const minutes = Number(body?.minutes ?? 0);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 1440) {
    return c.json({ error: "Duración inválida (0 a 1440 minutos)." }, 400);
  }

  const mutedUntil =
    minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
  await setSiteMutedUntil(c.env.DB, site.id, mutedUntil);

  return c.json({ ok: true, siteId: site.id, mutedUntil });
});

dashboardRoutes.post("/sites/:siteId/inspect", async (c) => {
  const siteId = c.req.param("siteId").trim();
  const site = getAllowedSite(c.env, siteId);
  if (!site) {
    return c.json({ error: "Sitio no permitido en lista blanca." }, 404);
  }

  const rl = checkRateLimit(`inspect:${site.id}`, 10, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Demasiados diagnósticos seguidos. Espera unos segundos." }, 429);
  }

  const diagnostics = await runSiteDeepDiagnostics(site);
  return c.json({ diagnostics });
});

dashboardRoutes.post("/alerts/test", async (c) => {
  const rl = checkRateLimit("alerts-test", 4, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Espera un minuto antes de enviar otra alerta de prueba." }, 429);
  }

  const delivery = await sendTestAlertNotification(c.env);
  return c.json({ ok: true, delivery });
});

dashboardRoutes.get("/security", async (c) => {
  const siteIdParam = c.req.query("siteId")?.trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") ?? "60") || 60));
  const since24h = new Date(Date.now() - 24 * 3600_000).toISOString();

  let validSiteId: string | undefined;
  if (siteIdParam && siteIdParam !== "all") {
    if (!getAllowedSite(c.env, siteIdParam)) {
      return c.json({ error: "Sitio no permitido en lista blanca." }, 400);
    }
    validSiteId = siteIdParam;
  }

  const breakdown = await getSecurityBreakdown24h(c.env.DB, since24h, validSiteId, limit);
  return c.json(breakdown);
});

dashboardRoutes.get("/uptime", async (c) => {
  const siteIdParam = c.req.query("siteId")?.trim();
  const hours = Math.min(168, Math.max(1, Number(c.req.query("hours") ?? "24") || 24));
  const since = new Date(Date.now() - hours * 3600_000).toISOString();

  let validSiteId: string | undefined;
  if (siteIdParam && siteIdParam !== "all") {
    if (!getAllowedSite(c.env, siteIdParam)) {
      return c.json({ error: "Sitio no permitido en lista blanca." }, 400);
    }
    validSiteId = siteIdParam;
  }

  const checks = await listUptimeSeries(c.env.DB, since, validSiteId, 600);
  return c.json({ checks });
});

dashboardRoutes.get("/analytics", async (c) => {
  const siteIdParam = c.req.query("siteId")?.trim();
  const hours = Math.min(720, Math.max(1, Number(c.req.query("hours") ?? "24") || 24));

  let validSiteId: string | undefined;
  if (siteIdParam && siteIdParam !== "all") {
    if (!getAllowedSite(c.env, siteIdParam)) {
      return c.json({ error: "Sitio no permitido en lista blanca." }, 400);
    }
    validSiteId = siteIdParam;
  }

  const analytics = await getAudienceAnalytics(c.env.DB, {
    siteId: validSiteId,
    hours,
  });
  return c.json(analytics);
});

dashboardRoutes.get("/vitals", async (c) => {
  const siteIdParam = c.req.query("siteId")?.trim();
  const hours = Math.min(720, Math.max(1, Number(c.req.query("hours") ?? "24") || 24));
  const rawDevice = c.req.query("device")?.trim();
  const device: "all" | "desktop" | "mobile" =
    rawDevice === "desktop" || rawDevice === "mobile" ? rawDevice : "all";

  let validSiteId: string | undefined;
  if (siteIdParam && siteIdParam !== "all") {
    if (!getAllowedSite(c.env, siteIdParam)) {
      return c.json({ error: "Sitio no permitido en lista blanca." }, 400);
    }
    validSiteId = siteIdParam;
  }

  const insights = await getSpeedInsights(c.env.DB, {
    siteId: validSiteId,
    hours,
    device,
  });
  return c.json(insights);
});

dashboardRoutes.post("/checks/run", async (c) => {
  const cooldown = checkManualScanCooldown(SECURITY_LIMITS.MANUAL_CHECK_COOLDOWN_MS);
  if (!cooldown.allowed) {
    c.header("Retry-After", String(cooldown.retryAfterSec));
    return c.json(
      { error: `Espera ${cooldown.retryAfterSec}s antes de lanzar otro escaneo manual.` },
      429
    );
  }

  const [uptime, cloudflare, vercel] = await Promise.all([
    runUptimeChecks(c.env),
    syncCloudflareSecurity(c.env),
    syncVercelDeployments(c.env),
  ]);

  return c.json({
    ok: true,
    ranAt: new Date().toISOString(),
    uptime,
    cloudflare,
    vercel,
  });
});

/* ============================================================================
 * Gestión Privada de Comunicados Públicos (`status.dominio.com`)
 * ============================================================================ */

const VALID_PUBLIC_IMPACTS = new Set<PublicIncidentImpact>(["none", "minor", "major", "critical"]);
const VALID_PUBLIC_STATUSES = new Set<PublicIncidentStatus>([
  "investigating",
  "identified",
  "monitoring",
  "resolved",
]);
const VALID_MAINTENANCE_STATUSES = new Set<MaintenanceStatus>([
  "scheduled",
  "in_progress",
  "completed",
]);

dashboardRoutes.post("/status/incidents", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    title?: unknown;
    message?: unknown;
    impact?: unknown;
    status?: unknown;
    affectedComponents?: unknown;
  } | null;

  const title = cleanText(body?.title, 140, false);
  const message = cleanText(body?.message, 1000, true);
  const impact =
    typeof body?.impact === "string" && VALID_PUBLIC_IMPACTS.has(body.impact as PublicIncidentImpact)
      ? (body.impact as PublicIncidentImpact)
      : "minor";
  const status =
    typeof body?.status === "string" &&
    VALID_PUBLIC_STATUSES.has(body.status as PublicIncidentStatus)
      ? (body.status as PublicIncidentStatus)
      : "investigating";

  if (!title || !message) {
    return c.json({ error: "Proporciona un título y un mensaje inicial para la incidencia pública." }, 400);
  }

  const affectedComponents = Array.isArray(body?.affectedComponents)
    ? body.affectedComponents
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim())
        .slice(0, 20)
    : [];

  const now = new Date().toISOString();
  const incident = await createPublicIncident(c.env.DB, {
    id: `pinc_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    updateId: `pupd_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    title,
    impact,
    status,
    message,
    affectedComponents,
    now,
  });

  invalidatePublicStatusCache();
  return c.json({ ok: true, incident }, 201);
});

dashboardRoutes.post("/status/incidents/:id/updates", async (c) => {
  const id = c.req.param("id").trim();
  if (!/^pinc_[a-zA-Z0-9_-]{4,40}$/.test(id)) {
    return c.json({ error: "Identificador de incidencia pública inválido." }, 400);
  }

  const body = (await c.req.json().catch(() => null)) as {
    status?: unknown;
    message?: unknown;
  } | null;

  const message = cleanText(body?.message, 1000, true);
  if (
    !message ||
    typeof body?.status !== "string" ||
    !VALID_PUBLIC_STATUSES.has(body.status as PublicIncidentStatus)
  ) {
    return c.json({ error: "Proporciona un estado y mensaje válidos." }, 400);
  }

  const updated = await appendPublicIncidentUpdate(c.env.DB, {
    incidentId: id,
    updateId: `pupd_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    status: body.status as PublicIncidentStatus,
    message,
    now: new Date().toISOString(),
  });

  if (!updated) {
    return c.json({ error: "Incidencia pública no encontrada." }, 404);
  }

  invalidatePublicStatusCache();
  return c.json({ ok: true, id, status: body.status }, 201);
});

dashboardRoutes.post("/status/maintenances", async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    title?: unknown;
    description?: unknown;
    status?: unknown;
    affectedComponents?: unknown;
    scheduledFor?: unknown;
    scheduledUntil?: unknown;
  } | null;

  const title = cleanText(body?.title, 140, false);
  const description = cleanText(body?.description, 1000, true);
  const scheduledFor = typeof body?.scheduledFor === "string" ? body.scheduledFor.trim() : "";
  const scheduledUntil = typeof body?.scheduledUntil === "string" ? body.scheduledUntil.trim() : "";

  if (!title || !description || !scheduledFor || !scheduledUntil) {
    return c.json({ error: "Completa título, descripción y ventana de inicio/fin." }, 400);
  }

  const startMs = Date.parse(scheduledFor);
  const endMs = Date.parse(scheduledUntil);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return c.json({ error: "La fecha de fin debe ser posterior a la de inicio." }, 400);
  }

  const status =
    typeof body?.status === "string" &&
    VALID_MAINTENANCE_STATUSES.has(body.status as MaintenanceStatus)
      ? (body.status as MaintenanceStatus)
      : "scheduled";

  const affectedComponents = Array.isArray(body?.affectedComponents)
    ? body.affectedComponents
        .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
        .map((v) => v.trim())
        .slice(0, 20)
    : [];

  const maintenance = await createScheduledMaintenance(c.env.DB, {
    id: `mnt_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    title,
    description,
    status,
    affectedComponents,
    scheduledFor: new Date(startMs).toISOString(),
    scheduledUntil: new Date(endMs).toISOString(),
    now: new Date().toISOString(),
  });

  invalidatePublicStatusCache();
  return c.json({ ok: true, maintenance }, 201);
});

dashboardRoutes.patch("/status/maintenances/:id", async (c) => {
  const id = c.req.param("id").trim();
  if (!/^mnt_[a-zA-Z0-9_-]{4,40}$/.test(id)) {
    return c.json({ error: "Identificador de mantenimiento inválido." }, 400);
  }

  const body = (await c.req.json().catch(() => null)) as { status?: unknown } | null;
  if (
    typeof body?.status !== "string" ||
    !VALID_MAINTENANCE_STATUSES.has(body.status as MaintenanceStatus)
  ) {
    return c.json({ error: "Estado de mantenimiento inválido." }, 400);
  }

  const updated = await updateScheduledMaintenanceStatus(
    c.env.DB,
    id,
    body.status as MaintenanceStatus,
    new Date().toISOString()
  );
  if (!updated) {
    return c.json({ error: "Mantenimiento no encontrado." }, 404);
  }

  invalidatePublicStatusCache();
  return c.json({ ok: true, id, status: body.status });
});
