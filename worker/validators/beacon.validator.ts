/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/validators/beacon.validator.ts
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
 * Validador, Filtro Anti-Bots y Anonimizador de Audiencia (`/api/beacon`)
 * ============================================================================
 * Garantiza analíticas 100% libres de cookies y respetuosas con la privacidad:
 *  - Descarta crawlers, scrapers y sondas sintéticas para contar humanos reales.
 *  - Elimina query strings y fragmentos de las rutas para no almacenar tokens/PII.
 *  - Calcula un `visitor_hash` diario irreversible con SHA-256 sin guardar IPs.
 */

import { normalizeHost } from "../security/allowlist";
import { sha256ShortId } from "../security/crypto";
import { cleanText } from "./ingest.validator";

export type BeaconEventType = "pageview" | "heartbeat" | "vitals";
export type VisitorDeviceType = "desktop" | "mobile" | "tablet";

export interface ValidatedVitalsMetrics {
  lcpMs: number | null;
  fcpMs: number | null;
  inpMs: number | null;
  clsScore: number | null;
  ttfbMs: number | null;
  loadMs: number | null;
  connectionType: string | null;
}

export interface ValidatedBeaconInput {
  siteId: string;
  type: BeaconEventType;
  host?: string;
  path: string;
  referrer?: string;
  utmSource?: string;
  screenWidth: number | null;
  language: string | null;
  vitals?: ValidatedVitalsMetrics;
}

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|mediapartners|adsbot|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|linkedinbot|embedly|quora|pinterest|slackbot|vkshare|w3c_validator|headlesschrome|phantomjs|playwright|puppeteer|selenium|cypress|curl\/|wget\/|python-requests|python-httpx|aiohttp|go-http-client|java\/|okhttp|axios\/|node-fetch|undici|scrapy|uptimerobot|pingdom|statuscake|datadog|newrelic|umbral-probe|simbot/i;

/** Detecta si el User-Agent corresponde a un bot, scraper o monitor sintético. */
export function isKnownBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent || userAgent.trim().length < 8) return true;
  return BOT_UA_REGEX.test(userAgent);
}

/** Limpia una ruta URL eliminando query params, hashes y secuencias ambiguas. */
export function sanitizePagePath(rawPath: unknown): string {
  if (typeof rawPath !== "string" || !rawPath.trim()) return "/";
  const trimmed = rawPath.trim().slice(0, 400);
  try {
    const parsed = trimmed.includes("://")
      ? new URL(trimmed)
      : new URL(trimmed.startsWith("/") ? trimmed : `/${trimmed}`, "https://umbral.local");
    const clean = (parsed.pathname || "/").replace(/\/{2,}/g, "/").slice(0, 220);
    return clean.startsWith("/") ? clean : `/${clean}`;
  } catch {
    return "/";
  }
}

/** Clasifica fuente de tráfico sin conservar rutas ni parámetros sensibles del referrer. */
export function normalizeReferrerSource(
  rawReferrer: string | undefined,
  utmSource: string | undefined,
  ownAllowedHosts: readonly string[]
): string {
  const cleanUtm = cleanText(utmSource, 50);
  if (cleanUtm) {
    return `UTM: ${cleanUtm}`;
  }

  if (!rawReferrer) return "Directo";
  const refHost = normalizeHost(rawReferrer);
  if (!refHost) return "Directo";

  const isOwnHost = ownAllowedHosts.some((h) => h.toLowerCase() === refHost);
  if (isOwnHost) return "Directo";

  const host = refHost.replace(/^www\./, "");
  if (host.startsWith("google.") || host.endsWith(".google.com")) return "Google";
  if (host === "bing.com" || host.endsWith(".bing.com")) return "Bing";
  if (host === "duckduckgo.com") return "DuckDuckGo";
  if (host === "github.com" || host.endsWith(".github.com")) return "GitHub";
  if (host === "t.co" || host === "x.com" || host === "twitter.com") return "X / Twitter";
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) return "LinkedIn";
  if (host === "youtube.com" || host === "youtu.be") return "YouTube";
  if (host === "reddit.com" || host.endsWith(".reddit.com")) return "Reddit";
  if (host === "facebook.com" || host === "fb.com" || host === "l.facebook.com") return "Facebook";
  if (host === "instagram.com" || host === "l.instagram.com") return "Instagram";
  if (host === "news.ycombinator.com") return "Hacker News";

  return host.slice(0, 80);
}

/** Extrae dispositivo, navegador y sistema operativo de forma ligera sin librerías pesadas. */
export function parseVisitorTech(
  userAgent: string | null | undefined,
  screenWidth?: number | null
): {
  deviceType: VisitorDeviceType;
  browser: string;
  os: string;
} {
  const ua = userAgent ?? "";

  let deviceType: VisitorDeviceType = "desktop";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = "tablet";
  } else if (/mobile|iphone|ipod|android.*mobile|iemobile|opera mini/i.test(ua)) {
    deviceType = "mobile";
  } else if (screenWidth && screenWidth > 0 && screenWidth < 768) {
    deviceType = "mobile";
  }

  let browser = "Otro";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/chrome|crios|chromium/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua)) browser = "Safari";

  let os = "Otro";
  if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
  else if (/android/i.test(ua)) os = "Android";
  else if (/windows nt/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  return { deviceType, browser, os };
}

/**
 * Genera una huella anónima de visitante válida únicamente durante el día UTC actual.
 * No almacena la IP ni permite correlacionar al usuario entre distintos días o sitios.
 */
export async function computeDailyVisitorHash(
  siteId: string,
  clientIp: string,
  userAgent: string,
  dailySaltSeed = "umbral-privacy-v1"
): Promise<string> {
  const utcDay = new Date().toISOString().slice(0, 10);
  return sha256ShortId("vis", `${utcDay}|${dailySaltSeed}|${siteId}|${clientIp}|${userAgent}`);
}

function clampMetric(value: unknown, min: number, max: number, decimals = 1): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

export function validateBeaconPayload(
  raw: unknown
): { ok: true; data: ValidatedBeaconInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Payload de analítica inválido." };
  }

  const obj = raw as Record<string, unknown>;
  const siteId = cleanText(obj.siteId, 80);
  if (!siteId || !/^[a-zA-Z0-9_-]{2,80}$/.test(siteId)) {
    return { ok: false, error: "Identificador siteId inválido." };
  }

  const rawType = cleanText(obj.type, 16) ?? "pageview";
  if (rawType !== "pageview" && rawType !== "heartbeat" && rawType !== "vitals") {
    return { ok: false, error: "Tipo de evento inválido (usa pageview, heartbeat o vitals)." };
  }

  const rawWidth = Number(obj.screenWidth);
  const screenWidth =
    Number.isFinite(rawWidth) && rawWidth >= 120 && rawWidth <= 12000
      ? Math.round(rawWidth)
      : null;

  const rawLang = cleanText(obj.language, 16);
  const language = rawLang ? rawLang.split(",")[0].trim().slice(0, 12) : null;

  let vitals: ValidatedVitalsMetrics | undefined;
  if (rawType === "vitals") {
    const vObj =
      obj.vitals && typeof obj.vitals === "object" && !Array.isArray(obj.vitals)
        ? (obj.vitals as Record<string, unknown>)
        : obj;

    const lcpMs = clampMetric(vObj.lcp, 1, 60_000, 0);
    const fcpMs = clampMetric(vObj.fcp, 1, 60_000, 0);
    const inpMs = clampMetric(vObj.inp, 0, 30_000, 0);
    const clsScore = clampMetric(vObj.cls, 0, 10, 4);
    const ttfbMs = clampMetric(vObj.ttfb, 0, 60_000, 0);
    const loadMs = clampMetric(vObj.load, 1, 120_000, 0);
    const rawConn = cleanText(vObj.ect ?? vObj.connectionType, 16)?.toLowerCase() ?? null;
    const connectionType =
      rawConn && /^(slow-2g|2g|3g|4g|5g|wifi|ethernet)$/.test(rawConn) ? rawConn : null;

    if (
      lcpMs === null &&
      fcpMs === null &&
      inpMs === null &&
      clsScore === null &&
      ttfbMs === null &&
      loadMs === null
    ) {
      return { ok: false, error: "El evento vitals no contiene métricas válidas." };
    }

    vitals = {
      lcpMs,
      fcpMs,
      inpMs,
      clsScore,
      ttfbMs,
      loadMs,
      connectionType,
    };
  }

  return {
    ok: true,
    data: {
      siteId,
      type: rawType,
      host: cleanText(obj.host, 255),
      path: sanitizePagePath(obj.path),
      referrer: cleanText(obj.referrer, 500),
      utmSource: cleanText(obj.utmSource, 60),
      screenWidth,
      language,
      vitals,
    },
  };
}
