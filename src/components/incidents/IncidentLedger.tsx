/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/incidents/IncidentLedger.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Libro unificado de incidencias (`IncidentLedger`).
 * Soporta filtrado por estado, categoría y severidad, resolución masiva en
 * 1 clic, exportación CSV/JSON segura e inspección en panel lateral.
 */

import { CheckCheck, CheckCircle2, ChevronRight, Download } from "lucide-react";
import {
  getCategoryMeta,
  getIncidentStatusMeta,
  getSeverityMeta,
} from "../../constants/status-meta";
import type {
  IncidentFilters,
  IncidentItem,
  SiteSummary,
} from "../../types/dashboard.types";
import { exportIncidentsToCsv, exportIncidentsToJson } from "../../utils/export";
import { formatIncidentDuration, formatRelativeTime } from "../../utils/formatters";
import { InfoTip } from "../ui/InfoTip";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
  Select,
  cx,
  toneSoftClass,
} from "../ui/primitives";

interface IncidentLedgerProps {
  incidents: IncidentItem[];
  sites: SiteSummary[];
  mttrMinutes30d?: number | null;
  filters: IncidentFilters;
  onFilterChange: (patch: Partial<IncidentFilters>) => void;
  onSelectIncident: (incident: IncidentItem) => void;
  onBulkResolveVisible: (ids: string[]) => Promise<void>;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Activas" },
  { value: "open", label: "Abiertas" },
  { value: "investigating", label: "Investigando" },
  { value: "resolved", label: "Resueltas" },
  { value: "all", label: "Todas" },
] as const;

export function IncidentLedger({
  incidents,
  sites,
  mttrMinutes30d,
  filters,
  onFilterChange,
  onSelectIncident,
  onBulkResolveVisible,
}: IncidentLedgerProps) {
  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const activeVisibleIds = incidents
    .filter((i) => i.status !== "resolved")
    .map((i) => i.id);

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={
          <span className="inline-flex items-center gap-1.5">
            Libro de incidencias
            <InfoTip glossaryKey="occurrences-fingerprint" align="left" />
          </span>
        }
        description="Eventos deduplicados por huella criptográfica entre monitor HTTP multi-hosting, Cloudflare y conectores."
        action={
          <>
            <Badge tone="neutral">
              MTTR 30d:{" "}
              <span className="font-mono font-semibold text-ink">
                {mttrMinutes30d ? `${mttrMinutes30d}m` : "—"}
              </span>
              <InfoTip glossaryKey="metric-mttr" />
            </Badge>

            {activeVisibleIds.length > 1 && (
              <Button
                variant="success"
                size="sm"
                onClick={() => void onBulkResolveVisible(activeVisibleIds)}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Resolver visibles ({activeVisibleIds.length})
              </Button>
            )}

            {incidents.length > 0 && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => exportIncidentsToCsv(incidents)}
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => exportIncidentsToJson(incidents)}
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Barra de filtros */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line bg-surface-2 px-5 py-2.5">
        <Segmented
          options={STATUS_OPTIONS}
          value={filters.status}
          onChange={(status) => onFilterChange({ status })}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filtrar por categoría"
            value={filters.category}
            onChange={(e) => onFilterChange({ category: e.target.value })}
          >
            <option value="all">Categoría: Todas</option>
            <option value="downtime">Caídas</option>
            <option value="attack">Ataques</option>
            <option value="block">Bloqueos</option>
            <option value="security">Seguridad</option>
            <option value="error">Errores de app</option>
            <option value="deployment">Despliegues</option>
          </Select>

          <Select
            aria-label="Filtrar por severidad"
            value={filters.severity}
            onChange={(e) => onFilterChange({ severity: e.target.value })}
          >
            <option value="all">Severidad: Todas</option>
            <option value="critical">Crítica</option>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </Select>
        </div>
      </div>

      {/* Listado */}
      {incidents.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Sin incidencias para este filtro"
          description="No se registran anomalías que coincidan con los criterios actuales."
        />
      ) : (
        <div className="divide-y divide-line">
          {incidents.map((inc) => {
            const cat = getCategoryMeta(inc.category);
            const CatIcon = cat.icon;
            const sev = getSeverityMeta(inc.severity);
            const st = getIncidentStatusMeta(inc.status);
            const site = siteMap.get(inc.site_id);
            const isRecoveredPendingClosure =
              inc.status !== "resolved" &&
              typeof inc.metadata?.autoRecoveredAt === "string" &&
              inc.metadata.autoRecoveredAt.length > 0;

            return (
              <button
                key={inc.id}
                type="button"
                onClick={() => onSelectIncident(inc)}
                className="group flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-hover/60"
              >
                <span
                  className={cx(
                    "hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:flex",
                    toneSoftClass[cat.tone]
                  )}
                >
                  <CatIcon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={sev.tone}>{sev.label}</Badge>
                    <Badge tone="neutral">{cat.label}</Badge>
                    <span className="font-mono text-xs text-ink-2">
                      {site?.domain ?? inc.site_id}
                    </span>
                    {inc.occurrences > 1 && (
                      <Badge tone="accent" title="Eventos agrupados bajo el mismo fingerprint">
                        ×{inc.occurrences}
                      </Badge>
                    )}
                  </div>

                  <p className="mt-1 truncate text-[13.5px] font-medium text-ink">
                    {inc.title}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-ink-3">{inc.description}</p>
                </div>

                <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                  {isRecoveredPendingClosure ? (
                    <Badge tone="ok" dot>
                      Recuperado · Pendiente cierre
                    </Badge>
                  ) : (
                    <Badge tone={st.tone} dot>
                      {st.label}
                    </Badge>
                  )}
                  <span className="font-mono text-[11px] tabular-nums text-ink-3">
                    {formatIncidentDuration(inc.started_at, inc.resolved_at)} ·{" "}
                    {formatRelativeTime(inc.last_seen_at)}
                  </span>
                </div>

                <ChevronRight className="h-4 w-4 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}
