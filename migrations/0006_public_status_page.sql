-- =============================================================================
--  @license MIT
--  @project UMBRAL — Private Perimeter & Incident Observatory
--  @module  migrations/0006_public_status_page.sql
--
--  Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
--
--  This source code is licensed under the MIT License found in the
--  LICENSE file in the root directory of this source tree.
--
--  SPDX-License-Identifier: MIT
-- =============================================================================

-- ============================================================================
-- Migración 0006 — Página Pública de Estado (`status.dominio.com`)
-- ============================================================================
-- Almacena comunicaciones públicas de incidencias (con línea de tiempo de
-- actualizaciones) y ventanas de mantenimiento programado.
-- Los datos internos privados (WAF, IPs, cabeceras, notas SRE) permanecen
-- aislados en sus tablas originales y nunca se exponen aquí.

-- 1. Incidencias públicas editoriales (publicadas por el equipo en status.dominio.com)
CREATE TABLE IF NOT EXISTS public_incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  impact TEXT NOT NULL DEFAULT 'minor',       -- 'none' | 'minor' | 'major' | 'critical'
  status TEXT NOT NULL DEFAULT 'investigating', -- 'investigating' | 'identified' | 'monitoring' | 'resolved'
  affected_components_json TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_public_incidents_status_time
  ON public_incidents (status, updated_at DESC);

-- 2. Actualizaciones cronológicas por incidencia pública
CREATE TABLE IF NOT EXISTS public_incident_updates (
  id TEXT PRIMARY KEY,
  incident_id TEXT NOT NULL,
  status TEXT NOT NULL,                       -- 'investigating' | 'identified' | 'monitoring' | 'resolved'
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_public_incident_updates_inc
  ON public_incident_updates (incident_id, created_at DESC);

-- 3. Ventanas de mantenimiento programado
CREATE TABLE IF NOT EXISTS scheduled_maintenances (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',   -- 'scheduled' | 'in_progress' | 'completed'
  affected_components_json TEXT NOT NULL DEFAULT '[]',
  scheduled_for TEXT NOT NULL,
  scheduled_until TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scheduled_maintenances_status
  ON scheduled_maintenances (status, scheduled_for DESC);
