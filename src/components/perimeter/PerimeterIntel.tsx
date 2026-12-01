/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/perimeter/PerimeterIntel.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Inteligencia de perímetro (24h): rankings proporcionales de IPs mitigadas,
 * acciones de firewall/SDK, rutas objetivo y bitácora exportable de eventos.
 */

import { Download, Globe2, Shield, ShieldBan, Terminal } from "lucide-react";
import { useState } from "react";
import { TONE_VAR, getActionTone } from "../../constants/status-meta";
import type { SecurityResponse, SiteSummary } from "../../types/dashboard.types";
import { exportSecurityEventsToCsv, exportSecurityEventsToJson } from "../../utils/export";
import { InfoTip } from "../ui/InfoTip";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Segmented,
} from "../ui/primitives";

interface PerimeterIntelProps {
  security: SecurityResponse | null;
  sites: SiteSummary[];
}

export function PerimeterIntel({ security, sites }: PerimeterIntelProps) {
  const [actionFilter, setActionFilter] = useState<string>("all");
  const siteMap = new Map(sites.map((s) => [s.id, s.domain]));

  if (!security) return null;

  const maxIp = Math.max(1, ...security.topIps.map((i) => i.count));
  const maxAction = Math.max(1, ...security.actionsBreakdown.map((a) => a.count));
  const maxPath = Math.max(1, ...security.topPaths.map((p) => p.count));

  const filteredEvents =
    actionFilter === "all"
      ? security.events
      : security.events.filter((ev) => ev.action === actionFilter);

  const availableActions = Array.from(new Set(security.events.map((e) => e.action)));
  const filterOptions = [
    { value: "all", label: `Todos (${security.events.length})` },
    ...availableActions.map((act) => ({ value: act, label: act })),
  ];

  return (
    <div className="space-y-5">
      {/* Tarjetas de ranking (24h) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Top IPs */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Globe2 className="h-4 w-4 text-accent" />
              Top IPs mitigadas
            </span>
            <span className="font-mono text-[11px] text-ink-3">24h</span>
          </div>

          {security.topIps.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin IPs bloqueadas en las últimas 24h.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {security.topIps.map((item) => (
                <div key={`${item.ip}-${item.country}`} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-ink">
                      <span className="truncate">{item.ip}</span>
                      {item.country && <Badge tone="neutral">{item.country}</Badge>}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-ink-2">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full bg-accent/80"
                      style={{ width: `${Math.max(8, (item.count / maxIp) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Acciones de defensa */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <ShieldBan className="h-4 w-4 text-warn" />
              Acciones de defensa
              <InfoTip glossaryKey="waf-challenge" />
            </span>
            <span className="font-mono text-[11px] text-ink-3">WAF · SDK</span>
          </div>

          {security.actionsBreakdown.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin acciones registradas en 24h.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {security.actionsBreakdown.map((item) => {
                const tone = getActionTone(item.action);
                return (
                  <div key={item.action} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <Badge tone={tone} className="font-mono">
                        {item.action}
                      </Badge>
                      <span className="font-mono font-medium tabular-nums text-ink-2">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(8, (item.count / maxAction) * 100)}%`,
                          backgroundColor: TONE_VAR[tone],
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Rutas objetivo */}
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink-2">
              <Terminal className="h-4 w-4 text-info" />
              Rutas objetivo
            </span>
            <span className="font-mono text-[11px] text-ink-3">Top paths</span>
          </div>

          {security.topPaths.length === 0 ? (
            <p className="mt-6 text-xs text-ink-3">Sin rutas objetivo registradas en 24h.</p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {security.topPaths.map((item) => (
                <div key={item.path} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-mono text-ink" title={item.path}>
                      {item.path}
                    </span>
                    <span className="shrink-0 font-mono font-medium tabular-nums text-ink-2">
                      {item.count}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                    <div
                      className="h-full rounded-full bg-info/80"
                      style={{ width: `${Math.max(8, (item.count / maxPath) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Tabla detallada de eventos */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Bitácora de eventos perimetrales"
          description="Registros capturados desde Cloudflare Firewall, Bot Management, Rate Limiting y tu SDK."
          action={
            filteredEvents.length > 0 ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => exportSecurityEventsToCsv(filteredEvents)}
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => exportSecurityEventsToJson(filteredEvents)}
                >
                  <Download className="h-3.5 w-3.5" />
                  JSON
                </Button>
              </>
            ) : undefined
          }
        />

        {availableActions.length > 0 && (
          <div className="border-b border-line bg-surface-2 px-5 py-2.5">
            <Segmented
              options={filterOptions}
              value={actionFilter}
              onChange={setActionFilter}
            />
          </div>
        )}

        {filteredEvents.length === 0 ? (
          <EmptyState
            icon={Shield}
            title="Sin eventos perimetrales"
            description="No hay bloqueos o retos registrados para el filtro seleccionado."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line bg-surface-2 text-[11px] font-medium text-ink-3">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Fecha y hora</th>
                  <th className="px-4 py-2.5 font-medium">Dominio</th>
                  <th className="px-4 py-2.5 font-medium">Acción</th>
                  <th className="px-4 py-2.5 font-medium">Origen</th>
                  <th className="px-4 py-2.5 font-medium">Petición</th>
                  <th className="px-5 py-2.5 font-medium">Fuente / Regla</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono text-[12px]">
                {filteredEvents.map((ev) => {
                  const tone = getActionTone(ev.action);
                  return (
                    <tr key={ev.id} className="transition-colors hover:bg-hover/50">
                      <td className="whitespace-nowrap px-5 py-2.5 tabular-nums text-ink-3">
                        {new Date(ev.occurred_at).toLocaleString("es-MX")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink">
                        {ev.host ?? siteMap.get(ev.site_id) ?? ev.site_id}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <Badge tone={tone} className="font-mono">
                          {ev.action}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">
                        {ev.client_ip ?? "—"}
                        {ev.country ? ` · ${ev.country}` : ""}
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 text-ink">
                        <span className="text-ink-3">{ev.method ?? "REQ"} </span>
                        {ev.path ?? "/"}
                      </td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-ink-3">
                        {ev.rule_source ?? ev.source}
                        {ev.rule_id ? ` · ${ev.rule_id}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
