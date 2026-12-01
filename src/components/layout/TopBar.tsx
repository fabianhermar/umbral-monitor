/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/layout/TopBar.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { Menu, Play, RefreshCw, Search } from "lucide-react";
import { Button, IconButton, Kbd, cx } from "../ui/primitives";

interface TopBarProps {
  title: string;
  subtitle: string;
  onOpenMobileNav: () => void;
  onOpenCommandPalette: () => void;
  onRefresh: () => void;
  onRunScan: () => void;
  isRefreshing: boolean;
  isRunningScan: boolean;
}

const IS_MAC =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.userAgent);

export function TopBar({
  title,
  subtitle,
  onOpenMobileNav,
  onOpenCommandPalette,
  onRefresh,
  onRunScan,
  isRefreshing,
  isRunningScan,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-canvas/80 px-4 backdrop-blur-md sm:px-6">
      <IconButton label="Abrir menú" className="lg:hidden" onClick={onOpenMobileNav}>
        <Menu className="h-4 w-4" />
      </IconButton>

      <div className="min-w-0">
        <h1 className="truncate text-sm font-semibold text-ink">{title}</h1>
        <p className="truncate text-xs text-ink-3">{subtitle}</p>
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden h-8 w-60 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2 md:flex"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Buscar o ejecutar…</span>
          <span className="ml-auto flex items-center gap-0.5">
            <Kbd>{IS_MAC ? "⌘" : "Ctrl"}</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>

        <IconButton label="Buscar o ejecutar" className="md:hidden" onClick={onOpenCommandPalette}>
          <Search className="h-4 w-4" />
        </IconButton>

        <IconButton label="Refrescar datos (R)" onClick={onRefresh} disabled={isRefreshing}>
          <RefreshCw className={cx("h-4 w-4", isRefreshing && "animate-spin")} />
        </IconButton>

        <Button variant="primary" onClick={onRunScan} disabled={isRunningScan}>
          <Play className={cx("h-3.5 w-3.5 fill-current", isRunningScan && "animate-pulse")} />
          <span className="hidden sm:inline">
            {isRunningScan ? "Escaneando…" : "Ejecutar escaneo"}
          </span>
        </Button>
      </div>
    </header>
  );
}
