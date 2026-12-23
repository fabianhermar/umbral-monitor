/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/types/status.types.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

export type PublicComponentKind = "web" | "api" | "tool" | "infra" | "service";

export type PublicComponentStatus =
  | "operational"
  | "degraded_performance"
  | "partial_outage"
  | "major_outage"
  | "under_maintenance";

export type PublicIncidentImpact = "none" | "minor" | "major" | "critical";
export type PublicIncidentStatus = "investigating" | "identified" | "monitoring" | "resolved";
export type MaintenanceStatus = "scheduled" | "in_progress" | "completed";

export interface PublicDailyBar {
  date: string;
  status: "operational" | "degraded" | "outage" | "maintenance" | "no_data";
  uptimePct: number | null;
  totalChecks: number;
  failedChecks: number;
  avgLatencyMs: number | null;
  incidentsCount?: number;
  incidentSummary?: string | null;
  incidentDetails?: string[];
}

export interface PublicServiceComponent {
  id: string;
  siteId: string;
  name: string;
  domain: string;
  description: string;
  group: string;
  kind: PublicComponentKind;
  status: PublicComponentStatus;
  uptime24h: number | null;
  uptime30d: number | null;
  uptime90d: number | null;
  avgLatencyMs: number | null;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  dailyHistory: PublicDailyBar[];
}

export interface PublicServiceGroup {
  name: string;
  status: PublicComponentStatus;
  uptime90d: number | null;
  components: PublicServiceComponent[];
}

export interface PublicIncidentTimelineItem {
  id: string;
  status: PublicIncidentStatus;
  message: string;
  createdAt: string;
}

export interface PublicIncidentView {
  id: string;
  title: string;
  impact: PublicIncidentImpact;
  status: PublicIncidentStatus;
  source: "manual" | "automated";
  affectedComponents: Array<{ id: string; name: string }>;
  startedAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  durationMinutes: number | null;
  updates: PublicIncidentTimelineItem[];
}

export interface PublicMaintenanceView {
  id: string;
  title: string;
  description: string;
  status: MaintenanceStatus;
  affectedComponents: Array<{ id: string; name: string }>;
  scheduledFor: string;
  scheduledUntil: string;
}

export interface PublicLatencyPoint {
  bucket: string;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  availabilityPct: number | null;
}

export interface PublicStatusSummary {
  page: {
    title: string;
    subtitle: string;
    brandUrl: string | null;
    statusDomain: string;
    timezone: string;
    updatedAt: string;
    isDemo: boolean;
  };
  overallStatus: PublicComponentStatus;
  overallMessage: string;
  metrics: {
    uptime90d: number | null;
    uptime30d: number | null;
    uptime24h: number | null;
    avgLatencyMs: number | null;
    operationalCount: number;
    totalComponents: number;
    activeIncidentsCount: number;
    activeMaintenancesCount: number;
  };
  groups: PublicServiceGroup[];
  latencySeries: PublicLatencyPoint[];
  activeIncidents: PublicIncidentView[];
  pastIncidents: PublicIncidentView[];
  maintenances: PublicMaintenanceView[];
}
