/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/hooks/useDashboardData.ts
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
 * Hook `useDashboardData` — Estado, Sincronización y Acciones de Datos
 * ============================================================================
 * Separa completamente la lógica de red, refresco automático (60s), manejo de
 * sesión y filtros respecto de los componentes visuales de React.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { AUTO_REFRESH_INTERVAL_MS } from "../constants/storage";
import {
  bulkUpdateIncidentStatus,
  fetchAudience,
  fetchIncidents,
  fetchOverview,
  fetchSecurity,
  fetchSpeedInsights,
  fetchUptime,
  loginDashboardSession,
  logoutDashboardSession,
  setSiteMaintenanceMute,
  triggerManualCheck,
  UnauthorizedError,
  updateIncidentStatus,
} from "../services/api.client";
import type {
  AudienceResponse,
  IncidentFilters,
  IncidentItem,
  IncidentStatus,
  OverviewResponse,
  SecurityResponse,
  SiteSummary,
  SpeedInsightsResponse,
  UptimePoint,
  VitalsDeviceFilter,
} from "../types/dashboard.types";

export function useDashboardData() {
  const [selectedSiteId, setSelectedSiteId] = useState<string>("all");
  const [uptimeHours, setUptimeHours] = useState<number>(24);
  const [audienceHours, setAudienceHours] = useState<number>(24);
  const [vitalsHours, setVitalsHours] = useState<number>(24);
  const [vitalsDevice, setVitalsDevice] = useState<VitalsDeviceFilter>("all");
  const [filters, setFilters] = useState<IncidentFilters>({
    status: "active",
    category: "all",
    severity: "all",
  });

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [audience, setAudience] = useState<AudienceResponse | null>(null);
  const [speedInsights, setSpeedInsights] = useState<SpeedInsightsResponse | null>(null);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [security, setSecurity] = useState<SecurityResponse | null>(null);
  const [uptimeChecks, setUptimeChecks] = useState<UptimePoint[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runningChecks, setRunningChecks] = useState(false);

  const [authRequired, setAuthRequired] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      setErrorMessage(null);
      try {
        // Primero verificar sesión con /overview para evitar ráfagas de 401 antes del login
        const ov = await fetchOverview();
        const [audRes, vitRes, incRes, secRes, upRes] = await Promise.all([
          fetchAudience(selectedSiteId, audienceHours),
          fetchSpeedInsights(selectedSiteId, vitalsHours, vitalsDevice),
          fetchIncidents({
            siteId: selectedSiteId,
            status: filters.status,
            category: filters.category,
            severity: filters.severity,
          }),
          fetchSecurity(selectedSiteId),
          fetchUptime(selectedSiteId, uptimeHours),
        ]);
        setOverview(ov);
        setAudience(audRes);
        setSpeedInsights(vitRes);
        setIncidents(incRes.incidents);
        setSecurity(secRes);
        setUptimeChecks(upRes.checks);
        setAuthRequired(false);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          setAuthRequired(true);
          setErrorMessage(err.message);
        } else {
          setErrorMessage(err instanceof Error ? err.message : "Error cargando UMBRAL");
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      selectedSiteId,
      filters.status,
      filters.category,
      filters.severity,
      uptimeHours,
      audienceHours,
      vitalsHours,
      vitalsDevice,
    ]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadAll(true);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [loadAll]);

  const healthStatus: "healthy" | "warning" | "critical" = useMemo(() => {
    if ((overview?.kpis.criticalIncidents ?? 0) > 0) return "critical";
    if ((overview?.kpis.openIncidents ?? 0) > 0) return "warning";
    return "healthy";
  }, [overview]);

  const runManualScan = useCallback(async () => {
    setRunningChecks(true);
    setToastMessage(null);
    setErrorMessage(null);
    try {
      const res = await triggerManualCheck();
      const upCount = res.uptime.filter((u) => u.ok).length;
      setToastMessage(
        `Escaneo completado (${new Date(res.ranAt).toLocaleTimeString("es-MX")}) · ${upCount}/${res.uptime.length} sitios operativos.`
      );
      await loadAll(true);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Error ejecutando escaneo");
    } finally {
      setRunningChecks(false);
    }
  }, [loadAll]);

  const changeIncidentStatus = useCallback(
    async (id: string, status: IncidentStatus) => {
      await updateIncidentStatus(id, status);
      if (status === "resolved") {
        setToastMessage(
          "Incidencia marcada como resuelta. Sus notas siguen guardadas en el panel público."
        );
      }
      await loadAll(true);
    },
    [loadAll]
  );

  const bulkResolveIncidents = useCallback(
    async (ids: string[]) => {
      const res = await bulkUpdateIncidentStatus(ids, "resolved");
      setToastMessage(`Se marcaron ${res.updatedCount} incidencia(s) como resueltas.`);
      await loadAll(true);
    },
    [loadAll]
  );

  const toggleSiteMute = useCallback(
    async (site: SiteSummary) => {
      const nextMinutes = site.mutedUntil ? 0 : 60;
      await setSiteMaintenanceMute(site.id, nextMinutes);
      setToastMessage(
        nextMinutes > 0
          ? `Alertas silenciadas por 1h en ${site.domain} (modo mantenimiento).`
          : `Alertas reactivadas en ${site.domain}.`
      );
      await loadAll(true);
    },
    [loadAll]
  );

  const loginWithApiKey = useCallback(
    async (apiKey: string, remember = true) => {
      setErrorMessage(null);
      try {
        await loginDashboardSession(apiKey, remember);
        await loadAll(false);
      } catch (err) {
        setAuthRequired(true);
        setErrorMessage(err instanceof Error ? err.message : "No se pudo iniciar sesión.");
      }
    },
    [loadAll]
  );

  const logoutApiKey = useCallback(() => {
    void logoutDashboardSession();
    setOverview(null);
    setAuthRequired(true);
    setErrorMessage(null);
  }, []);

  const patchFilters = useCallback((patch: Partial<IncidentFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    selectedSiteId,
    setSelectedSiteId,
    uptimeHours,
    setUptimeHours,
    audienceHours,
    setAudienceHours,
    vitalsHours,
    setVitalsHours,
    vitalsDevice,
    setVitalsDevice,
    filters,
    patchFilters,
    overview,
    audience,
    speedInsights,
    incidents,
    security,
    uptimeChecks,
    loading,
    refreshing,
    runningChecks,
    authRequired,
    errorMessage,
    toastMessage,
    setToastMessage,
    healthStatus,
    refresh: () => void loadAll(false),
    runManualScan,
    changeIncidentStatus,
    bulkResolveIncidents,
    toggleSiteMute,
    loginWithApiKey,
    logoutApiKey,
  };
}
