/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/utils/health.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import type { OverviewResponse } from "../types/dashboard.types";

export interface HealthScores {
  /** Disponibilidad global de las últimas 24 h (0-100). */
  uptime: number;
  /** Promedio de higiene de cabeceras HTTP (0-100). */
  headers: number;
  /** Índice de defensa / calma operativa (15-100). */
  defense: number;
  /** Índice perimetral ponderado: 45% UP + 25% HDR + 30% DEF. */
  index: number;
}

export function computeHealthScores(overview: OverviewResponse): HealthScores {
  const uptime = overview.kpis.globalUptime24h ?? 100;
  const headers =
    overview.sites.length > 0
      ? Math.round(
          overview.sites.reduce((acc, s) => acc + s.securityScore, 0) / overview.sites.length
        )
      : 100;

  const { criticalIncidents, openIncidents } = overview.kpis;
  const penalty = Math.min(
    65,
    criticalIncidents * 28 + Math.max(0, openIncidents - criticalIncidents) * 8
  );
  const defense = Math.max(15, 100 - penalty);
  const index = Math.round(uptime * 0.45 + headers * 0.25 + defense * 0.3);

  return { uptime, headers, defense, index };
}
