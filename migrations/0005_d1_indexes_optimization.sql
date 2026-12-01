-- =============================================================================
--  @license MIT
--  @project UMBRAL — Private Perimeter & Incident Observatory
--  @module  migrations/0005_d1_indexes_optimization.sql
--
--  Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
--
--  This source code is licensed under the MIT License found in the
--  LICENSE file in the root directory of this source tree.
--
--  SPDX-License-Identifier: MIT
-- =============================================================================

-- ============================================================================
-- Migración 0005 — Índices temporales para eliminar Full Table Scans en D1
-- ============================================================================
-- Evita que las consultas globales por rango de fecha y la purga diaria lean
-- toda la tabla completa (reduce > 98% las lecturas de filas en el plan Free).

CREATE INDEX IF NOT EXISTS idx_uptime_checked_at
  ON uptime_checks (checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_sec_events_occurred_at
  ON security_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_incidents_status_started
  ON incidents (status, started_at DESC);
