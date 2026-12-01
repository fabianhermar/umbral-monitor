/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/constants/status-meta.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Diccionario único de etiquetas, tonos e iconos para estados de sitio,
 * severidades, estados de incidencia y categorías. Evita duplicar mapas en
 * cada componente y garantiza consistencia visual en toda la interfaz.
 */

import { AlertOctagon, Ban, Bug, Flame, Rocket, ShieldAlert, WifiOff } from "lucide-react";
import type {
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
  SiteOperationalStatus,
} from "../types/dashboard.types";
import type { Tone } from "../types/ui.types";

export type IconComponent = typeof WifiOff;

interface LabelTone {
  label: string;
  tone: Tone;
}

/** Variable CSS de cada tono, útil para SVG y estilos en línea. */
export const TONE_VAR: Record<Tone, string> = {
  ok: "var(--signal-mint)",
  warn: "var(--signal-ochre)",
  crit: "var(--signal-crimson)",
  info: "var(--signal-cobalt)",
  accent: "var(--signal-vermilion)",
  neutral: "var(--ink-muted)",
};

export const SITE_STATUS_META: Record<SiteOperationalStatus, LabelTone> = {
  up: { label: "Operativo", tone: "ok" },
  degraded: { label: "Degradado", tone: "warn" },
  down: { label: "Caído", tone: "crit" },
  under_attack: { label: "Bajo ataque", tone: "accent" },
  unknown: { label: "Sin datos", tone: "neutral" },
};

export const SEVERITY_META: Record<IncidentSeverity, LabelTone> = {
  critical: { label: "Crítica", tone: "crit" },
  high: { label: "Alta", tone: "accent" },
  medium: { label: "Media", tone: "warn" },
  low: { label: "Baja", tone: "neutral" },
};

export const INCIDENT_STATUS_META: Record<IncidentStatus, LabelTone> = {
  open: { label: "Abierta", tone: "crit" },
  investigating: { label: "Investigando", tone: "warn" },
  resolved: { label: "Resuelta", tone: "ok" },
};

export const CATEGORY_ORDER: IncidentCategory[] = [
  "downtime",
  "attack",
  "block",
  "security",
  "error",
  "deployment",
];

export const CATEGORY_META: Record<IncidentCategory, LabelTone & { icon: IconComponent }> = {
  downtime: { label: "Caída", tone: "crit", icon: WifiOff },
  attack: { label: "Ataque", tone: "accent", icon: Flame },
  block: { label: "Bloqueo", tone: "warn", icon: Ban },
  security: { label: "Seguridad", tone: "info", icon: ShieldAlert },
  error: { label: "Error de app", tone: "crit", icon: Bug },
  deployment: { label: "Despliegue", tone: "info", icon: Rocket },
};

const FALLBACK_CATEGORY: LabelTone & { icon: IconComponent } = {
  label: "Otro",
  tone: "neutral",
  icon: AlertOctagon,
};

export function getCategoryMeta(category: string): LabelTone & { icon: IconComponent } {
  return (CATEGORY_META as Record<string, LabelTone & { icon: IconComponent }>)[category] ??
    FALLBACK_CATEGORY;
}

export function getSeverityMeta(severity: string): LabelTone {
  return (SEVERITY_META as Record<string, LabelTone>)[severity] ?? SEVERITY_META.low;
}

export function getIncidentStatusMeta(status: string): LabelTone {
  return (INCIDENT_STATUS_META as Record<string, LabelTone>)[status] ?? INCIDENT_STATUS_META.open;
}

export function getSiteStatusMeta(status: string): LabelTone {
  return (SITE_STATUS_META as Record<string, LabelTone>)[status] ?? SITE_STATUS_META.unknown;
}

/** Tono visual para acciones de mitigación del firewall o del SDK. */
export function getActionTone(action: string): Tone {
  if (action === "block") return "crit";
  if (action === "rate_limit") return "accent";
  if (action.includes("challenge")) return "warn";
  return "info";
}
