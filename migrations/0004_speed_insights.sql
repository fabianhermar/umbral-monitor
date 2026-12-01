-- =============================================================================
--  @license MIT
--  @project UMBRAL — Private Perimeter & Incident Observatory
--  @module  migrations/0004_speed_insights.sql
--
--  Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
--
--  This source code is licensed under the MIT License found in the
--  LICENSE file in the root directory of this source tree.
--
--  SPDX-License-Identifier: MIT
-- =============================================================================

-- ============================================================================
-- Migración 0004 — Speed Insights y Core Web Vitals Reales (RUM Zero-Cookie)
-- ============================================================================

CREATE TABLE IF NOT EXISTS web_vitals_events (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  host TEXT NOT NULL,
  path TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'XX',
  device_type TEXT NOT NULL DEFAULT 'desktop', -- 'desktop' | 'mobile' | 'tablet'
  browser TEXT NOT NULL DEFAULT 'Otro',
  os TEXT NOT NULL DEFAULT 'Otro',
  connection_type TEXT,                        -- '4g' | '3g' | '2g' | 'slow-2g'
  lcp_ms REAL,                                 -- Largest Contentful Paint (ms)
  fcp_ms REAL,                                 -- First Contentful Paint (ms)
  inp_ms REAL,                                 -- Interaction to Next Paint (ms)
  cls_score REAL,                              -- Cumulative Layout Shift (adimensional)
  ttfb_ms REAL,                                -- Time to First Byte (ms)
  load_ms REAL                                 -- Carga completa DOM / ventana (ms)
);

CREATE INDEX IF NOT EXISTS idx_vitals_site_time
  ON web_vitals_events (site_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_vitals_time
  ON web_vitals_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_vitals_site_device_time
  ON web_vitals_events (site_id, device_type, occurred_at DESC);
