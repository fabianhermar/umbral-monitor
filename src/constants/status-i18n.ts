/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/constants/status-i18n.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import type {
  PublicComponentStatus,
  PublicDailyBar,
  PublicIncidentImpact,
  PublicIncidentStatus,
} from "../types/status.types";

export type StatusLang = "es" | "en";

const STORAGE_LANG_KEY = "umbral_status_lang";

export function detectInitialStatusLang(): StatusLang {
  if (typeof window === "undefined") return "es";
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("lang")?.toLowerCase();
  if (fromQuery === "en" || fromQuery === "es") return fromQuery;

  try {
    const stored = window.localStorage.getItem(STORAGE_LANG_KEY);
    if (stored === "en" || stored === "es") return stored;
  } catch {
    // ignore storage errors
  }

  const nav = (window.navigator.language || "es").toLowerCase();
  return nav.startsWith("en") ? "en" : "es";
}

export function persistStatusLang(lang: StatusLang): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_LANG_KEY, lang);
  } catch {
    // ignore
  }
}

export interface StatusDictionary {
  locale: string;
  defaultTitle: string;
  defaultSubtitle: string;
  mainSite: string;
  subscribeApi: string;
  autoRefreshTitle: (seconds: number) => string;
  switchToLight: string;
  switchToDark: string;
  loadError: string;
  realtimeStatus: string;
  lastChecked: string;
  kpiUptime90d: string;
  kpiOperational: string;
  kpiAvgLatency: string;
  kpiActiveIncidents: string;
  overallBanner: Record<PublicComponentStatus, string>;
  componentStatus: Record<PublicComponentStatus, string>;
  incidentStatus: Record<PublicIncidentStatus, string>;
  impact: Record<PublicIncidentImpact, string>;
  activeIncidentsHeading: (count: number) => string;
  scheduledMaintenanceHeading: string;
  maintenanceInProgress: string;
  maintenanceScheduled: string;
  maintenanceStart: string;
  maintenanceEnd: string;
  servicesHeading: string;
  servicesSubheading: string;
  searchPlaceholder: string;
  allFilter: (count: number) => string;
  noSearchResults: (query: string) => string;
  uptimeBar: {
    ariaLabel: string;
    noData: string;
    statusLabels: Record<PublicDailyBar["status"], string>;
    failedChecks: (failed: number, total: number) => string;
    incidentsOnDay: (count: number) => string;
    daysAgo90: string;
    daysAgo60: string;
    daysAgo30: string;
    uptimeSummary: (pct: string) => string;
    activeMonitoring: string;
    today: string;
  };
  latencyChart: {
    title: string;
    subtitle: string;
    currentAvg: (ms: number) => string;
    filterAria: string;
    allServices: string;
    hours24: string;
    days7: string;
    loading: string;
    empty: string;
    avgSeries: string;
    p95Series: string;
  };
  history: {
    heading: string;
    subheading: string;
    showAll14: string;
    onlyIncidentDays: string;
    empty: string;
    noIncidentsDay: string;
  };
  footer: {
    rss: string;
    jsonApi: string;
    svgBadge: string;
    timezone: string;
    monitoredWith: string;
  };
  subscribeModal: {
    title: string;
    description: string;
    rssTitle: string;
    jsonTitle: string;
    badgeTitle: string;
    badgePreviewAlt: string;
    badgeHint: string;
    badgeThemeDark: string;
    badgeThemeLight: string;
    copy: string;
    copied: string;
  };
}

export const STATUS_I18N: Record<StatusLang, StatusDictionary> = {
  es: {
    locale: "es-MX",
    defaultTitle: "Estado del Sistema",
    defaultSubtitle: "Disponibilidad en tiempo real de plataformas web, APIs y herramientas",
    mainSite: "Sitio principal",
    subscribeApi: "Suscribirse / API",
    autoRefreshTitle: (s) => `Actualización automática en ${s}s`,
    switchToLight: "Cambiar a tema claro",
    switchToDark: "Cambiar a tema oscuro",
    loadError: "No se pudo consultar el estado del sistema.",
    realtimeStatus: "Estado en tiempo real",
    lastChecked: "Última verificación",
    kpiUptime90d: "Disponibilidad (90 días)",
    kpiOperational: "Servicios operativos",
    kpiAvgLatency: "Latencia media global",
    kpiActiveIncidents: "Incidencias activas",
    overallBanner: {
      operational: "Todos los sistemas operativos",
      under_maintenance: "Mantenimiento programado en curso",
      degraded_performance: "Rendimiento degradado en algunos servicios",
      partial_outage: "Interrupción parcial del servicio",
      major_outage: "Interrupción mayor detectada",
    },
    componentStatus: {
      operational: "Operativo",
      under_maintenance: "Mantenimiento",
      degraded_performance: "Rendimiento degradado",
      partial_outage: "Interrupción parcial",
      major_outage: "Interrupción mayor",
    },
    incidentStatus: {
      investigating: "Investigando",
      identified: "Identificado",
      monitoring: "Monitoreando",
      resolved: "Resuelto",
    },
    impact: {
      none: "Informativo",
      minor: "Impacto menor",
      major: "Impacto mayor",
      critical: "Impacto crítico",
    },
    activeIncidentsHeading: (n) => `Incidencias activas (${n})`,
    scheduledMaintenanceHeading: "Mantenimiento programado",
    maintenanceInProgress: "En curso",
    maintenanceScheduled: "Programado",
    maintenanceStart: "Inicio",
    maintenanceEnd: "Fin",
    servicesHeading: "Servicios, APIs y herramientas",
    servicesSubheading:
      "Disponibilidad verificada cada minuto · Pasa el cursor sobre cualquier barra para ver el detalle diario",
    searchPlaceholder: "Buscar web, API, herramienta…",
    allFilter: (n) => `Todos (${n})`,
    noSearchResults: (q) => `No se encontraron servicios que coincidan con “${q}”.`,
    uptimeBar: {
      ariaLabel: "Historial de disponibilidad de 90 días",
      noData: "sin datos",
      statusLabels: {
        operational: "Operativo",
        degraded: "Rendimiento degradado",
        outage: "Interrupción detectada",
        maintenance: "Mantenimiento programado",
        no_data: "Sin registros",
      },
      failedChecks: (f, t) => `${f} chequeo(s) fallido(s) de ${t}`,
      incidentsOnDay: (n) => `${n} incidencia${n === 1 ? "" : "s"} registrada${n === 1 ? "" : "s"}`,
      daysAgo90: "Hace 90 días",
      daysAgo60: "Hace 60 días",
      daysAgo30: "Hace 30 días",
      uptimeSummary: (pct) => `${pct}% disponibilidad`,
      activeMonitoring: "Monitoreo activo",
      today: "Hoy",
    },
    latencyChart: {
      title: "Métricas del sistema · Tiempo de respuesta",
      subtitle: "Latencia HTTPS promedio y pico (P95) medida desde la red perimetral",
      currentAvg: (ms) => `Media actual: ${ms} ms`,
      filterAria: "Filtrar componente",
      allServices: "Todos los servicios",
      hours24: "24h",
      days7: "7 días",
      loading: "Cargando serie de latencia…",
      empty: "Aún no hay suficientes muestras de latencia en esta ventana.",
      avgSeries: "Promedio",
      p95Series: "Pico P95",
    },
    history: {
      heading: "Historial de incidencias",
      subheading: "Registro público de eventos resueltos en los últimos 14 días",
      showAll14: "Mostrar los 14 días",
      onlyIncidentDays: "Solo días con incidencias",
      empty: "No se registraron incidencias públicas en los últimos 14 días.",
      noIncidentsDay: "Sin incidencias reportadas.",
    },
    footer: {
      rss: "Feed RSS",
      jsonApi: "API JSON",
      svgBadge: "Insignia SVG",
      timezone: "Zona horaria",
      monitoredWith: "Monitoreado con UMBRAL",
    },
    subscribeModal: {
      title: "Suscribirse e integrar estado",
      description:
        "Conecta este panel público con lectores RSS, Slack, Discord, automatizaciones o incrusta la insignia de estado en vivo en tu sitio web o documentación.",
      rssTitle: "Feed RSS 2.0 (Incidencias y Mantenimientos)",
      jsonTitle: "API JSON Pública (Sin autenticación)",
      badgeTitle: "Insignia SVG en vivo (Markdown / README)",
      badgePreviewAlt: "Insignia de estado en vivo",
      badgeHint: "Se actualiza automáticamente cada 60s",
      badgeThemeDark: "Oscura",
      badgeThemeLight: "Clara",
      copy: "Copiar",
      copied: "Copiado",
    },
  },
  en: {
    locale: "en-US",
    defaultTitle: "System Status",
    defaultSubtitle: "Real-time availability of websites, APIs, and online tools",
    mainSite: "Main website",
    subscribeApi: "Subscribe / API",
    autoRefreshTitle: (s) => `Auto-refresh in ${s}s`,
    switchToLight: "Switch to light theme",
    switchToDark: "Switch to dark theme",
    loadError: "Could not load system status.",
    realtimeStatus: "Real-time status",
    lastChecked: "Last checked",
    kpiUptime90d: "Uptime (90 days)",
    kpiOperational: "Operational services",
    kpiAvgLatency: "Global avg latency",
    kpiActiveIncidents: "Active incidents",
    overallBanner: {
      operational: "All Systems Operational",
      under_maintenance: "Scheduled Maintenance in Progress",
      degraded_performance: "Degraded Performance on Some Services",
      partial_outage: "Partial Service Outage",
      major_outage: "Major Outage Detected",
    },
    componentStatus: {
      operational: "Operational",
      under_maintenance: "Maintenance",
      degraded_performance: "Degraded Performance",
      partial_outage: "Partial Outage",
      major_outage: "Major Outage",
    },
    incidentStatus: {
      investigating: "Investigating",
      identified: "Identified",
      monitoring: "Monitoring",
      resolved: "Resolved",
    },
    impact: {
      none: "Informational",
      minor: "Minor impact",
      major: "Major impact",
      critical: "Critical impact",
    },
    activeIncidentsHeading: (n) => `Active Incidents (${n})`,
    scheduledMaintenanceHeading: "Scheduled Maintenance",
    maintenanceInProgress: "In progress",
    maintenanceScheduled: "Scheduled",
    maintenanceStart: "Starts",
    maintenanceEnd: "Ends",
    servicesHeading: "Services, APIs & Tools",
    servicesSubheading:
      "Availability checked every minute · Hover over any bar to inspect daily details",
    searchPlaceholder: "Search website, API, tool…",
    allFilter: (n) => `All (${n})`,
    noSearchResults: (q) => `No services found matching “${q}”.`,
    uptimeBar: {
      ariaLabel: "90-day uptime history",
      noData: "no data",
      statusLabels: {
        operational: "Operational",
        degraded: "Degraded performance",
        outage: "Outage detected",
        maintenance: "Scheduled maintenance",
        no_data: "No records",
      },
      failedChecks: (f, t) => `${f} failed check(s) out of ${t}`,
      incidentsOnDay: (n) => `${n} incident${n === 1 ? "" : "s"} recorded`,
      daysAgo90: "90 days ago",
      daysAgo60: "60 days ago",
      daysAgo30: "30 days ago",
      uptimeSummary: (pct) => `${pct}% uptime`,
      activeMonitoring: "Monitoring active",
      today: "Today",
    },
    latencyChart: {
      title: "System Metrics · Response Time",
      subtitle: "Average and peak (P95) HTTPS latency measured from the edge network",
      currentAvg: (ms) => `Current avg: ${ms} ms`,
      filterAria: "Filter component",
      allServices: "All services",
      hours24: "24h",
      days7: "7 days",
      loading: "Loading latency series…",
      empty: "Not enough latency samples in this window yet.",
      avgSeries: "Average",
      p95Series: "P95 Peak",
    },
    history: {
      heading: "Past Incidents",
      subheading: "Public log of resolved events over the last 14 days",
      showAll14: "Show all 14 days",
      onlyIncidentDays: "Only days with incidents",
      empty: "No public incidents were recorded in the last 14 days.",
      noIncidentsDay: "No incidents reported.",
    },
    footer: {
      rss: "RSS Feed",
      jsonApi: "JSON API",
      svgBadge: "SVG Badge",
      timezone: "Timezone",
      monitoredWith: "Monitored with UMBRAL",
    },
    subscribeModal: {
      title: "Subscribe & Integrate Status",
      description:
        "Connect this public status page with RSS readers, Slack, Discord, automations, or embed the live status badge in your website or documentation.",
      rssTitle: "RSS 2.0 Feed (Incidents & Maintenances)",
      jsonTitle: "Public JSON API (No authentication)",
      badgeTitle: "Live SVG Badge (Markdown / README)",
      badgePreviewAlt: "Live status badge",
      badgeHint: "Updates automatically every 60s",
      badgeThemeDark: "Dark",
      badgeThemeLight: "Light",
      copy: "Copy",
      copied: "Copied",
    },
  },
};

const GROUP_TRANSLATIONS_EN: Record<string, string> = {
  "Servicios Principales": "Core Services",
  "Sitio Web y Frontend": "Website & Frontend",
  "Aplicación y Herramientas": "Applications & Tools",
  "API y Servicios Core": "API & Core Services",
  "Herramientas y Plataforma": "Tools & Platform",
  Infraestructura: "Infrastructure",
  "Aplicaciones y Suites": "Applications & Suites",
  "Herramientas y Librerías": "Developer Tools & Libraries",
  "Sitios Web y Marca": "Websites & Brand",
  "Sitios de Clientes": "Client Websites",
};

const DESCRIPTION_TRANSLATIONS_EN: Record<string, string> = {
  "Estudio creativo y aplicación web principal de edición y procesamiento.":
    "Main creative studio and web application for editing and processing.",
  "Suite abierta de productividad: documentos, hojas de cálculo y presentaciones.":
    "Open productivity suite: documents, spreadsheets, and presentations.",
  "Catálogo de componentes Tailwind CSS v4, CSS puro, plantillas, íconos y documentación.":
    "Tailwind CSS v4 and pure CSS component catalog, templates, icons, and docs.",
  "Portal oficial de Boxode, blog técnico y recursos de la organización.":
    "Official Boxode portal, technical blog, and organization resources.",
  "Portafolio profesional, blog y escaparate de proyectos web fullstack.":
    "Professional portfolio, blog, and fullstack web project showcase.",
  "Sitio web comercial y portal de clientes de Carnicería San Miguel.":
    "Commercial website and customer portal for Carnicería San Miguel.",
  "Plataforma principal de Looma": "Main Looma platform",
};

export function translateGroupName(name: string, lang: StatusLang): string {
  if (lang === "es") return name;
  return GROUP_TRANSLATIONS_EN[name] ?? name;
}

export function translateDefaultDescription(
  description: string,
  domain: string,
  lang: StatusLang
): string {
  if (lang === "es") return description;
  if (DESCRIPTION_TRANSLATIONS_EN[description]) {
    return DESCRIPTION_TRANSLATIONS_EN[description];
  }
  if (description === `Disponibilidad y respuesta HTTPS de ${domain}`) {
    return `HTTPS availability and response time for ${domain}`;
  }
  if (description === `Servicio operativo en ${domain}`) {
    return `Operational service on ${domain}`;
  }
  return description;
}

export function translatePageHeader(
  title: string,
  subtitle: string,
  lang: StatusLang
): { title: string; subtitle: string } {
  const dict = STATUS_I18N[lang];
  if (lang === "es") return { title, subtitle };
  return {
    title: title === "Estado del Sistema" ? dict.defaultTitle : title,
    subtitle:
      subtitle === "Disponibilidad en tiempo real de plataformas web, APIs y herramientas" ||
      subtitle === "Estado público en tiempo real de sitios web, API REST y herramientas"
        ? dict.defaultSubtitle
        : subtitle,
  };
}

export function translateIncidentTitle(title: string, lang: StatusLang): string {
  if (lang === "es") return title;
  const latencyMatch = title.match(/^Latencia elevada detectada en (.+)$/);
  if (latencyMatch) {
    return `Elevated latency detected on ${latencyMatch[1]}`;
  }
  const outageMatch = title.match(/^Interrupción de disponibilidad en (.+)$/);
  if (outageMatch) {
    return `Service availability disruption on ${outageMatch[1]}`;
  }
  return title;
}

export function translateIncidentMessage(message: string, lang: StatusLang): string {
  if (lang === "es") return message;
  const recoveredMatch = message.match(
    /^El monitoreo automatizado confirmó la recuperación normal del servicio (.+)\.$/
  );
  if (recoveredMatch) {
    return `Automated monitoring confirmed normal recovery of ${recoveredMatch[1]}.`;
  }
  const detectedMatch = message.match(
    /^Nuestro sistema de monitoreo detectó una anomalía de disponibilidad o respuesta en (.+)\.$/
  );
  if (detectedMatch) {
    return `Our monitoring system detected an availability or response anomaly on ${detectedMatch[1]}.`;
  }
  return message;
}
