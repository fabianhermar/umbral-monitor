/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/App.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Componente raíz de UMBRAL (`App`).
 * Orquesta la arquitectura visual de barra lateral + cabecera fija + paleta
 * de comandos (`Ctrl/⌘ + K`), vistas operativas y paneles deslizantes.
 */

import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Gauge,
  Globe,
  LayoutGrid,
  Moon,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Stethoscope,
  Sun,
  Users,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { AudiencePulse } from "./components/audience/AudiencePulse";
import { DemoShowcaseBar } from "./components/demo/DemoShowcaseBar";
import { IncidentDrawer } from "./components/incidents/IncidentDrawer";
import { IncidentLedger } from "./components/incidents/IncidentLedger";
import { AuthGate } from "./components/layout/AuthGate";
import { CommandPalette, type CommandItem } from "./components/layout/CommandPalette";
import { Sidebar } from "./components/layout/Sidebar";
import { Toast } from "./components/layout/Toast";
import { TopBar } from "./components/layout/TopBar";
import { GlossaryDrawer } from "./components/modals/GlossaryDrawer";
import { PublicStatusAdminModal } from "./components/modals/PublicStatusAdminModal";
import { SetupModal } from "./components/modals/SetupModal";
import { SiteDiagnosticsDrawer } from "./components/modals/SiteDiagnosticsDrawer";
import { DomainMonoliths } from "./components/overview/DomainMonoliths";
import { OverviewKpis } from "./components/overview/OverviewKpis";
import { PerimeterRadar } from "./components/overview/PerimeterRadar";
import { PerimeterIntel } from "./components/perimeter/PerimeterIntel";
import { TelemetryWave } from "./components/telemetry/TelemetryWave";
import { Skeleton } from "./components/ui/primitives";
import { SpeedInsightsView } from "./components/vitals/SpeedInsightsView";
import { useDashboardData } from "./hooks/useDashboardData";
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useTheme } from "./hooks/useTheme";
import type { NavSection, SiteSummary } from "./types/dashboard.types";

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  pulse: {
    title: "Resumen operativo",
    subtitle: "Disponibilidad, salud perimetral e incidencias en tiempo real",
  },
  audience: {
    title: "Audiencia en tiempo real",
    subtitle: "Visitantes únicos reales, países, fuentes y tráfico Edge sin cookies",
  },
  vitals: {
    title: "Speed Insights",
    subtitle: "Core Web Vitals reales (RES, LCP, INP, CLS, FCP y TTFB) en percentil P75",
  },
  incidents: {
    title: "Libro de incidencias",
    subtitle: "Flujo deduplicado, notas post-mortem y resolución masiva",
  },
  perimeter: {
    title: "Inteligencia de perímetro",
    subtitle: "Mitigaciones WAF, IPs bloqueadas, retos y rutas objetivo",
  },
  telemetry: {
    title: "Telemetría de respuesta",
    subtitle: "Percentiles P50 / P95 y latencia histórica desde Cloudflare Edge",
  },
};

export function App() {
  const { theme, toggleTheme } = useTheme();
  const data = useDashboardData();

  const [section, setSection] = useState<NavSection>("pulse");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [inspectedSite, setInspectedSite] = useState<SiteSummary | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [publicStatusOpen, setPublicStatusOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  const closeOverlays = useCallback(() => {
    setCommandOpen(false);
    setMobileNavOpen(false);
    setSelectedIncidentId(null);
    setInspectedSite(null);
    setSetupOpen(false);
    setPublicStatusOpen(false);
    setGlossaryOpen(false);
  }, []);

  const toggleGlossary = useCallback(() => {
    setGlossaryOpen((v) => !v);
  }, []);

  const toggleCommandPalette = useCallback(() => {
    setCommandOpen((v) => !v);
  }, []);

  useKeyboardShortcuts({
    onEscape: closeOverlays,
    onToggleGlossary: toggleGlossary,
    onRefresh: data.refresh,
    onToggleCommandPalette: toggleCommandPalette,
  });

  const navigateTo = useCallback((next: NavSection) => {
    setSection(next);
    setMobileNavOpen(false);
  }, []);

  const selectSite = useCallback(
    (siteId: string) => {
      data.setSelectedSiteId(siteId);
      setMobileNavOpen(false);
    },
    [data]
  );

  const selectedIncident = useMemo(
    () => data.incidents.find((i) => i.id === selectedIncidentId) ?? null,
    [data.incidents, selectedIncidentId]
  );

  const scopedSite = useMemo(
    () =>
      data.selectedSiteId !== "all"
        ? data.overview?.sites.find((s) => s.id === data.selectedSiteId) ?? null
        : null,
    [data.overview, data.selectedSiteId]
  );

  const commands = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: "nav-pulse",
        group: "Navegación",
        label: "Ir a Resumen operativo",
        icon: LayoutGrid,
        run: () => navigateTo("pulse"),
      },
      {
        id: "nav-audience",
        group: "Navegación",
        label: "Ir a Audiencia en tiempo real",
        hint:
          (data.audience?.realtime.activeVisitors5m ?? 0) > 0
            ? `${data.audience?.realtime.activeVisitors5m} en línea`
            : undefined,
        icon: Users,
        run: () => navigateTo("audience"),
      },
      {
        id: "nav-vitals",
        group: "Navegación",
        label: "Ir a Speed Insights (Core Web Vitals)",
        hint:
          data.speedInsights?.realExperienceScore !== null &&
          data.speedInsights?.realExperienceScore !== undefined
            ? `RES ${data.speedInsights.realExperienceScore}/100`
            : undefined,
        icon: Gauge,
        run: () => navigateTo("vitals"),
      },
      {
        id: "nav-incidents",
        group: "Navegación",
        label: "Ir a Libro de incidencias",
        hint:
          (data.overview?.kpis.openIncidents ?? 0) > 0
            ? `${data.overview?.kpis.openIncidents} abierta(s)`
            : undefined,
        icon: AlertTriangle,
        run: () => navigateTo("incidents"),
      },
      {
        id: "nav-perimeter",
        group: "Navegación",
        label: "Ir a Inteligencia de perímetro",
        icon: ShieldAlert,
        run: () => navigateTo("perimeter"),
      },
      {
        id: "nav-telemetry",
        group: "Navegación",
        label: "Ir a Telemetría de respuesta",
        icon: Activity,
        run: () => navigateTo("telemetry"),
      },
      {
        id: "act-scan",
        group: "Acciones",
        label: "Ejecutar escaneo manual ahora",
        hint: "POST /checks/run",
        icon: Play,
        run: () => void data.runManualScan(),
      },
      {
        id: "act-refresh",
        group: "Acciones",
        label: "Refrescar datos del observatorio",
        hint: "R",
        icon: RefreshCw,
        run: () => data.refresh(),
      },
      {
        id: "act-theme",
        group: "Preferencias",
        label: theme === "obsidian" ? "Cambiar a tema claro" : "Cambiar a tema oscuro",
        icon: theme === "obsidian" ? Sun : Moon,
        run: () => toggleTheme(),
      },
      {
        id: "act-public-status",
        group: "Preferencias",
        label: "Gestionar / abrir página pública de estado",
        hint: "/status",
        icon: Radio,
        run: () => setPublicStatusOpen(true),
      },
      {
        id: "act-setup",
        group: "Preferencias",
        label: "Abrir integraciones y SDK",
        icon: SlidersHorizontal,
        run: () => setSetupOpen(true),
      },
      {
        id: "act-glossary",
        group: "Preferencias",
        label: "Abrir guía de métricas",
        hint: "?",
        icon: BookOpen,
        run: () => setGlossaryOpen(true),
      },
      {
        id: "site-all",
        group: "Alcance por sitio",
        label: "Mostrar todos los sitios",
        icon: Globe,
        run: () => selectSite("all"),
      },
    ];

    for (const site of data.overview?.sites ?? []) {
      base.push({
        id: `site-filter-${site.id}`,
        group: "Alcance por sitio",
        label: `Filtrar por ${site.domain}`,
        hint: site.name,
        icon: Globe,
        run: () => selectSite(site.id),
      });
      base.push({
        id: `site-diag-${site.id}`,
        group: "Diagnóstico en vivo",
        label: `Inspeccionar DNS y cabeceras de ${site.domain}`,
        icon: Stethoscope,
        run: () => setInspectedSite(site),
      });
    }

    return base;
  }, [data, navigateTo, selectSite, theme, toggleTheme]);

  if (data.authRequired) {
    return (
      <AuthGate
        errorMessage={data.errorMessage}
        onSubmitKey={data.loginWithApiKey}
      />
    );
  }

  const currentMeta = SECTION_META[section];
  const headerSubtitle = scopedSite
    ? `${scopedSite.domain} · ${currentMeta.subtitle}`
    : currentMeta.subtitle;

  return (
    <div className="min-h-screen bg-canvas text-ink lg:pl-60">
      <Sidebar
        active={section}
        onNavigate={navigateTo}
        sites={data.overview?.sites ?? []}
        selectedSiteId={data.selectedSiteId}
        onSelectSite={selectSite}
        openIncidentsCount={data.overview?.kpis.openIncidents ?? 0}
        activeVisitorsCount={data.audience?.realtime.activeVisitors5m ?? 0}
        resScore={data.speedInsights?.realExperienceScore ?? null}
        healthStatus={data.healthStatus}
        authMode={data.overview?.auth.mode}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenSetup={() => setSetupOpen(true)}
        onOpenPublicStatus={() => setPublicStatusOpen(true)}
        onOpenGlossary={() => setGlossaryOpen(true)}
        onLogout={data.logoutApiKey}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <TopBar
        title={currentMeta.title}
        subtitle={headerSubtitle}
        onOpenMobileNav={() => setMobileNavOpen(true)}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onRefresh={data.refresh}
        onRunScan={() => void data.runManualScan()}
        isRefreshing={data.refreshing}
        isRunningScan={data.runningChecks}
      />

      <main className="mx-auto max-w-[1380px] space-y-5 px-4 py-6 sm:px-6">
        {data.errorMessage && (
          <div className="flex items-start gap-2.5 rounded-xl border border-crit/30 bg-crit/10 px-4 py-3 text-xs text-crit">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{data.errorMessage}</span>
          </div>
        )}

        {data.loading || !data.overview ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </div>
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <Skeleton className="h-80 xl:col-span-8" />
              <Skeleton className="h-80 xl:col-span-4" />
            </div>
          </div>
        ) : (
          <>
            {data.overview.isDemo && (
              <DemoShowcaseBar onRefreshDashboard={data.refresh} />
            )}

            {section === "pulse" && (
              <div className="animate-rise space-y-5">
                <OverviewKpis
                  overview={data.overview}
                  selectedSiteId={data.selectedSiteId}
                  uptimeChecks={data.uptimeChecks}
                />

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
                  <div className="xl:col-span-8">
                    <DomainMonoliths
                      sites={data.overview.sites}
                      selectedSiteId={data.selectedSiteId}
                      onSelectSite={data.setSelectedSiteId}
                      onInspectSite={setInspectedSite}
                      onToggleMuteSite={(s) => void data.toggleSiteMute(s)}
                    />
                  </div>
                  <div className="xl:col-span-4">
                    <PerimeterRadar overview={data.overview} incidents={data.incidents} />
                  </div>
                </div>

                <IncidentLedger
                  incidents={data.incidents}
                  sites={data.overview.sites}
                  mttrMinutes30d={data.overview.kpis.mttrMinutes30d}
                  filters={data.filters}
                  onFilterChange={data.patchFilters}
                  onSelectIncident={(inc) => setSelectedIncidentId(inc.id)}
                  onBulkResolveVisible={data.bulkResolveIncidents}
                />

                <TelemetryWave
                  checks={data.uptimeChecks}
                  sites={data.overview.sites}
                  hours={data.uptimeHours}
                  onChangeHours={data.setUptimeHours}
                />
              </div>
            )}

            {section === "audience" && (
              <div className="animate-rise">
                <AudiencePulse
                  audience={data.audience}
                  sites={data.overview.sites}
                  selectedSiteId={data.selectedSiteId}
                  hours={data.audienceHours}
                  onChangeHours={data.setAudienceHours}
                />
              </div>
            )}

            {section === "vitals" && (
              <div className="animate-rise">
                <SpeedInsightsView
                  insights={data.speedInsights}
                  sites={data.overview.sites}
                  selectedSiteId={data.selectedSiteId}
                  hours={data.vitalsHours}
                  onChangeHours={data.setVitalsHours}
                  device={data.vitalsDevice}
                  onChangeDevice={data.setVitalsDevice}
                />
              </div>
            )}

            {section === "incidents" && (
              <div className="animate-rise">
                <IncidentLedger
                  incidents={data.incidents}
                  sites={data.overview.sites}
                  mttrMinutes30d={data.overview.kpis.mttrMinutes30d}
                  filters={data.filters}
                  onFilterChange={data.patchFilters}
                  onSelectIncident={(inc) => setSelectedIncidentId(inc.id)}
                  onBulkResolveVisible={data.bulkResolveIncidents}
                />
              </div>
            )}

            {section === "perimeter" && (
              <div className="animate-rise">
                <PerimeterIntel security={data.security} sites={data.overview.sites} />
              </div>
            )}

            {section === "telemetry" && (
              <div className="animate-rise space-y-5">
                <TelemetryWave
                  checks={data.uptimeChecks}
                  sites={data.overview.sites}
                  hours={data.uptimeHours}
                  onChangeHours={data.setUptimeHours}
                />
                <DomainMonoliths
                  sites={data.overview.sites}
                  selectedSiteId={data.selectedSiteId}
                  onSelectSite={data.setSelectedSiteId}
                  onInspectSite={setInspectedSite}
                  onToggleMuteSite={(s) => void data.toggleSiteMute(s)}
                />
              </div>
            )}
          </>
        )}
      </main>

      {data.toastMessage && (
        <Toast
          message={data.toastMessage}
          onClose={() => data.setToastMessage(null)}
        />
      )}

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        commands={commands}
      />

      <IncidentDrawer
        incident={selectedIncident}
        site={data.overview?.sites.find((s) => s.id === selectedIncident?.site_id)}
        onClose={() => setSelectedIncidentId(null)}
        onUpdateStatus={data.changeIncidentStatus}
      />

      <SetupModal
        open={setupOpen}
        overview={data.overview}
        onClose={() => setSetupOpen(false)}
      />

      <PublicStatusAdminModal
        open={publicStatusOpen}
        onClose={() => setPublicStatusOpen(false)}
        sites={data.overview?.sites ?? []}
        isDemo={data.overview?.isDemo}
        onNotify={(msg) => data.setToastMessage(msg)}
      />

      <GlossaryDrawer
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
      />

      <SiteDiagnosticsDrawer
        site={inspectedSite}
        onClose={() => setInspectedSite(null)}
      />
    </div>
  );
}
