/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/collectors/uptime.collector.ts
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
 * Recolector Automático — Disponibilidad, Latencia y Cabeceras (Cada 1 min)
 * ============================================================================
 * Revisa cada dominio de `config/sites.config.ts`:
 *  1. Verifica que la URL configurada sea estrictamente HTTPS.
 *  2. Sigue redirecciones legítimas (ej. 308 de Vercel) y detecta si hubo
 *     degradación insegura de HTTPS a HTTP.
 *  3. Audita las 4 cabeceras defensivas (`HDR`).
 *  4. Aplica histéresis de 2 fallos consecutivos antes de declarar caída crítica.
 */

import type { SiteComponentConfig, SiteConfig } from "../../config/sites.config";
import { CF_ORIGIN_ERROR_CODES, SECURITY_LIMITS } from "../constants/security";
import {
  getSiteRuntimeState,
  insertUptimeCheck,
  upsertSiteUptimeState,
} from "../repositories/uptime.repo";
import { getConfiguredSites } from "../security/allowlist";
import {
  markIncidentRecoveredPendingClosure,
  resolveIncidentByFingerprint,
  upsertIncident,
} from "../services/incidents.service";
import { invalidatePublicStatusCache } from "../routes/status.routes";
import type { Env, SiteOperationalStatus } from "../types";

const DEFAULT_REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const CF_CHALLENGE_BODY_REGEX =
  /just a moment|challenge-platform|cf-browser-verification|attention required|error code:\s*10\d\d|cloudflare ray id/i;

function isExpectedHttpStatus(
  statusCode: number,
  expectedStatus?: readonly number[]
): boolean {
  if (expectedStatus && expectedStatus.length > 0) {
    return expectedStatus.includes(statusCode);
  }
  return (statusCode >= 200 && statusCode < 300) || DEFAULT_REDIRECT_STATUSES.has(statusCode);
}

/**
 * Detecta cuando un HTTP 403 proviene de un reto/bloqueo anti-bot de Cloudflare
 * (Bot Fight Mode / Managed Challenge / WAF) contra la IP del Worker monitor,
 * en lugar de una caída real del sitio.
 */
async function isCloudflareBotChallenge(response: Response): Promise<boolean> {
  if (response.status !== 403 && response.status !== 429) return false;
  if (response.headers.get("cf-mitigated")) {
    return true;
  }
  const server = response.headers.get("server")?.toLowerCase() ?? "";
  const hasCfRay = Boolean(response.headers.get("cf-ray"));
  // Un 403/429 emitido por el borde de Cloudflare demuestra que el dominio resuelve y el
  // borde responde: es un bloqueo/reto WAF contra la sonda, no una caída del sitio.
  if (server.includes("cloudflare") || hasCfRay) {
    return true;
  }
  try {
    const sample = (await response.text()).slice(0, 4096);
    return CF_CHALLENGE_BODY_REGEX.test(sample);
  } catch {
    return false;
  }
}

interface HeaderAuditResult {
  score: number;
  missing: string[];
}

function auditSecurityHeaders(headers: Headers, downgradedToHttp: boolean): HeaderAuditResult {
  const missing: string[] = [];
  if (downgradedToHttp || !headers.get("strict-transport-security")) {
    missing.push("strict-transport-security");
  }
  if (!headers.get("x-content-type-options")) {
    missing.push("x-content-type-options");
  }
  const csp = headers.get("content-security-policy");
  if (!csp) {
    missing.push("content-security-policy");
  }
  const hasFrameProtection =
    Boolean(headers.get("x-frame-options")) ||
    Boolean(csp && csp.toLowerCase().includes("frame-ancestors"));
  if (!hasFrameProtection) {
    missing.push("x-frame-options");
  }

  return {
    score: Math.max(0, 100 - missing.length * 25),
    missing,
  };
}

async function checkSingleSite(env: Env, site: SiteConfig) {
  const checkedAt = new Date().toISOString();
  const started = Date.now();

  let ok = false;
  let statusCode: number | null = null;
  let errorMessage: string | null = null;
  let cfRay: string | null = null;
  let headerAudit: HeaderAuditResult = { score: 100, missing: [] };

  try {
    if (!site.checkUrl.startsWith("https://")) {
      throw new Error("La URL de monitoreo debe usar HTTPS obligatoriamente.");
    }

    const probeHeaders: Record<string, string> = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "es-MX,es;q=0.9,en;q=0.8",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      "X-Umbral-Monitor": "1",
    };
    if (env.UPTIME_PROBE_SECRET?.trim()) {
      probeHeaders["X-Umbral-Probe-Secret"] = env.UPTIME_PROBE_SECRET.trim();
    }

    const fetchInit: RequestInit & { cf?: Record<string, unknown> } = {
      method: "GET",
      redirect: "follow",
      headers: probeHeaders,
      cf: { cacheTtl: 0, cacheEverything: false },
      signal: AbortSignal.timeout(SECURITY_LIMITS.UPTIME_TIMEOUT_MS),
    };
    const response = await fetch(site.checkUrl, fetchInit);

    statusCode = response.status;
    cfRay = response.headers.get("cf-ray");
    const downgradedToHttp = Boolean(response.url && response.url.startsWith("http://"));
    ok = isExpectedHttpStatus(response.status, site.expectedStatus) && !downgradedToHttp;

    let bodyConsumed = false;
    if (!ok && !downgradedToHttp && (response.status === 403 || response.status === 429)) {
      const isCfChallenge = await isCloudflareBotChallenge(response);
      bodyConsumed = true;
      if (isCfChallenge) {
        // El sitio está operativo detrás de Cloudflare Bot Fight Mode / Managed Challenge;
        // no marcarlo como caído (falso positivo por IP de Cloudflare Worker).
        ok = true;
      }
    }

    if (!ok) {
      if (downgradedToHttp) {
        errorMessage = "Redirección insegura detectada hacia HTTP sin cifrar";
      } else if (CF_ORIGIN_ERROR_CODES.has(response.status)) {
        errorMessage = `Error de origen Cloudflare (${response.status}) al conectar con el servidor de origen`;
      } else if (response.status >= 500) {
        errorMessage = `Error interno del servidor (${response.status})`;
      } else if (response.status === 403 || response.status === 429) {
        errorMessage = `Petición bloqueada o limitada (${response.status})`;
      } else {
        errorMessage = `Estado HTTP inesperado: ${response.status}`;
      }
    }

    if (site.checkSecurityHeaders !== false && ok && response.status < 300) {
      headerAudit = auditSecurityHeaders(response.headers, downgradedToHttp);
    }

    if (!bodyConsumed) {
      await response.body?.cancel();
    }
  } catch (err) {
    ok = false;
    errorMessage = err instanceof Error ? err.message : "Error de red / timeout";
  }

  const latencyMs = Date.now() - started;

  await insertUptimeCheck(env.DB, {
    siteId: site.id,
    checkedAt,
    ok,
    statusCode,
    latencyMs,
    errorMessage,
    cfRay,
    securityScore: headerAudit.score,
    missingHeadersJson: JSON.stringify(headerAudit.missing),
  });

  const state = await getSiteRuntimeState(env.DB, site.id);
  const prevFailures = state?.consecutive_failures ?? 0;
  const nextFailures = ok ? 0 : prevFailures + 1;

  let nextStatus: SiteOperationalStatus = "up";
  if (!ok) {
    nextStatus = nextFailures >= 2 ? "down" : "degraded";
  } else if (latencyMs > site.latencyWarnMs) {
    nextStatus = "degraded";
  }

  await upsertSiteUptimeState(env.DB, site.id, nextFailures, nextStatus, checkedAt);

  // 1. Caídas confirmadas (histéresis de 2 fallos consecutivos)
  const downtimeFp = `downtime:${site.id}`;
  if (!ok && nextFailures >= 2) {
    const isCfOrigin = statusCode !== null && CF_ORIGIN_ERROR_CODES.has(statusCode);
    await upsertIncident(env, {
      siteId: site.id,
      fingerprint: downtimeFp,
      category: statusCode === 403 || statusCode === 429 ? "block" : "downtime",
      severity: "critical",
      source: "uptime-probe",
      title: isCfOrigin
        ? `Caída de origen Cloudflare (${statusCode}) en ${site.name}`
        : `Sitio caído: ${site.name} (${statusCode ?? "sin respuesta"})`,
      description:
        errorMessage ??
        `Fallaron ${nextFailures} chequeos consecutivos contra ${site.checkUrl}.`,
      metadata: {
        checkUrl: site.checkUrl,
        statusCode,
        latencyMs,
        consecutiveFailures: nextFailures,
        cfRay,
        autoRecoveredAt: null,
        pendingResolutionNote: false,
      },
    });
    invalidatePublicStatusCache();
  } else if (ok) {
    // Mantiene la incidencia visible en el libro de incidencias privado para que el
    // administrador pueda dejar la nota final de resolución antes de marcarla como resuelta.
    const transitioned = await markIncidentRecoveredPendingClosure(
      env,
      site.id,
      downtimeFp,
      `Respondió HTTP ${statusCode} en ${latencyMs} ms.`
    );
    if (transitioned || state?.last_status === "down" || state?.last_status === "degraded") {
      invalidatePublicStatusCache();
    }
  }

  // 2. Latencia elevada
  const latencyFp = `latency:${site.id}`;
  if (ok && latencyMs > site.latencyWarnMs) {
    await upsertIncident(env, {
      siteId: site.id,
      fingerprint: latencyFp,
      category: "downtime",
      severity: "medium",
      source: "uptime-probe",
      title: `Latencia elevada en ${site.name} (${latencyMs} ms)`,
      description: `El tiempo de respuesta superó el umbral de ${site.latencyWarnMs} ms.`,
      metadata: { latencyMs, thresholdMs: site.latencyWarnMs, statusCode, cfRay },
    });
  } else if (ok && latencyMs <= site.latencyWarnMs) {
    await resolveIncidentByFingerprint(
      env,
      site.id,
      latencyFp,
      `Latencia normalizada (${latencyMs} ms).`
    );
  }

  // 3. Cabeceras de seguridad HTTP (`HDR`)
  if (site.checkSecurityHeaders !== false && ok && statusCode !== null && statusCode < 300) {
    const headerFp = `sec-headers:${site.id}`;
    if (headerAudit.missing.length > 0) {
      await upsertIncident(env, {
        siteId: site.id,
        fingerprint: headerFp,
        category: "security",
        severity: "low",
        source: "uptime-probe",
        title: `Cabeceras de seguridad faltantes en ${site.name}`,
        description: `Faltan: ${headerAudit.missing.join(", ")} (puntuación ${headerAudit.score}/100).`,
        metadata: {
          missingHeaders: headerAudit.missing,
          securityScore: headerAudit.score,
        },
      });
    } else {
      await resolveIncidentByFingerprint(
        env,
        site.id,
        headerFp,
        "Todas las cabeceras de seguridad verificadas están presentes (100/100)."
      );
    }
  }

  return {
    siteId: site.id,
    ok,
    statusCode,
    latencyMs,
    status: nextStatus,
  };
}

async function checkComponentEndpoint(
  env: Env,
  site: SiteConfig,
  component: SiteComponentConfig
) {
  if (!component.checkUrl || !component.checkUrl.startsWith("https://")) {
    return null;
  }

  const componentKey = `comp:${site.id}:${component.id}`;
  const checkedAt = new Date().toISOString();
  const started = Date.now();
  let ok = false;
  let statusCode: number | null = null;
  let errorMessage: string | null = null;
  let cfRay: string | null = null;

  try {
    const compHeaders: Record<string, string> = {
      "User-Agent": "UMBRAL-Status-Monitor/2.0",
      Accept: "application/json, text/html, */*;q=0.8",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      "X-Umbral-Monitor": "1",
    };
    if (env.UPTIME_PROBE_SECRET?.trim()) {
      compHeaders["X-Umbral-Probe-Secret"] = env.UPTIME_PROBE_SECRET.trim();
    }

    const compFetchInit: RequestInit & { cf?: Record<string, unknown> } = {
      method: "GET",
      redirect: "follow",
      headers: compHeaders,
      cf: { cacheTtl: 0, cacheEverything: false },
      signal: AbortSignal.timeout(SECURITY_LIMITS.UPTIME_TIMEOUT_MS),
    };
    const response = await fetch(component.checkUrl, compFetchInit);

    statusCode = response.status;
    cfRay = response.headers.get("cf-ray");
    const downgradedToHttp = Boolean(response.url && response.url.startsWith("http://"));
    ok =
      isExpectedHttpStatus(response.status, component.expectedStatus ?? site.expectedStatus) &&
      !downgradedToHttp;
    let bodyConsumed = false;
    if (!ok && !downgradedToHttp && (response.status === 403 || response.status === 429)) {
      const isCfChallenge = await isCloudflareBotChallenge(response);
      bodyConsumed = true;
      if (isCfChallenge) {
        ok = true;
      }
    }
    if (!ok) {
      errorMessage = downgradedToHttp
        ? "Redirección insegura hacia HTTP"
        : `Estado HTTP inesperado: ${response.status}`;
    }
    if (!bodyConsumed) {
      await response.body?.cancel();
    }
  } catch (err) {
    ok = false;
    errorMessage = err instanceof Error ? err.message : "Error de red / timeout";
  }

  const latencyMs = Date.now() - started;
  const latencyWarnMs = component.latencyWarnMs ?? site.latencyWarnMs;

  await insertUptimeCheck(env.DB, {
    siteId: componentKey,
    checkedAt,
    ok,
    statusCode,
    latencyMs,
    errorMessage,
    cfRay,
    securityScore: 100,
    missingHeadersJson: "[]",
  });

  const state = await getSiteRuntimeState(env.DB, componentKey);
  const nextFailures = ok ? 0 : (state?.consecutive_failures ?? 0) + 1;
  let nextStatus: SiteOperationalStatus = "up";
  if (!ok) {
    nextStatus = nextFailures >= 2 ? "down" : "degraded";
  } else if (latencyMs > latencyWarnMs) {
    nextStatus = "degraded";
  }

  await upsertSiteUptimeState(env.DB, componentKey, nextFailures, nextStatus, checkedAt);

  return {
    siteId: componentKey,
    ok,
    statusCode,
    latencyMs,
    status: nextStatus,
  };
}

export async function runUptimeChecks(env: Env) {
  const sites = getConfiguredSites(env);
  const settled = await Promise.allSettled(sites.map((site) => checkSingleSite(env, site)));

  // También verificar endpoints dedicados de sub-componentes (API, herramientas, etc.)
  const componentTasks: Array<Promise<unknown>> = [];
  for (const site of sites) {
    for (const comp of site.components ?? []) {
      if (comp.checkUrl) {
        componentTasks.push(checkComponentEndpoint(env, site, comp));
      }
    }
  }
  if (componentTasks.length > 0) {
    await Promise.allSettled(componentTasks);
  }

  return settled.map((r, idx) =>
    r.status === "fulfilled"
      ? r.value
      : {
          siteId: sites[idx].id,
          ok: false,
          statusCode: null,
          latencyMs: 0,
          status: "unknown" as const,
        }
  );
}
