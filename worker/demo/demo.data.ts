/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  worker/demo/demo.data.ts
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
 * Motor de Datos Ficticios — Modo Demo Público (`DEMO_MODE=true`)
 * ============================================================================
 * Contiene únicamente dominios ficticios (`.demo`) e IPs de documentación
 * RFC 5737 (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`).
 * Jamás importa `config/sites.config.ts` ni accede a la base de datos D1 real.
 */

import type {
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  SiteOperationalStatus,
} from "../types";

export interface DemoSiteSeed {
  id: string;
  name: string;
  domain: string;
  allowedHosts: string[];
  checkUrl: string;
  baseLatencyMs: number;
  securityScore: number;
  lastVercelState: string;
}

export interface DemoIncident {
  id: string;
  site_id: string;
  fingerprint: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  source: string;
  status: IncidentStatus;
  title: string;
  description: string;
  occurrences: number;
  started_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  metadata: Record<string, unknown>;
}

export interface DemoSecurityEvent {
  id: string;
  site_id: string;
  occurred_at: string;
  source: string;
  action: string;
  rule_id: string | null;
  rule_source: string | null;
  client_ip: string | null;
  country: string | null;
  host: string | null;
  path: string | null;
  method: string | null;
  user_agent: string | null;
}

export const DEMO_SITES: readonly DemoSiteSeed[] = [
  {
    id: "nova-web",
    name: "Nova Cloud",
    domain: "nova-cloud.demo",
    allowedHosts: ["nova-cloud.demo", "www.nova-cloud.demo"],
    checkUrl: "https://example.com",
    baseLatencyMs: 138,
    securityScore: 100,
    lastVercelState: "READY",
  },
  {
    id: "nova-api",
    name: "Nova Core API",
    domain: "api.nova-cloud.demo",
    allowedHosts: ["api.nova-cloud.demo"],
    checkUrl: "https://example.com",
    baseLatencyMs: 215,
    securityScore: 100,
    lastVercelState: "READY",
  },
  {
    id: "nova-store",
    name: "Nova Storefront",
    domain: "store.nova-cloud.demo",
    allowedHosts: ["store.nova-cloud.demo"],
    checkUrl: "https://example.com",
    baseLatencyMs: 390,
    securityScore: 75,
    lastVercelState: "READY",
  },
  {
    id: "nova-docs",
    name: "Nova Docs",
    domain: "docs.nova-cloud.demo",
    allowedHosts: ["docs.nova-cloud.demo"],
    checkUrl: "https://example.com",
    baseLatencyMs: 112,
    securityScore: 100,
    lastVercelState: "READY",
  },
] as const;

function minutesAgo(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

function buildInitialIncidents(): DemoIncident[] {
  return [
    {
      id: "inc_demo_waf_01",
      site_id: "nova-web",
      fingerprint: "cf-waf-spike:nova-web",
      category: "attack",
      severity: "high",
      source: "cloudflare-waf",
      status: "open",
      title: "Pico de escaneo automatizado mitigado por Cloudflare WAF",
      description:
        "Cloudflare bloqueó 31 peticiones automatizadas buscando /.env y /wp-login.php en los últimos 5 minutos.",
      occurrences: 31,
      started_at: minutesAgo(22),
      last_seen_at: minutesAgo(2),
      resolved_at: null,
      metadata: {
        topIps: ["203.0.113.42", "198.51.100.19"],
        topPaths: ["/.env", "/wp-login.php", "/.git/config"],
        actions: { block: 25, managed_challenge: 6 },
      },
    },
    {
      id: "inc_demo_block_02",
      site_id: "nova-api",
      fingerprint: "app-block:/v1/auth/login:198.51.100.77",
      category: "block",
      severity: "high",
      source: "app-sdk",
      status: "open",
      title: "Fuerza bruta detenida en /v1/auth/login",
      description:
        "El SDK de Vercel bloqueó 14 intentos fallidos de acceso en 1 minuto desde una sola IP.",
      occurrences: 14,
      started_at: minutesAgo(14),
      last_seen_at: minutesAgo(3),
      resolved_at: null,
      metadata: {
        clientIp: "198.51.100.77",
        path: "/v1/auth/login",
        method: "POST",
        httpStatus: 429,
      },
    },
    {
      id: "inc_demo_hdr_03",
      site_id: "nova-store",
      fingerprint: "sec-headers:nova-store",
      category: "security",
      severity: "low",
      source: "uptime-probe",
      status: "investigating",
      title: "Cabecera Content-Security-Policy ausente en Nova Storefront",
      description:
        "Falta content-security-policy en la respuesta HTTP principal (puntuación HDR 75/100).",
      occurrences: 1,
      started_at: minutesAgo(95),
      last_seen_at: minutesAgo(1),
      resolved_at: null,
      metadata: {
        missingHeaders: ["content-security-policy"],
        securityScore: 75,
      },
    },
    {
      id: "inc_demo_deploy_04",
      site_id: "nova-store",
      fingerprint: "vercel-deploy:nova-store",
      category: "deployment",
      severity: "medium",
      source: "vercel-api",
      status: "resolved",
      title: "Despliegue ERROR en Vercel (Nova Storefront)",
      description:
        'El despliegue dpl_demo_991 falló por error de compilación. — Nuevo despliegue dpl_demo_992 completado en estado READY.',
      occurrences: 1,
      started_at: minutesAgo(140),
      last_seen_at: minutesAgo(125),
      resolved_at: minutesAgo(125),
      metadata: {
        deploymentId: "dpl_demo_991",
        branch: "main",
        state: "READY",
      },
    },
  ];
}

function buildInitialSecurityEvents(): DemoSecurityEvent[] {
  return [
    {
      id: "ev_demo_01",
      site_id: "nova-web",
      occurred_at: minutesAgo(2),
      source: "cloudflare-waf",
      action: "block",
      rule_id: "waf-env-probe",
      rule_source: "firewallManaged",
      client_ip: "203.0.113.42",
      country: "DE",
      host: "nova-cloud.demo",
      path: "/.env",
      method: "GET",
      user_agent: "curl/8.4.0",
    },
    {
      id: "ev_demo_02",
      site_id: "nova-api",
      occurred_at: minutesAgo(3),
      source: "app-sdk",
      action: "rate_limit",
      rule_id: "app-auth-rl",
      rule_source: "app-middleware",
      client_ip: "198.51.100.77",
      country: "US",
      host: "api.nova-cloud.demo",
      path: "/v1/auth/login",
      method: "POST",
      user_agent: "python-requests/2.31",
    },
    {
      id: "ev_demo_03",
      site_id: "nova-web",
      occurred_at: minutesAgo(6),
      source: "cloudflare-waf",
      action: "block",
      rule_id: "waf-wp-scan",
      rule_source: "firewallManaged",
      client_ip: "198.51.100.19",
      country: "NL",
      host: "nova-cloud.demo",
      path: "/wp-login.php",
      method: "POST",
      user_agent: "Go-http-client/2.0",
    },
    {
      id: "ev_demo_04",
      site_id: "nova-store",
      occurred_at: minutesAgo(9),
      source: "cloudflare-waf",
      action: "managed_challenge",
      rule_id: "bot-fight-mode",
      rule_source: "bic",
      client_ip: "192.0.2.88",
      country: "SG",
      host: "store.nova-cloud.demo",
      path: "/checkout/coupon",
      method: "POST",
      user_agent: "Mozilla/5.0 (compatible; Scraper)",
    },
    {
      id: "ev_demo_05",
      site_id: "nova-api",
      occurred_at: minutesAgo(12),
      source: "cloudflare-waf",
      action: "block",
      rule_id: "ddos-l7-01",
      rule_source: "l7ddos",
      client_ip: "203.0.113.42",
      country: "DE",
      host: "api.nova-cloud.demo",
      path: "/v1/search",
      method: "GET",
      user_agent: "Scrapy/2.11",
    },
  ];
}

// Estado en memoria por isolate para que la demo sea interactiva
let demoIncidents: DemoIncident[] = buildInitialIncidents();
let demoSecurityEvents: DemoSecurityEvent[] = buildInitialSecurityEvents();
let demoNotes = new Map<
  string,
  Array<{ id: string; incident_id: string; author: string; content: string; created_at: string }>
>([
  [
    "inc_demo_waf_01",
    [
      {
        id: "note_demo_1",
        incident_id: "inc_demo_waf_01",
        author: "visitante-demo",
        content: "Regla WAF verificada; tráfico automatizado bloqueado en el borde sin impacto en origen.",
        created_at: minutesAgo(10),
      },
    ],
  ],
]);
let demoMutedSites = new Map<string, string | null>();

export function resetDemoState(): void {
  demoIncidents = buildInitialIncidents();
  demoSecurityEvents = buildInitialSecurityEvents();
  demoNotes = new Map();
  demoMutedSites = new Map();
}

export function getDemoNotes(incidentId: string) {
  return demoNotes.get(incidentId) ?? [];
}

export function addDemoNote(incidentId: string, content: string) {
  const note = {
    id: `note_${crypto.randomUUID().slice(0, 8)}`,
    incident_id: incidentId,
    author: "visitante-demo",
    content: content.slice(0, 800),
    created_at: new Date().toISOString(),
  };
  const existing = demoNotes.get(incidentId) ?? [];
  demoNotes.set(incidentId, [...existing, note]);
  return note;
}

export function setDemoSiteMute(siteId: string, minutes: number): string | null {
  const mutedUntil =
    minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
  demoMutedSites.set(siteId, mutedUntil);
  return mutedUntil;
}

export function getDemoIncidents(): DemoIncident[] {
  return demoIncidents;
}

export function getDemoSecurityEvents(): DemoSecurityEvent[] {
  return demoSecurityEvents;
}

export function updateDemoIncidentStatus(
  id: string,
  status: IncidentStatus
): DemoIncident | null {
  const target = demoIncidents.find((i) => i.id === id);
  if (!target) return null;
  target.status = status;
  target.resolved_at = status === "resolved" ? new Date().toISOString() : null;
  return target;
}

export function simulateDemoIncident(kind: "attack" | "downtime"): DemoIncident {
  const now = new Date().toISOString();
  const shortId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);

  if (kind === "downtime") {
    const inc: DemoIncident = {
      id: `inc_sim_${shortId}`,
      site_id: "nova-api",
      fingerprint: `sim-down:${shortId}`,
      category: "downtime",
      severity: "critical",
      source: "uptime-probe",
      status: "open",
      title: "Simulación: Caída de origen Cloudflare (522) en Nova Core API",
      description:
        "Timeout de conexión entre Cloudflare Edge y el origen serverless (evento simulado para demostración).",
      occurrences: 2,
      started_at: now,
      last_seen_at: now,
      resolved_at: null,
      metadata: {
        statusCode: 522,
        latencyMs: 10000,
        simulated: true,
      },
    };
    demoIncidents = [inc, ...demoIncidents.slice(0, 25)];
    return inc;
  }

  const inc: DemoIncident = {
    id: `inc_sim_${shortId}`,
    site_id: "nova-web",
    fingerprint: `sim-ddos:${shortId}`,
    category: "attack",
    severity: "critical",
    source: "cloudflare-waf",
    status: "open",
    title: "Simulación: Mitigación DDoS L7 activa en Nova Cloud",
    description:
      "Cloudflare mitigó una ráfaga simulada de 48 peticiones maliciosas hacia /api/graphql.",
    occurrences: 48,
    started_at: now,
    last_seen_at: now,
    resolved_at: null,
    metadata: {
      topIps: ["203.0.113.99", "198.51.100.55"],
      topPaths: ["/api/graphql", "/login"],
      actions: { block: 42, rate_limit: 6 },
      simulated: true,
    },
  };
  demoIncidents = [inc, ...demoIncidents.slice(0, 25)];

  demoSecurityEvents = [
    {
      id: `ev_sim_${shortId}`,
      site_id: "nova-web",
      occurred_at: now,
      source: "cloudflare-waf",
      action: "block",
      rule_id: "ddos-l7-sim",
      rule_source: "l7ddos",
      client_ip: "203.0.113.99",
      country: "FR",
      host: "nova-cloud.demo",
      path: "/api/graphql",
      method: "POST",
      user_agent: "SimBot/1.0",
    },
    ...demoSecurityEvents.slice(0, 40),
  ];

  return inc;
}

export function buildDemoOverview() {
  const activeIncidents = demoIncidents.filter((i) => i.status !== "resolved");
  const criticalIncidents = activeIncidents.filter((i) => i.severity === "critical").length;

  const sites = DEMO_SITES.map((site, idx) => {
    const siteOpen = activeIncidents.filter((i) => i.site_id === site.id);
    const hasDown = siteOpen.some((i) => i.category === "downtime" && i.severity === "critical");
    const hasAttack = siteOpen.some(
      (i) => i.category === "attack" && (i.severity === "high" || i.severity === "critical")
    );
    const hasLatency = siteOpen.some((i) => i.category === "downtime" && i.severity === "medium");

    let status: SiteOperationalStatus = "up";
    if (hasDown) status = "down";
    else if (hasAttack) status = "under_attack";
    else if (hasLatency) status = "degraded";

    const siteAllIncidents = demoIncidents.filter((i) => i.site_id === site.id);
    const rawMute = demoMutedSites.get(site.id) ?? null;
    const mutedUntil = rawMute && new Date(rawMute).getTime() > Date.now() ? rawMute : null;
    const nowMs = Date.now();
    const severityOrder: Record<IncidentSeverity, number> = {
      low: 1,
      medium: 2,
      high: 3,
      critical: 4,
    };

    const recentBars = Array.from({ length: 24 }).map((_, i) => {
      const wave = Math.round(Math.sin((i + idx * 3) * 0.65) * 35);
      const isLastFail = hasDown && i >= 22;
      const checkedAt = minutesAgo((24 - i) * 5);
      const checkMs = Date.parse(checkedAt);

      let matchedInc: DemoIncident | null = null;
      for (const inc of siteAllIncidents) {
        const startMs = Date.parse(inc.started_at);
        const endMs = inc.resolved_at ? Date.parse(inc.resolved_at) : nowMs;
        if (checkMs >= startMs - 150_000 && checkMs <= endMs + 150_000) {
          if (!matchedInc || severityOrder[inc.severity] > severityOrder[matchedInc.severity]) {
            matchedInc = inc;
          }
        }
      }

      const latencyMs = isLastFail ? 10000 : Math.max(70, site.baseLatencyMs + wave);
      let barStatus: "ok" | "degraded" | "outage" | "maintenance" = "ok";
      if (isLastFail) {
        barStatus = "outage";
      } else if (
        matchedInc &&
        (matchedInc.severity === "critical" || matchedInc.severity === "high")
      ) {
        barStatus = "outage";
      } else if (latencyMs > 2000 || matchedInc !== null) {
        barStatus = "degraded";
      } else if (mutedUntil) {
        barStatus = "maintenance";
      }

      return {
        checkedAt,
        ok: !isLastFail,
        latencyMs,
        statusCode: isLastFail ? 522 : 200,
        status: barStatus,
        incidentTitle: matchedInc?.title ?? null,
        incidentSeverity: matchedInc?.severity ?? null,
      };
    });

    const secEventsCount = demoSecurityEvents.filter((e) => e.site_id === site.id).length;

    return {
      id: site.id,
      name: site.name,
      domain: site.domain,
      allowedHosts: site.allowedHosts,
      checkUrl: site.checkUrl,
      status,
      mutedUntil,
      slaBudgetRemainingPct: hasDown ? 93 : 100,
      uptime24h: hasDown ? 98.4 : 99.96,
      avgLatencyMs: site.baseLatencyMs,
      lastLatencyMs: recentBars[recentBars.length - 1].latencyMs,
      lastStatusCode: recentBars[recentBars.length - 1].statusCode,
      lastCheckedAt: minutesAgo(1),
      securityScore: site.securityScore,
      openIncidentsCount: siteOpen.length,
      securityEvents24h: secEventsCount,
      hasCloudflareZone: true,
      hasVercelProject: true,
      lastVercelState: site.lastVercelState,
      recentBars,
    };
  });

  const avgUptime = Number(
    (sites.reduce((a, s) => a + (s.uptime24h ?? 100), 0) / sites.length).toFixed(2)
  );
  const avgLat = Math.round(
    sites.reduce((a, s) => a + (s.avgLatencyMs ?? 150), 0) / sites.length
  );

  return {
    isDemo: true,
    auth: {
      mode: "demo" as const,
      user: "visitante-demo",
    },
    integrations: {
      cloudflareConfigured: true,
      vercelConfigured: true,
      telegramConfigured: true,
      discordConfigured: true,
      ingestSecretsConfigured: true,
      cfAccessVerifiedConfigured: true,
    },
    kpis: {
      totalSites: sites.length,
      globalUptime24h: avgUptime,
      globalAvgLatencyMs: avgLat,
      openIncidents: activeIncidents.length,
      criticalIncidents,
      securityEvents24h: demoSecurityEvents.length,
      mttrMinutes30d: 15,
    },
    sites,
  };
}

export function buildDemoUptimeSeries(siteId?: string, hours = 24) {
  const targetSites =
    siteId && siteId !== "all" ? DEMO_SITES.filter((s) => s.id === siteId) : DEMO_SITES;
  const pointsPerSite = Math.min(28, Math.max(10, Math.round(hours * 1.1)));
  const stepMin = Math.max(5, Math.round((hours * 60) / pointsPerSite));

  const checks: Array<{
    site_id: string;
    checked_at: string;
    ok: number;
    status_code: number;
    latency_ms: number;
  }> = [];

  for (let i = pointsPerSite; i >= 1; i--) {
    for (const site of targetSites) {
      const jitter = Math.round(Math.sin(i * 0.7 + site.baseLatencyMs) * 42);
      checks.push({
        site_id: site.id,
        checked_at: minutesAgo(i * stepMin),
        ok: 1,
        status_code: 200,
        latency_ms: Math.max(65, site.baseLatencyMs + jitter),
      });
    }
  }

  return checks;
}

export function buildDemoAudienceAnalytics(siteId?: string, hours = 24) {
  const targetSites =
    siteId && siteId !== "all" ? DEMO_SITES.filter((s) => s.id === siteId) : DEMO_SITES;
  const siteScale = Math.max(0.28, targetSites.length / DEMO_SITES.length);
  const timeScale =
    hours <= 1 ? 0.08 : hours <= 24 ? 1 : hours <= 168 ? 5.4 : 18.5;
  const factor = siteScale * timeScale;

  const uniqueVisitors = Math.max(18, Math.round(1420 * factor));
  const totalPageviews = Math.max(34, Math.round(uniqueVisitors * 2.45));
  const activeVisitors5m = Math.max(3, Math.round(24 * siteScale));
  const pageviews5m = Math.max(5, Math.round(activeVisitors5m * 1.9));

  const bucketCount = hours <= 1 ? 12 : hours <= 24 ? 24 : hours <= 168 ? 14 : 30;
  const stepMs = (hours * 3600_000) / bucketCount;
  const nowMs = Date.now();

  const series = Array.from({ length: bucketCount }).map((_, idx) => {
    const wave = 0.65 + 0.35 * Math.sin((idx / bucketCount) * Math.PI * 2.2 + 0.8);
    const v = Math.max(2, Math.round((uniqueVisitors / bucketCount) * wave * 1.15));
    return {
      bucket: new Date(nowMs - (bucketCount - idx) * stepMs).toISOString(),
      visitors: v,
      pageviews: Math.round(v * 2.35),
    };
  });

  const scaleCount = (base: number) => Math.max(1, Math.round(base * factor));
  const primaryDomain = targetSites[0]?.domain ?? "nova-cloud.demo";

  return {
    windowHours: hours,
    realtime: {
      activeVisitors5m,
      pageviews5m,
      activePages: [
        { path: "/", visitors: Math.max(1, Math.round(activeVisitors5m * 0.38)) },
        { path: "/pricing", visitors: Math.max(1, Math.round(activeVisitors5m * 0.24)) },
        { path: "/docs/quickstart", visitors: Math.max(1, Math.round(activeVisitors5m * 0.18)) },
        { path: "/changelog", visitors: Math.max(1, Math.round(activeVisitors5m * 0.12)) },
        { path: "/login", visitors: Math.max(1, Math.round(activeVisitors5m * 0.08)) },
      ],
      recentArrivals: [
        {
          id: "an_demo_01",
          occurredAt: new Date(nowMs - 14_000).toISOString(),
          siteId: targetSites[0]?.id ?? "nova-web",
          host: primaryDomain,
          path: "/pricing",
          country: "MX",
          city: "Ciudad de México",
          region: "CDMX",
          referrerSource: "Google",
          deviceType: "desktop",
          browser: "Chrome",
          os: "macOS",
        },
        {
          id: "an_demo_02",
          occurredAt: new Date(nowMs - 38_000).toISOString(),
          siteId: targetSites[targetSites.length - 1]?.id ?? "nova-docs",
          host: targetSites[targetSites.length - 1]?.domain ?? primaryDomain,
          path: "/docs/quickstart",
          country: "ES",
          city: "Madrid",
          region: "Madrid",
          referrerSource: "GitHub",
          deviceType: "desktop",
          browser: "Firefox",
          os: "Linux",
        },
        {
          id: "an_demo_03",
          occurredAt: new Date(nowMs - 75_000).toISOString(),
          siteId: targetSites[0]?.id ?? "nova-web",
          host: primaryDomain,
          path: "/",
          country: "US",
          city: "Austin",
          region: "Texas",
          referrerSource: "X / Twitter",
          deviceType: "mobile",
          browser: "Safari",
          os: "iOS",
        },
        {
          id: "an_demo_04",
          occurredAt: new Date(nowMs - 118_000).toISOString(),
          siteId: targetSites[0]?.id ?? "nova-web",
          host: primaryDomain,
          path: "/changelog",
          country: "CO",
          city: "Bogotá",
          region: "Cundinamarca",
          referrerSource: "Directo",
          deviceType: "desktop",
          browser: "Chrome",
          os: "Windows",
        },
        {
          id: "an_demo_05",
          occurredAt: new Date(nowMs - 165_000).toISOString(),
          siteId: targetSites[0]?.id ?? "nova-web",
          host: primaryDomain,
          path: "/pricing",
          country: "AR",
          city: "Buenos Aires",
          region: "CABA",
          referrerSource: "LinkedIn",
          deviceType: "mobile",
          browser: "Chrome",
          os: "Android",
        },
        {
          id: "an_demo_06",
          occurredAt: new Date(nowMs - 220_000).toISOString(),
          siteId: targetSites[0]?.id ?? "nova-web",
          host: primaryDomain,
          path: "/docs/security",
          country: "MX",
          city: "Monterrey",
          region: "Nuevo León",
          referrerSource: "Hacker News",
          deviceType: "desktop",
          browser: "Edge",
          os: "Windows",
        },
      ],
    },
    kpis: {
      uniqueVisitors,
      totalPageviews,
      viewsPerVisitor: Number((totalPageviews / uniqueVisitors).toFixed(2)),
      bounceRatePct: 36,
    },
    edgeTraffic: {
      totalRequests: totalPageviews * 6,
      cachedRequests: Math.round(totalPageviews * 6 * 0.914),
      cacheHitRatioPct: 91.4,
      bandwidthBytes: totalPageviews * 148_000,
    },
    series,
    countries: [
      { country: "MX", visitors: scaleCount(480), pageviews: scaleCount(1190) },
      { country: "US", visitors: scaleCount(310), pageviews: scaleCount(760) },
      { country: "ES", visitors: scaleCount(215), pageviews: scaleCount(530) },
      { country: "CO", visitors: scaleCount(145), pageviews: scaleCount(340) },
      { country: "AR", visitors: scaleCount(118), pageviews: scaleCount(275) },
      { country: "CL", visitors: scaleCount(84), pageviews: scaleCount(190) },
      { country: "DE", visitors: scaleCount(68), pageviews: scaleCount(155) },
    ],
    cities: [
      { city: "Ciudad de México", country: "MX", region: "CDMX", visitors: scaleCount(295) },
      { city: "Madrid", country: "ES", region: "Madrid", visitors: scaleCount(142) },
      { city: "Monterrey", country: "MX", region: "Nuevo León", visitors: scaleCount(114) },
      { city: "Bogotá", country: "CO", region: "Cundinamarca", visitors: scaleCount(106) },
      { city: "Austin", country: "US", region: "Texas", visitors: scaleCount(92) },
      { city: "Buenos Aires", country: "AR", region: "CABA", visitors: scaleCount(88) },
    ],
    referrers: [
      { source: "Directo", visitors: scaleCount(540), pageviews: scaleCount(1310) },
      { source: "Google", visitors: scaleCount(410), pageviews: scaleCount(990) },
      { source: "GitHub", visitors: scaleCount(215), pageviews: scaleCount(580) },
      { source: "X / Twitter", visitors: scaleCount(140), pageviews: scaleCount(310) },
      { source: "LinkedIn", visitors: scaleCount(75), pageviews: scaleCount(165) },
      { source: "Hacker News", visitors: scaleCount(40), pageviews: scaleCount(125) },
    ],
    topPages: [
      { path: "/", host: primaryDomain, visitors: scaleCount(790), pageviews: scaleCount(1180) },
      { path: "/pricing", host: primaryDomain, visitors: scaleCount(420), pageviews: scaleCount(690) },
      { path: "/docs/quickstart", host: primaryDomain, visitors: scaleCount(310), pageviews: scaleCount(640) },
      { path: "/changelog", host: primaryDomain, visitors: scaleCount(195), pageviews: scaleCount(320) },
      { path: "/docs/security", host: primaryDomain, visitors: scaleCount(148), pageviews: scaleCount(270) },
      { path: "/login", host: primaryDomain, visitors: scaleCount(112), pageviews: scaleCount(190) },
    ],
    devices: [
      { device: "desktop", visitors: scaleCount(895) },
      { device: "mobile", visitors: scaleCount(465) },
      { device: "tablet", visitors: scaleCount(60) },
    ],
    browsers: [
      { browser: "Chrome", visitors: scaleCount(790) },
      { browser: "Safari", visitors: scaleCount(340) },
      { browser: "Firefox", visitors: scaleCount(155) },
      { browser: "Edge", visitors: scaleCount(105) },
      { browser: "Opera", visitors: scaleCount(30) },
    ],
    operatingSystems: [
      { os: "Windows", visitors: scaleCount(520) },
      { os: "macOS", visitors: scaleCount(395) },
      { os: "iOS", visitors: scaleCount(275) },
      { os: "Android", visitors: scaleCount(165) },
      { os: "Linux", visitors: scaleCount(65) },
    ],
  };
}

export function buildDemoSpeedInsights(
  siteId?: string,
  hours = 24,
  device: "all" | "desktop" | "mobile" = "all"
) {
  const isStore = siteId === "nova-store";
  const isMobile = device === "mobile";
  const isDesktop = device === "desktop";

  // Penalización realista en móvil y en tienda pesada
  const mult = (isMobile ? 1.32 : isDesktop ? 0.84 : 1) * (isStore ? 1.25 : 1);
  const sampleBase = hours <= 24 ? 1180 : hours <= 168 ? 6840 : 24900;
  const sampleCount = Math.round(
    sampleBase * (siteId && siteId !== "all" ? 0.3 : 1) * (device === "all" ? 1 : 0.52)
  );

  const lcpP75 = Math.round(1680 * mult);
  const fcpP75 = Math.round(980 * mult);
  const inpP75 = Math.round(118 * mult);
  const clsP75 = Number((0.042 * (isStore ? 1.7 : 1) * (isMobile ? 1.2 : 1)).toFixed(3));
  const ttfbP75 = Math.round(245 * mult);
  const loadP75 = Math.round(2150 * mult);

  const realExperienceScore = isStore
    ? isMobile
      ? 78
      : 86
    : isMobile
      ? 89
      : isDesktop
        ? 97
        : 94;

  const scoreRating =
    realExperienceScore >= 90
      ? ("good" as const)
      : realExperienceScore >= 50
        ? ("needs-improvement" as const)
        : ("poor" as const);

  const bucketCount = hours <= 24 ? 24 : hours <= 168 ? 14 : 30;
  const stepMs = (hours * 3600_000) / bucketCount;
  const nowMs = Date.now();

  const series = Array.from({ length: bucketCount }).map((_, idx) => {
    const wave = Math.sin(idx * 0.55) * 0.08;
    const bucketRes = Math.max(
      55,
      Math.min(99, Math.round(realExperienceScore - wave * 25))
    );
    return {
      bucket: new Date(nowMs - (bucketCount - idx) * stepMs).toISOString(),
      samples: Math.max(8, Math.round(sampleCount / bucketCount)),
      resScore: bucketRes,
      lcpP75: Math.round(lcpP75 * (1 + wave)),
      fcpP75: Math.round(fcpP75 * (1 + wave * 0.8)),
      inpP75: Math.round(inpP75 * (1 + wave * 0.9)),
      ttfbP75: Math.round(ttfbP75 * (1 + wave * 0.7)),
    };
  });

  const primaryDomain =
    (siteId && siteId !== "all"
      ? DEMO_SITES.find((s) => s.id === siteId)?.domain
      : undefined) ?? "nova-cloud.demo";

  return {
    windowHours: hours,
    deviceFilter: device,
    sampleCount,
    realExperienceScore,
    scoreRating,
    metrics: {
      lcp: {
        p50: Math.round(lcpP75 * 0.76),
        p75: lcpP75,
        p95: Math.round(lcpP75 * 1.48),
        samples: sampleCount,
        rating: lcpP75 <= 2500 ? "good" : lcpP75 <= 4000 ? "needs-improvement" : "poor",
        goodPct: isMobile ? 84 : 93,
        needsImprovementPct: isMobile ? 12 : 5,
        poorPct: isMobile ? 4 : 2,
      },
      inp: {
        p50: Math.round(inpP75 * 0.68),
        p75: inpP75,
        p95: Math.round(inpP75 * 1.65),
        samples: Math.round(sampleCount * 0.78),
        rating: inpP75 <= 200 ? "good" : inpP75 <= 500 ? "needs-improvement" : "poor",
        goodPct: isMobile ? 87 : 95,
        needsImprovementPct: isMobile ? 10 : 4,
        poorPct: isMobile ? 3 : 1,
      },
      cls: {
        p50: Number((clsP75 * 0.5).toFixed(3)),
        p75: clsP75,
        p95: Number((clsP75 * 1.9).toFixed(3)),
        samples: sampleCount,
        rating: clsP75 <= 0.1 ? "good" : clsP75 <= 0.25 ? "needs-improvement" : "poor",
        goodPct: isStore ? 82 : 96,
        needsImprovementPct: isStore ? 13 : 3,
        poorPct: isStore ? 5 : 1,
      },
      fcp: {
        p50: Math.round(fcpP75 * 0.74),
        p75: fcpP75,
        p95: Math.round(fcpP75 * 1.45),
        samples: sampleCount,
        rating: fcpP75 <= 1800 ? "good" : fcpP75 <= 3000 ? "needs-improvement" : "poor",
        goodPct: 92,
        needsImprovementPct: 6,
        poorPct: 2,
      },
      ttfb: {
        p50: Math.round(ttfbP75 * 0.72),
        p75: ttfbP75,
        p95: Math.round(ttfbP75 * 1.6),
        samples: sampleCount,
        rating: ttfbP75 <= 800 ? "good" : ttfbP75 <= 1800 ? "needs-improvement" : "poor",
        goodPct: 95,
        needsImprovementPct: 4,
        poorPct: 1,
      },
      load: {
        p50: Math.round(loadP75 * 0.78),
        p75: loadP75,
        p95: Math.round(loadP75 * 1.5),
        samples: sampleCount,
        rating: loadP75 <= 2800 ? "good" : loadP75 <= 5000 ? "needs-improvement" : "poor",
        goodPct: isMobile ? 81 : 91,
        needsImprovementPct: isMobile ? 14 : 7,
        poorPct: 5,
      },
    },
    series,
    routes: [
      {
        path: "/",
        host: primaryDomain,
        samples: Math.round(sampleCount * 0.34),
        resScore: Math.min(99, realExperienceScore + 3),
        rating: "good" as const,
        lcpP75: Math.round(lcpP75 * 0.86),
        inpP75: Math.round(inpP75 * 0.85),
        clsP75: 0.024,
        fcpP75: Math.round(fcpP75 * 0.84),
        ttfbP75: Math.round(ttfbP75 * 0.88),
      },
      {
        path: "/docs/quickstart",
        host: primaryDomain,
        samples: Math.round(sampleCount * 0.22),
        resScore: 98,
        rating: "good" as const,
        lcpP75: Math.round(lcpP75 * 0.72),
        inpP75: 68,
        clsP75: 0.011,
        fcpP75: Math.round(fcpP75 * 0.75),
        ttfbP75: Math.round(ttfbP75 * 0.74),
      },
      {
        path: "/pricing",
        host: primaryDomain,
        samples: Math.round(sampleCount * 0.19),
        resScore: Math.min(97, realExperienceScore),
        rating: realExperienceScore >= 90 ? ("good" as const) : ("needs-improvement" as const),
        lcpP75,
        inpP75,
        clsP75,
        fcpP75,
        ttfbP75,
      },
      {
        path: "/checkout",
        host: "store.nova-cloud.demo",
        samples: Math.round(sampleCount * 0.14),
        resScore: isMobile ? 71 : 79,
        rating: "needs-improvement" as const,
        lcpP75: Math.round(lcpP75 * 1.55),
        inpP75: Math.round(inpP75 * 1.75),
        clsP75: 0.138,
        fcpP75: Math.round(fcpP75 * 1.38),
        ttfbP75: Math.round(ttfbP75 * 1.42),
      },
      {
        path: "/changelog",
        host: primaryDomain,
        samples: Math.round(sampleCount * 0.11),
        resScore: 95,
        rating: "good" as const,
        lcpP75: Math.round(lcpP75 * 0.88),
        inpP75: 84,
        clsP75: 0.018,
        fcpP75: Math.round(fcpP75 * 0.86),
        ttfbP75: Math.round(ttfbP75 * 0.82),
      },
    ],
    countries: [
      { country: "MX", samples: Math.round(sampleCount * 0.36), resScore: 95, lcpP75: Math.round(lcpP75 * 0.92), ttfbP75: Math.round(ttfbP75 * 0.88) },
      { country: "US", samples: Math.round(sampleCount * 0.24), resScore: 97, lcpP75: Math.round(lcpP75 * 0.84), ttfbP75: Math.round(ttfbP75 * 0.76) },
      { country: "ES", samples: Math.round(sampleCount * 0.16), resScore: 92, lcpP75: Math.round(lcpP75 * 1.04), ttfbP75: Math.round(ttfbP75 * 1.12) },
      { country: "CO", samples: Math.round(sampleCount * 0.11), resScore: 90, lcpP75: Math.round(lcpP75 * 1.1), ttfbP75: Math.round(ttfbP75 * 1.18) },
      { country: "AR", samples: Math.round(sampleCount * 0.08), resScore: 88, lcpP75: Math.round(lcpP75 * 1.18), ttfbP75: Math.round(ttfbP75 * 1.28) },
    ],
  };
}
