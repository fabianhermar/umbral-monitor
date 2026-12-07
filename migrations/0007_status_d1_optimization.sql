-- =============================================================================
--  @license MIT
--  @project UMBRAL — Private Perimeter & Incident Observatory
--  @module  migrations/0007_status_d1_optimization.sql
--
--  Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
--
--  This source code is licensed under the MIT License found in the
--  LICENSE file in the root directory of this source tree.
--
--  SPDX-License-Identifier: MIT
-- =============================================================================

-- ============================================================================
-- Migración 0007 — Rollups diarios de Uptime e Índice para Estado Público
-- ============================================================================
-- Evita escanear cientos de miles de filas de `uptime_checks` al cargar
-- `/api/status/summary`, `/status.json`, `/badge.svg` y `/rss.xml`.
-- Mantiene 1 fila por sitio y día (~90 filas/sitio para 90 días) reduciendo
-- >99% las lecturas de filas en el plan gratuito de Cloudflare D1.

CREATE TABLE IF NOT EXISTS uptime_daily_rollups (
  site_id TEXT NOT NULL,
  day TEXT NOT NULL,                 -- 'YYYY-MM-DD' (UTC)
  total_checks INTEGER NOT NULL DEFAULT 0,
  ok_checks INTEGER NOT NULL DEFAULT 0,
  latency_sum_ms INTEGER NOT NULL DEFAULT 0,
  latency_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (site_id, day)
);

CREATE INDEX IF NOT EXISTS idx_uptime_daily_rollups_day
  ON uptime_daily_rollups (day DESC);

-- Índice compuesto para incidencias automáticas de disponibilidad en el panel público
CREATE INDEX IF NOT EXISTS idx_incidents_category_status_started
  ON incidents (category, status, started_at DESC);

-- Backfill inicial desde `uptime_checks` existente (idempotente)
INSERT OR REPLACE INTO uptime_daily_rollups
  (site_id, day, total_checks, ok_checks, latency_sum_ms, latency_count)
SELECT
  site_id,
  substr(checked_at, 1, 10) AS day,
  COUNT(*) AS total_checks,
  SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_checks,
  SUM(CASE WHEN ok = 1 THEN latency_ms ELSE 0 END) AS latency_sum_ms,
  SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS latency_count
FROM uptime_checks
GROUP BY site_id, substr(checked_at, 1, 10);
