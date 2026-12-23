/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/services/status.client.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Cliente HTTP público para `/api/status/*` (cero credenciales requeridas)
 * más utilidades administrativas para publicar comunicados desde el panel privado.
 */

import { STORAGE_KEYS } from "../constants/storage";
import type {
  MaintenanceStatus,
  PublicIncidentImpact,
  PublicIncidentStatus,
  PublicLatencyPoint,
  PublicStatusSummary,
} from "../types/status.types";

export async function fetchPublicStatusSummary(): Promise<PublicStatusSummary> {
  const res = await fetch("/api/status/summary", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `No se pudo cargar el estado público (${res.status})`);
  }
  return (await res.json()) as PublicStatusSummary;
}

export async function fetchPublicLatencySeries(
  componentId: string,
  hours: number
): Promise<PublicLatencyPoint[]> {
  const params = new URLSearchParams({
    componentId,
    hours: String(hours),
  });
  const res = await fetch(`/api/status/latency?${params.toString()}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`No se pudo cargar la serie de latencia (${res.status})`);
  }
  const data = (await res.json()) as { series: PublicLatencyPoint[] };
  return data.series;
}

async function adminStatusRequest<T>(path: string, init: RequestInit): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const apiKey =
    typeof window !== "undefined"
      ? window.sessionStorage.getItem(STORAGE_KEYS.API_KEY_SESSION)
      : null;
  if (apiKey) {
    headers.set("X-Dashboard-Key", apiKey);
  }
  const res = await fetch(`/api/dashboard${path}`, {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Error HTTP ${res.status}`);
  }
  return data;
}

export function publishPublicIncident(payload: {
  title: string;
  message: string;
  impact: PublicIncidentImpact;
  status: PublicIncidentStatus;
  affectedComponents: string[];
}) {
  return adminStatusRequest<{ ok: boolean }>("/status/incidents", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postPublicIncidentUpdate(
  incidentId: string,
  payload: { status: PublicIncidentStatus; message: string }
) {
  return adminStatusRequest<{ ok: boolean }>(`/status/incidents/${encodeURIComponent(incidentId)}/updates`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function schedulePublicMaintenance(payload: {
  title: string;
  description: string;
  status: MaintenanceStatus;
  affectedComponents: string[];
  scheduledFor: string;
  scheduledUntil: string;
}) {
  return adminStatusRequest<{ ok: boolean }>("/status/maintenances", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
