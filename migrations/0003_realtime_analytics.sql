-- =============================================================================
--  @license MIT
--  @project UMBRAL — Private Perimeter & Incident Observatory
--  @module  migrations/0003_realtime_analytics.sql
--
--  Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
--
--  This source code is licensed under the MIT License found in the
--  LICENSE file in the root directory of this source tree.
--
--  SPDX-License-Identifier: MIT
-- =============================================================================

-- ============================================================================
-- Migración 0003 — Analíticas Privadas de Audiencia en Tiempo Real (Zero-Cookie)
-- ============================================================================

-- 1. Eventos anónimos de audiencia real (pageviews y heartbeats de sesión activa)
CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,                 -- Hash diario irreversible (sin IP ni cookies)
  event_type TEXT NOT NULL DEFAULT 'pageview', -- 'pageview' | 'heartbeat'
  host TEXT NOT NULL,
  path TEXT NOT NULL,
  referrer_source TEXT NOT NULL DEFAULT 'Directo',
  utm_source TEXT,
  country TEXT NOT NULL DEFAULT 'XX',
  city TEXT,
  region TEXT,
  continent TEXT,
  device_type TEXT NOT NULL DEFAULT 'desktop', -- 'desktop' | 'mobile' | 'tablet'
  browser TEXT NOT NULL DEFAULT 'Otro',
  os TEXT NOT NULL DEFAULT 'Otro',
  screen_width INTEGER,
  language TEXT
);

CREATE INDEX IF NOT EXISTS idx_analytics_site_time
  ON analytics_events (site_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_time
  ON analytics_events (occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_visitor_time
  ON analytics_events (visitor_hash, occurred_at DESC);

-- 2. Buckets de tráfico y caché en el borde sincronizados desde Cloudflare GraphQL
CREATE TABLE IF NOT EXISTS edge_traffic_buckets (
  bucket_id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  bucket_time TEXT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0,
  cached_requests INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  threats INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_edge_traffic_site_time
  ON edge_traffic_buckets (site_id, bucket_time DESC);
