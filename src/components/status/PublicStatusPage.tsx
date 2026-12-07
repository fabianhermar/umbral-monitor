/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/status/PublicStatusPage.tsx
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
 * Página Pública de Estado (`status.dominio.com` / `/status`)
 * ============================================================================
 * Interfaz completamente pública, bilingüe (ES / EN), sin autenticación y
 * aislada del observatorio privado.
 */

import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  ExternalLink,
  Globe,
  Languages,
  Moon,
  RefreshCw,
  Rss,
  Search,
  Server,
  Sun,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  detectInitialStatusLang,
  persistStatusLang,
  STATUS_I18N,
  translateDefaultDescription,
  translateGroupName,
  translateIncidentMessage,
  translateIncidentTitle,
  translatePageHeader,
  type StatusLang,
} from "../../constants/status-i18n";
import { useTheme } from "../../hooks/useTheme";
import { fetchPublicStatusSummary } from "../../services/status.client";
import type {
  PublicComponentKind,
  PublicComponentStatus,
  PublicIncidentImpact,
  PublicIncidentStatus,
  PublicIncidentView,
  PublicStatusSummary,
} from "../../types/status.types";
import { UmbralLogo } from "../brand/UmbralLogo";
import { Badge, Button, Card, Skeleton, StatusDot, cx } from "../ui/primitives";
import { StatusLatencyChart } from "./StatusLatencyChart";
import { StatusSubscribeModal } from "./StatusSubscribeModal";
import { UptimeHistoryBar } from "./UptimeHistoryBar";

const REFRESH_INTERVAL_SEC = 120;

const STATUS_STYLE: Record<
  PublicComponentStatus,
  {
    tone: "ok" | "warn" | "crit" | "info";
    textClass: string;
    borderClass: string;
    bgGlow: string;
    logoStatus: "healthy" | "warning" | "critical";
  }
> = {
  operational: {
    tone: "ok",
    textClass: "text-ok",
    borderClass: "border-ok/30",
    bgGlow: "from-ok/12 via-ok/[0.03] to-transparent",
    logoStatus: "healthy",
  },
  under_maintenance: {
    tone: "info",
    textClass: "text-info",
    borderClass: "border-info/30",
    bgGlow: "from-info/12 via-info/[0.03] to-transparent",
    logoStatus: "warning",
  },
  degraded_performance: {
    tone: "warn",
    textClass: "text-warn",
    borderClass: "border-warn/35",
    bgGlow: "from-warn/14 via-warn/[0.04] to-transparent",
    logoStatus: "warning",
  },
  partial_outage: {
    tone: "crit",
    textClass: "text-crit",
    borderClass: "border-crit/35",
    bgGlow: "from-crit/14 via-crit/[0.04] to-transparent",
    logoStatus: "critical",
  },
  major_outage: {
    tone: "crit",
    textClass: "text-crit",
    borderClass: "border-crit/40",
    bgGlow: "from-crit/18 via-crit/[0.05] to-transparent",
    logoStatus: "critical",
  },
};

const INCIDENT_STATUS_TONE: Record<PublicIncidentStatus, "ok" | "warn" | "crit" | "info"> = {
  investigating: "crit",
  identified: "warn",
  monitoring: "info",
  resolved: "ok",
};

const IMPACT_TONE: Record<PublicIncidentImpact, "neutral" | "warn" | "crit"> = {
  none: "neutral",
  minor: "warn",
  major: "crit",
  critical: "crit",
};

function KindIcon({ kind }: { kind: PublicComponentKind }) {
  switch (kind) {
    case "web":
      return <Globe className="h-4 w-4 text-ink-2" />;
    case "api":
      return <Cpu className="h-4 w-4 text-ink-2" />;
    case "tool":
      return <Wrench className="h-4 w-4 text-ink-2" />;
    case "infra":
      return <Server className="h-4 w-4 text-ink-2" />;
    default:
      return <Globe className="h-4 w-4 text-ink-2" />;
  }
}

function formatDateTime(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDayHeading(isoDate: string, locale: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function IncidentCard({ incident, lang }: { incident: PublicIncidentView; lang: StatusLang }) {
  const t = STATUS_I18N[lang];

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={INCIDENT_STATUS_TONE[incident.status]}>
              {t.incidentStatus[incident.status]}
            </Badge>
            <Badge tone={IMPACT_TONE[incident.impact]}>{t.impact[incident.impact]}</Badge>
            {incident.durationMinutes !== null && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-3">
                <Clock className="h-3 w-3" />
                {incident.durationMinutes} min
              </span>
            )}
          </div>
          <h3 className="mt-2 text-sm font-semibold text-ink sm:text-[15px]">
            {translateIncidentTitle(incident.title, lang)}
          </h3>
          {incident.affectedComponents.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {incident.affectedComponents.map((c) => (
                <span
                  key={c.id}
                  className="rounded-md border border-line bg-inset px-2 py-0.5 text-[11px] text-ink-2"
                >
                  {c.name}
                </span>
              ))}
            </div>
          )}
        </div>
        <span className="font-mono text-[11px] text-ink-3">
          {formatDateTime(incident.startedAt, t.locale)}
        </span>
      </div>

      {incident.updates.length > 0 && (
        <ol className="mt-4 space-y-3 border-l border-line pl-4">
          {incident.updates.map((upd) => (
            <li key={upd.id} className="relative text-xs">
              <span
                className={cx(
                  "absolute -left-[21px] top-1.5 h-2 w-2 rounded-full",
                  upd.status === "resolved"
                    ? "bg-ok"
                    : upd.status === "monitoring"
                      ? "bg-info"
                      : upd.status === "identified"
                        ? "bg-warn"
                        : "bg-crit"
                )}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{t.incidentStatus[upd.status]}</span>
                <span className="font-mono text-[11px] text-ink-3">
                  {formatDateTime(upd.createdAt, t.locale)}
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-ink-2">
                {translateIncidentMessage(upd.message, lang)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

export function PublicStatusPage() {
  const { theme, toggleTheme } = useTheme();
  const [lang, setLang] = useState<StatusLang>(() => detectInitialStatusLang());
  const [summary, setSummary] = useState<PublicStatusSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(REFRESH_INTERVAL_SEC);

  const [selectedGroup, setSelectedGroup] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [onlyIncidentDays, setOnlyIncidentDays] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);

  const t = STATUS_I18N[lang];

  const toggleLang = useCallback(() => {
    setLang((prev) => {
      const next: StatusLang = prev === "es" ? "en" : "es";
      persistStatusLang(next);
      return next;
    });
  }, []);

  const loadSummary = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      try {
        const data = await fetchPublicStatusSummary();
        setSummary(data);
        setError(null);
        setSecondsLeft(REFRESH_INTERVAL_SEC);
      } catch (err) {
        setError(err instanceof Error ? err.message : STATUS_I18N[lang].loadError);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    void loadSummary(false);
    const tick = window.setInterval(() => {
      // Pausar el auto-refresco cuando la pestaña está en segundo plano para ahorrar cuota D1
      if (typeof document !== "undefined" && document.hidden) return;
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void loadSummary(false);
          return REFRESH_INTERVAL_SEC;
        }
        return prev - 1;
      });
    }, 1000);

    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        setSecondsLeft((prev) => {
          if (prev <= 5) {
            void loadSummary(false);
            return REFRESH_INTERVAL_SEC;
          }
          return prev;
        });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [loadSummary]);

  const pageHeader = useMemo(() => {
    if (!summary) {
      return { title: t.defaultTitle, subtitle: t.defaultSubtitle };
    }
    return translatePageHeader(summary.page.title, summary.page.subtitle, lang);
  }, [summary, lang, t]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;
    const bannerMsg = t.overallBanner[summary?.overallStatus ?? "operational"];
    document.title = `${pageHeader.title} — ${bannerMsg}`;
  }, [lang, pageHeader.title, summary?.overallStatus, t]);

  const allComponents = useMemo(
    () => summary?.groups.flatMap((g) => g.components) ?? [],
    [summary]
  );

  const filteredGroups = useMemo(() => {
    if (!summary) return [];
    const q = searchQuery.trim().toLowerCase();
    return summary.groups
      .filter((g) => selectedGroup === "all" || g.name === selectedGroup)
      .map((g) => ({
        ...g,
        components: g.components.filter(
          (c) =>
            !q ||
            c.name.toLowerCase().includes(q) ||
            c.domain.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            c.group.toLowerCase().includes(q) ||
            translateGroupName(c.group, lang).toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.components.length > 0);
  }, [summary, selectedGroup, searchQuery, lang]);

  // Cronología de últimos 14 días para incidencias pasadas
  const historyDays = useMemo(() => {
    const byDate = new Map<string, PublicIncidentView[]>();
    for (const inc of summary?.pastIncidents ?? []) {
      const dayKey = inc.startedAt.slice(0, 10);
      const list = byDate.get(dayKey) ?? [];
      list.push(inc);
      byDate.set(dayKey, list);
    }

    const days: Array<{ date: string; incidents: PublicIncidentView[] }> = [];
    const now = Date.now();
    for (let i = 0; i < 14; i++) {
      const date = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
      const incidents = byDate.get(date) ?? [];
      if (!onlyIncidentDays || incidents.length > 0) {
        days.push({ date, incidents });
      }
    }
    return days;
  }, [summary, onlyIncidentDays]);

  const toggleGroupCollapse = (groupName: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }));
  };

  const overallStatus = summary?.overallStatus ?? "operational";
  const overallStyle = STATUS_STYLE[overallStatus];
  const overallMessage = t.overallBanner[overallStatus];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Cabecera pública limpia */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <UmbralLogo size={32} status={overallStyle.logoStatus} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-ink sm:text-[15px]">
                  {pageHeader.title}
                </h1>
                {summary?.page.isDemo && <Badge tone="accent">Demo</Badge>}
              </div>
              <p className="truncate font-mono text-[11px] text-ink-3">
                {summary?.page.statusDomain ?? "status"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {summary?.page.brandUrl && (
              <a
                href={summary.page.brandUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink-2 transition-colors hover:bg-hover hover:text-ink md:inline-flex"
              >
                {t.mainSite}
                <ExternalLink className="h-3 w-3" />
              </a>
            )}

            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSubscribeOpen(true)}
              aria-label={t.subscribeApi}
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.subscribeApi}</span>
            </Button>

            {/* Selector de idioma ES / EN */}
            <Button
              size="sm"
              variant="ghost"
              onClick={toggleLang}
              aria-label={lang === "es" ? "Switch to English" : "Cambiar a Español"}
              title={lang === "es" ? "Switch to English" : "Cambiar a Español"}
            >
              <Languages className="h-3.5 w-3.5" />
              <span className="font-mono text-[11px] font-semibold uppercase">{lang}</span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={() => void loadSummary(true)}
              disabled={refreshing}
              title={t.autoRefreshTitle(secondsLeft)}
            >
              <RefreshCw className={cx("h-3.5 w-3.5", refreshing && "animate-spin")} />
              <span className="hidden font-mono text-[11px] tabular-nums text-ink-3 sm:inline">
                {secondsLeft}s
              </span>
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={toggleTheme}
              aria-label={theme === "obsidian" ? t.switchToLight : t.switchToDark}
            >
              {theme === "obsidian" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-7 px-4 py-7 sm:px-6 sm:py-9">
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-crit/30 bg-crit/10 px-4 py-3 text-xs text-crit">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading || !summary ? (
          <div className="space-y-5">
            <Skeleton className="h-36" />
            <Skeleton className="h-72" />
            <Skeleton className="h-56" />
          </div>
        ) : (
          <>
            {/* Banner Hero de Estado Global */}
            <section
              className={cx(
                "animate-rise relative overflow-hidden rounded-2xl border bg-surface p-6 shadow-[var(--shadow-card)] sm:p-7",
                overallStyle.borderClass
              )}
            >
              <div
                aria-hidden="true"
                className={cx(
                  "pointer-events-none absolute inset-0 bg-gradient-to-br",
                  overallStyle.bgGlow
                )}
              />

              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <div
                    className={cx(
                      "mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-canvas/70",
                      overallStyle.borderClass
                    )}
                  >
                    {overallStatus === "operational" ? (
                      <CheckCircle2 className="h-6 w-6 text-ok" />
                    ) : overallStatus === "under_maintenance" ? (
                      <CalendarClock className="h-6 w-6 text-info" />
                    ) : (
                      <AlertTriangle className={cx("h-6 w-6", overallStyle.textClass)} />
                    )}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3">
                        <StatusDot
                          tone={overallStyle.tone}
                          pulse={overallStatus !== "operational"}
                        />
                        {t.realtimeStatus}
                      </span>
                    </div>
                    <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
                      {overallMessage}
                    </h2>
                    <p className="mt-1 text-xs text-ink-2 sm:text-[13px]">{pageHeader.subtitle}</p>
                  </div>
                </div>

                <div className="shrink-0 text-left sm:text-right">
                  <div className="text-[11px] text-ink-3">{t.lastChecked}</div>
                  <div className="mt-0.5 font-mono text-xs text-ink-2">
                    {formatDateTime(summary.page.updatedAt, t.locale)}
                  </div>
                </div>
              </div>

              {/* Franja de KPIs públicos */}
              <div className="relative mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5 sm:grid-cols-4">
                <div>
                  <div className="text-[11px] text-ink-3">{t.kpiUptime90d}</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink">
                    {summary.metrics.uptime90d !== null
                      ? `${summary.metrics.uptime90d.toFixed(2)}%`
                      : "100.00%"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-3">{t.kpiOperational}</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink">
                    <span className="text-ok">{summary.metrics.operationalCount}</span>
                    <span className="text-ink-3"> / {summary.metrics.totalComponents}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-3">{t.kpiAvgLatency}</div>
                  <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink">
                    {summary.metrics.avgLatencyMs !== null
                      ? `${summary.metrics.avgLatencyMs} ms`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-3">{t.kpiActiveIncidents}</div>
                  <div
                    className={cx(
                      "mt-0.5 font-mono text-lg font-semibold tabular-nums",
                      summary.metrics.activeIncidentsCount > 0 ? "text-warn" : "text-ok"
                    )}
                  >
                    {summary.metrics.activeIncidentsCount}
                  </div>
                </div>
              </div>
            </section>

            {/* Incidencias Activas */}
            {summary.activeIncidents.length > 0 && (
              <section className="space-y-3" aria-label={t.activeIncidentsHeading(summary.activeIncidents.length)}>
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-warn" />
                  <h2 className="text-sm font-semibold text-ink">
                    {t.activeIncidentsHeading(summary.activeIncidents.length)}
                  </h2>
                </div>
                <div className="space-y-3">
                  {summary.activeIncidents.map((inc) => (
                    <IncidentCard key={inc.id} incident={inc} lang={lang} />
                  ))}
                </div>
              </section>
            )}

            {/* Mantenimientos Programados */}
            {summary.maintenances.filter((m) => m.status !== "completed").length > 0 && (
              <section className="space-y-3" aria-label={t.scheduledMaintenanceHeading}>
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-info" />
                  <h2 className="text-sm font-semibold text-ink">
                    {t.scheduledMaintenanceHeading}
                  </h2>
                </div>
                <div className="space-y-3">
                  {summary.maintenances
                    .filter((m) => m.status !== "completed")
                    .map((m) => (
                      <Card key={m.id} className="border-info/25 p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Badge tone="info">
                              {m.status === "in_progress"
                                ? t.maintenanceInProgress
                                : t.maintenanceScheduled}
                            </Badge>
                            <h3 className="mt-2 text-sm font-semibold text-ink">{m.title}</h3>
                            <p className="mt-1 text-xs leading-relaxed text-ink-2">
                              {m.description}
                            </p>
                          </div>
                          <div className="font-mono text-[11px] text-ink-3 sm:text-right">
                            <div>
                              {t.maintenanceStart}: {formatDateTime(m.scheduledFor, t.locale)}
                            </div>
                            <div className="mt-0.5">
                              {t.maintenanceEnd}: {formatDateTime(m.scheduledUntil, t.locale)}
                            </div>
                          </div>
                        </div>
                        {m.affectedComponents.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {m.affectedComponents.map((c) => (
                              <span
                                key={c.id}
                                className="rounded-md border border-line bg-inset px-2 py-0.5 text-[11px] text-ink-2"
                              >
                                {c.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </Card>
                    ))}
                </div>
              </section>
            )}

            {/* Matriz de Servicios, APIs y Herramientas */}
            <section className="space-y-4" aria-label={t.servicesHeading}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-ink">{t.servicesHeading}</h2>
                  <p className="text-xs text-ink-3">{t.servicesSubheading}</p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.searchPlaceholder}
                    className="h-8 w-full rounded-lg border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
                  />
                </div>
              </div>

              {summary.groups.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedGroup("all")}
                    className={cx(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                      selectedGroup === "all"
                        ? "border-line-strong bg-hover text-ink"
                        : "border-line bg-surface text-ink-2 hover:text-ink"
                    )}
                  >
                    {t.allFilter(allComponents.length)}
                  </button>
                  {summary.groups.map((g) => {
                    const gStyle = STATUS_STYLE[g.status];
                    return (
                      <button
                        key={g.name}
                        type="button"
                        onClick={() => setSelectedGroup(g.name)}
                        className={cx(
                          "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                          selectedGroup === g.name
                            ? "border-line-strong bg-hover text-ink"
                            : "border-line bg-surface text-ink-2 hover:text-ink"
                        )}
                      >
                        <StatusDot tone={gStyle.tone} />
                        {translateGroupName(g.name, lang)}
                      </button>
                    );
                  })}
                </div>
              )}

              {filteredGroups.length === 0 ? (
                <Card className="p-8 text-center text-xs text-ink-3">
                  {t.noSearchResults(searchQuery)}
                </Card>
              ) : (
                <div className="space-y-4">
                  {filteredGroups.map((group) => {
                    const gStyle = STATUS_STYLE[group.status];
                    const isCollapsed = Boolean(collapsedGroups[group.name]);
                    return (
                      <Card key={group.name} className="overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleGroupCollapse(group.name)}
                          className="flex w-full items-center justify-between gap-3 border-b border-line bg-surface-2 px-5 py-3.5 text-left transition-colors hover:bg-hover/60"
                        >
                          <div className="flex items-center gap-2.5">
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4 text-ink-3" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-ink-3" />
                            )}
                            <span className="text-sm font-semibold text-ink">
                              {translateGroupName(group.name, lang)}
                            </span>
                            <span className="rounded-md bg-inset px-1.5 py-0.5 font-mono text-[11px] text-ink-3">
                              {group.components.length}
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            {group.uptime90d !== null && (
                              <span className="hidden font-mono text-xs tabular-nums text-ink-3 sm:inline">
                                {group.uptime90d.toFixed(2)}%
                              </span>
                            )}
                            <Badge tone={gStyle.tone}>{t.componentStatus[group.status]}</Badge>
                          </div>
                        </button>

                        {!isCollapsed && (
                          <div className="divide-y divide-line">
                            {group.components.map((comp) => {
                              const cStyle = STATUS_STYLE[comp.status];
                              return (
                                <div key={comp.id} className="px-5 py-4">
                                  <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="flex min-w-0 items-start gap-3">
                                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-inset">
                                        <KindIcon kind={comp.kind} />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <h3 className="text-sm font-medium text-ink">
                                            {comp.name}
                                          </h3>
                                          <span className="font-mono text-[11px] text-ink-3">
                                            {comp.domain}
                                          </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-ink-2">
                                          {translateDefaultDescription(
                                            comp.description,
                                            comp.domain,
                                            lang
                                          )}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3">
                                      {comp.lastLatencyMs !== null && (
                                        <span className="font-mono text-xs tabular-nums text-ink-3">
                                          {comp.lastLatencyMs} ms
                                        </span>
                                      )}
                                      <span
                                        className={cx(
                                          "inline-flex items-center gap-1.5 text-xs font-medium",
                                          cStyle.textClass
                                        )}
                                      >
                                        <StatusDot
                                          tone={cStyle.tone}
                                          pulse={comp.status !== "operational"}
                                        />
                                        {t.componentStatus[comp.status]}
                                      </span>
                                    </div>
                                  </div>

                                  <UptimeHistoryBar
                                    bars={comp.dailyHistory}
                                    uptime90d={comp.uptime90d}
                                    lang={lang}
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Gráfica de Latencia / Rendimiento */}
            <StatusLatencyChart
              initialSeries={summary.latencySeries}
              components={allComponents}
              lang={lang}
            />

            {/* Historial de Incidencias Pasadas (últimos 14 días) */}
            <section className="space-y-4" aria-label={t.history.heading}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink">{t.history.heading}</h2>
                  <p className="text-xs text-ink-3">{t.history.subheading}</p>
                </div>

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setOnlyIncidentDays((v) => !v)}
                >
                  {onlyIncidentDays ? t.history.showAll14 : t.history.onlyIncidentDays}
                </Button>
              </div>

              {historyDays.length === 0 ? (
                <Card className="p-6 text-center text-xs text-ink-2">{t.history.empty}</Card>
              ) : (
                <div className="space-y-5">
                  {historyDays.map((day) => (
                    <div key={day.date}>
                      <h3 className="border-b border-line pb-1.5 text-xs font-semibold capitalize text-ink-2">
                        {formatDayHeading(day.date, t.locale)}
                      </h3>
                      {day.incidents.length === 0 ? (
                        <p className="mt-2 text-xs text-ink-3">{t.history.noIncidentsDay}</p>
                      ) : (
                        <div className="mt-3 space-y-3">
                          {day.incidents.map((inc) => (
                            <IncidentCard key={inc.id} incident={inc} lang={lang} />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Pie de página público */}
      <footer className="mt-10 border-t border-line bg-surface/50">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-3 px-4 py-6 text-xs text-ink-3 sm:flex-row sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/rss.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-ink"
            >
              <Rss className="h-3.5 w-3.5" />
              {t.footer.rss}
            </a>
            <a
              href="/status.json"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              {t.footer.jsonApi}
            </a>
            <a
              href={lang === "en" ? "/badge.svg?lang=en" : "/badge.svg"}
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-ink"
            >
              {t.footer.svgBadge}
            </a>
          </div>

          <div className="flex items-center gap-2">
            <span>
              {t.footer.timezone}: {summary?.page.timezone ?? "UTC"}
            </span>
            <span>·</span>
            <span>{t.footer.monitoredWith}</span>
          </div>
        </div>
      </footer>

      <StatusSubscribeModal
        open={subscribeOpen}
        onClose={() => setSubscribeOpen(false)}
        title={pageHeader.title}
        lang={lang}
      />
    </div>
  );
}
