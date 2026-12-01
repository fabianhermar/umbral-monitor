/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/routes/beacon.routes.ts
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
 * Beacon Ligero de Audiencia en Tiempo Real (`/beacon.js` y `/api/beacon`)
 * ============================================================================
 *  - Zero-cookies, sin `localStorage` ni rastreo invasivo (compatible con GDPR).
 *  - CORS cerrado exclusivamente a los `allowedHosts` de tu lista blanca.
 *  - Filtra bots automáticamente y extrae país/ciudad/región desde `request.cf`.
 */

import { Hono } from "hono";
import { checkRateLimit } from "../middlewares/rate-limit";
import { insertAnalyticsEvent } from "../repositories/analytics.repo";
import { insertWebVitalsEvent } from "../repositories/vitals.repo";
import {
  getAllowedSite,
  getConfiguredSites,
  isAllowedHostForSite,
  normalizeHost,
} from "../security/allowlist";
import type { Env } from "../types";
import {
  computeDailyVisitorHash,
  isKnownBotUserAgent,
  normalizeReferrerSource,
  parseVisitorTech,
  validateBeaconPayload,
} from "../validators/beacon.validator";
import { cleanText } from "../validators/ingest.validator";

/**
 * Script cliente ultraligero (~1.6 KB) listo para insertar en tus sitios:
 * `<script defer src="https://umbral.tudominio.com/beacon.js" data-site-id="mi-web"></script>`
 * Captura automáticamente Audiencia en vivo + Core Web Vitals (LCP, FCP, INP, CLS, TTFB, Load).
 */
export const BEACON_CLIENT_SCRIPT = `(function(){try{var s=document.currentScript;if(!s)return;var id=s.getAttribute("data-site-id");if(!id)return;var base=new URL(s.src).origin+"/api/beacon";var last="";function post(obj){var body=JSON.stringify(obj);if(navigator.sendBeacon){navigator.sendBeacon(base,new Blob([body],{type:"application/json"}))}else{fetch(base,{method:"POST",body:body,headers:{"Content-Type":"application/json"},keepalive:true,mode:"cors"}).catch(function(){})}}function send(t){var p=location.pathname||"/";if(t==="pageview"&&p===last)return;if(t==="pageview")last=p;var u=new URLSearchParams(location.search);post({siteId:id,type:t,host:location.hostname,path:p,referrer:document.referrer||undefined,utmSource:u.get("utm_source")||undefined,screenWidth:window.innerWidth||0,language:navigator.language||""})}send("pageview");var vt={lcp:null,fcp:null,inp:null,cls:0,sent:false,path:location.pathname||"/"};if(typeof PerformanceObserver==="function"){try{new PerformanceObserver(function(l){var e=l.getEntries();if(e.length)vt.lcp=Math.round(e[e.length-1].startTime)}).observe({type:"largest-contentful-paint",buffered:true})}catch(_){}try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(e.name==="first-contentful-paint")vt.fcp=Math.round(e.startTime)})}).observe({type:"paint",buffered:true})}catch(_){}try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(!e.hadRecentInput)vt.cls+=e.value||0})}).observe({type:"layout-shift",buffered:true})}catch(_){}try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){if(e.interactionId&&e.duration>(vt.inp||0))vt.inp=Math.round(e.duration)})}).observe({type:"event",durationThreshold:16,buffered:true})}catch(_){}}function flushVitals(){if(vt.sent)return;var nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];var ttfb=nav?Math.max(0,Math.round(nav.responseStart-nav.startTime)):null;var load=nav&&nav.loadEventEnd>0?Math.round(nav.loadEventEnd-nav.startTime):null;if(vt.lcp===null&&vt.fcp===null&&ttfb===null)return;vt.sent=true;var conn=navigator.connection||{};post({siteId:id,type:"vitals",host:location.hostname,path:vt.path,screenWidth:window.innerWidth||0,language:navigator.language||"",vitals:{lcp:vt.lcp,fcp:vt.fcp,inp:vt.inp,cls:Math.round(vt.cls*10000)/10000,ttfb:ttfb,load:load,ect:conn.effectiveType||null}})}addEventListener("visibilitychange",function(){if(document.visibilityState==="hidden")flushVitals()});addEventListener("pagehide",flushVitals);var push=history.pushState;if(push){history.pushState=function(){flushVitals();push.apply(history,arguments);setTimeout(function(){vt.path=location.pathname||"/";send("pageview")},60)};addEventListener("popstate",function(){send("pageview")})}setInterval(function(){if(document.visibilityState==="visible")send("heartbeat")},30000)}catch(_){}})();`;

function findAllowedOrigin(env: Env, originHeader?: string | null): string | null {
  if (!originHeader) return null;
  const normalized = normalizeHost(originHeader);
  if (!normalized) return null;

  const sites = getConfiguredSites(env);
  const allowed = sites.some((site) =>
    site.allowedHosts.some((h) => h.toLowerCase() === normalized)
  );
  return allowed ? originHeader : null;
}

export const beaconRoutes = new Hono<{ Bindings: Env }>();

beaconRoutes.options("/", (c) => {
  const origin = findAllowedOrigin(c.env, c.req.header("Origin"));
  if (!origin) {
    return c.body(null, 403);
  }
  c.header("Access-Control-Allow-Origin", origin);
  c.header("Access-Control-Allow-Methods", "POST, OPTIONS");
  c.header("Access-Control-Allow-Headers", "Content-Type");
  c.header("Access-Control-Max-Age", "86400");
  c.header("Vary", "Origin");
  return c.body(null, 204);
});

beaconRoutes.post("/", async (c) => {
  const originHeader = c.req.header("Origin");
  if (originHeader) {
    const allowedOrigin = findAllowedOrigin(c.env, originHeader);
    if (!allowedOrigin) {
      return c.json({ error: "Origin fuera de la lista blanca de UMBRAL." }, 403);
    }
    c.header("Access-Control-Allow-Origin", allowedOrigin);
    c.header("Vary", "Origin");
  }

  const clientIp =
    c.req.header("cf-connecting-ip") ??
    c.req.header("x-forwarded-ip") ??
    "unknown";

  const rl = checkRateLimit(`beacon:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Límite de eventos por minuto excedido." }, 429);
  }

  const rawText = await c.req.text();
  if (!rawText || rawText.length > 4096) {
    return c.json({ error: "Payload vacío o excede 4 KB." }, 400);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return c.json({ error: "JSON inválido." }, 400);
  }

  const validated = validateBeaconPayload(parsedJson);
  if (!validated.ok) {
    return c.json({ error: validated.error }, 400);
  }
  const payload = validated.data;

  const site = getAllowedSite(c.env, payload.siteId);
  if (!site) {
    return c.json({ error: "Sitio no registrado en lista blanca." }, 403);
  }

  // Verificar coherencia entre Origin / host reportado y los hosts del sitio
  if (originHeader && !isAllowedHostForSite(site, originHeader)) {
    return c.json({ error: "Origin no corresponde a este siteId." }, 403);
  }
  if (payload.host && !isAllowedHostForSite(site, payload.host)) {
    return c.json({ error: "Host reportado no permitido para este sitio." }, 403);
  }

  const userAgent = c.req.header("user-agent") ?? "";
  if (isKnownBotUserAgent(userAgent)) {
    return c.json({ ok: true, ignored: "bot" }, 202);
  }

  // Metadatos geográficos inyectados gratuitamente por Cloudflare Edge
  const cfMeta = (
    c.req.raw as Request & {
      cf?: {
        country?: string;
        city?: string;
        region?: string;
        continent?: string;
        botManagement?: { score?: number };
      };
    }
  ).cf;

  if (typeof cfMeta?.botManagement?.score === "number" && cfMeta.botManagement.score < 10) {
    return c.json({ ok: true, ignored: "bot-score" }, 202);
  }

  const rawCountry =
    cleanText(cfMeta?.country, 4) ??
    cleanText(c.req.header("cf-ipcountry"), 4) ??
    "XX";
  const country = /^[A-Z]{2}$/i.test(rawCountry) ? rawCountry.toUpperCase() : "XX";
  const city = cleanText(cfMeta?.city, 80) ?? null;
  const region = cleanText(cfMeta?.region, 80) ?? null;
  const continent = cleanText(cfMeta?.continent, 8)?.toUpperCase() ?? null;

  const tech = parseVisitorTech(userAgent, payload.screenWidth);
  const effectiveHost = normalizeHost(payload.host ?? originHeader ?? site.domain) ?? site.domain;

  if (payload.type === "vitals") {
    if (!payload.vitals) {
      return c.json({ error: "Métricas vitals ausentes." }, 400);
    }
    const vitalsId = `vt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    await insertWebVitalsEvent(c.env.DB, {
      id: vitalsId,
      siteId: site.id,
      occurredAt: new Date().toISOString(),
      host: effectiveHost,
      path: payload.path,
      country,
      deviceType: tech.deviceType,
      browser: tech.browser,
      os: tech.os,
      connectionType: payload.vitals.connectionType,
      lcpMs: payload.vitals.lcpMs,
      fcpMs: payload.vitals.fcpMs,
      inpMs: payload.vitals.inpMs,
      clsScore: payload.vitals.clsScore,
      ttfbMs: payload.vitals.ttfbMs,
      loadMs: payload.vitals.loadMs,
    });
    return c.json({ ok: true }, 202);
  }

  const referrerSource = normalizeReferrerSource(
    payload.referrer,
    payload.utmSource,
    site.allowedHosts
  );

  const visitorHash = await computeDailyVisitorHash(
    site.id,
    clientIp,
    userAgent,
    c.env.DASHBOARD_API_KEY?.slice(0, 12) ?? "umbral-salt"
  );

  const eventId = `an_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

  await insertAnalyticsEvent(c.env.DB, {
    id: eventId,
    siteId: site.id,
    occurredAt: new Date().toISOString(),
    visitorHash,
    eventType: payload.type,
    host: effectiveHost,
    path: payload.path,
    referrerSource,
    utmSource: payload.utmSource ?? null,
    country,
    city,
    region,
    continent,
    deviceType: tech.deviceType,
    browser: tech.browser,
    os: tech.os,
    screenWidth: payload.screenWidth,
    language: payload.language,
  });

  return c.json({ ok: true }, 202);
});
