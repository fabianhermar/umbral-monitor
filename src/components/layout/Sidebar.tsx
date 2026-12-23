/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/layout/Sidebar.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Barra lateral principal: navegación por secciones, alcance por sitio con
 * estado en vivo y accesos a integraciones, guía, tema y cierre de sesión.
 * En móvil se presenta como panel deslizante.
 */

import {
  Activity,
  AlertTriangle,
  BellOff,
  BookOpen,
  Gauge,
  Globe,
  LayoutGrid,
  LogOut,
  Moon,
  Radio,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { getSiteStatusMeta, type IconComponent } from "../../constants/status-meta";
import type { NavSection, SiteSummary, ThemeMode } from "../../types/dashboard.types";
import { UmbralLogo } from "../brand/UmbralLogo";
import { Badge, Kbd, StatusDot, cx } from "../ui/primitives";

interface SidebarProps {
  active: NavSection;
  onNavigate: (section: NavSection) => void;
  sites: SiteSummary[];
  selectedSiteId: string;
  onSelectSite: (siteId: string) => void;
  openIncidentsCount: number;
  activeVisitorsCount?: number;
  resScore?: number | null;
  healthStatus: "healthy" | "warning" | "critical";
  authMode?: "cloudflare-access" | "session" | "api-key" | "development" | "demo";
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSetup: () => void;
  onOpenPublicStatus: () => void;
  onOpenGlossary: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: ReadonlyArray<{ id: NavSection; label: string; icon: IconComponent }> = [
  { id: "pulse", label: "Resumen", icon: LayoutGrid },
  { id: "audience", label: "Audiencia", icon: Users },
  { id: "vitals", label: "Speed Insights", icon: Gauge },
  { id: "incidents", label: "Incidencias", icon: AlertTriangle },
  { id: "perimeter", label: "Perímetro", icon: ShieldAlert },
  { id: "telemetry", label: "Telemetría", icon: Activity },
];

const ENV_LABEL: Record<string, { label: string; tone: "accent" | "neutral" | "info" }> = {
  demo: { label: "Demo", tone: "accent" },
  development: { label: "Local", tone: "info" },
  session: { label: "Prod", tone: "neutral" },
  "api-key": { label: "Prod", tone: "neutral" },
  "cloudflare-access": { label: "Prod", tone: "neutral" },
};

function SidebarRow({
  icon: Icon,
  label,
  active = false,
  trailing,
  onClick,
  tone,
}: {
  icon: IconComponent;
  label: string;
  active?: boolean;
  trailing?: ReactNode;
  onClick: () => void;
  tone?: "danger";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cx(
        "group flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors",
        active
          ? "bg-hover font-medium text-ink"
          : tone === "danger"
            ? "text-ink-2 hover:bg-crit/10 hover:text-crit"
            : "text-ink-2 hover:bg-hover hover:text-ink"
      )}
    >
      <Icon
        className={cx(
          "h-4 w-4 shrink-0 transition-colors",
          active ? "text-accent" : "text-ink-3 group-hover:text-ink-2"
        )}
      />
      <span className="truncate">{label}</span>
      {trailing && <span className="ml-auto flex items-center">{trailing}</span>}
    </button>
  );
}

export function Sidebar({
  active,
  onNavigate,
  sites,
  selectedSiteId,
  onSelectSite,
  openIncidentsCount,
  activeVisitorsCount = 0,
  resScore = null,
  healthStatus,
  authMode,
  theme,
  onToggleTheme,
  onOpenSetup,
  onOpenPublicStatus,
  onOpenGlossary,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const env = ENV_LABEL[authMode ?? "api-key"] ?? ENV_LABEL["api-key"];

  return (
    <>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="animate-fade-in fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}

      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-surface transition-transform duration-200 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Marca */}
        <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
          <UmbralLogo size={28} status={healthStatus} />
          <div className="min-w-0 leading-tight">
            <div className="text-[13px] font-semibold tracking-[0.14em] text-ink">UMBRAL</div>
            <div className="text-[11px] text-ink-3">Perimeter OS</div>
          </div>
          <Badge tone={env.tone} className="ml-auto">
            {env.label}
          </Badge>
        </div>

        {/* Navegación principal */}
        <nav className="shrink-0 space-y-0.5 px-3 pt-4" aria-label="Secciones">
          <p className="px-2 pb-1.5 text-[11px] font-medium text-ink-3">Monitoreo</p>
          {NAV_ITEMS.map((item) => (
            <SidebarRow
              key={item.id}
              icon={item.icon}
              label={item.label}
              active={active === item.id}
              onClick={() => onNavigate(item.id)}
              trailing={
                item.id === "incidents" && openIncidentsCount > 0 ? (
                  <span className="rounded-md bg-crit/12 px-1.5 text-[11px] font-medium tabular-nums text-crit">
                    {openIncidentsCount}
                  </span>
                ) : item.id === "audience" && activeVisitorsCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-ok/12 px-1.5 text-[11px] font-medium tabular-nums text-ok">
                    <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                    {activeVisitorsCount}
                  </span>
                ) : item.id === "vitals" && resScore !== null ? (
                  <span
                    className={cx(
                      "rounded-md px-1.5 font-mono text-[11px] font-medium tabular-nums",
                      resScore >= 90
                        ? "bg-ok/12 text-ok"
                        : resScore >= 50
                          ? "bg-warn/12 text-warn"
                          : "bg-crit/12 text-crit"
                    )}
                  >
                    {resScore}
                  </span>
                ) : undefined
              }
            />
          ))}
        </nav>

        {/* Alcance por sitio */}
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          <p className="flex items-center justify-between px-2 pb-1.5 text-[11px] font-medium text-ink-3">
            <span>Sitios</span>
            <span className="tabular-nums">{sites.length}</span>
          </p>

          <SidebarRow
            icon={Globe}
            label="Todos los sitios"
            active={selectedSiteId === "all"}
            onClick={() => onSelectSite("all")}
          />

          <div className="mt-0.5 space-y-0.5">
            {sites.map((site) => {
              const meta = getSiteStatusMeta(site.status);
              const selected = selectedSiteId === site.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => onSelectSite(selected ? "all" : site.id)}
                  title={`${site.name} · ${meta.label}`}
                  className={cx(
                    "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[13px] transition-colors",
                    selected
                      ? "bg-hover font-medium text-ink"
                      : "text-ink-2 hover:bg-hover hover:text-ink"
                  )}
                >
                  <span className="flex w-4 justify-center">
                    <StatusDot
                      tone={meta.tone}
                      pulse={site.status === "down" || site.status === "under_attack"}
                    />
                  </span>
                  <span className="truncate">{site.domain}</span>
                  {site.mutedUntil && (
                    <BellOff className="ml-auto h-3.5 w-3.5 shrink-0 text-warn" aria-label="Silenciado" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Acciones de cuenta y preferencias */}
        <div className="shrink-0 space-y-0.5 border-t border-line p-3">
          <SidebarRow
            icon={Radio}
            label="Estado público"
            onClick={onOpenPublicStatus}
            trailing={<span className="font-mono text-[10px] text-ok">/status</span>}
          />
          <SidebarRow icon={SlidersHorizontal} label="Integraciones" onClick={onOpenSetup} />
          <SidebarRow
            icon={BookOpen}
            label="Guía de métricas"
            onClick={onOpenGlossary}
            trailing={<Kbd>?</Kbd>}
          />
          <SidebarRow
            icon={theme === "obsidian" ? Sun : Moon}
            label={theme === "obsidian" ? "Tema claro" : "Tema oscuro"}
            onClick={onToggleTheme}
          />
          {(authMode === "session" || authMode === "api-key") && (
            <SidebarRow icon={LogOut} label="Cerrar sesión" onClick={onLogout} tone="danger" />
          )}
        </div>
      </aside>
    </>
  );
}
