/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/hooks/useKeyboardShortcuts.ts
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Atajos globales:
 *  - `Ctrl/⌘ + K`: abre o cierra la paleta de comandos (también desde inputs).
 *  - `Esc`: cierra paneles, modales y la paleta.
 *  - `?`: abre o cierra la guía de métricas.
 *  - `R`: refresca los datos del observatorio.
 */

import { useEffect } from "react";

interface ShortcutHandlers {
  onEscape: () => void;
  onToggleGlossary: () => void;
  onRefresh: () => void;
  onToggleCommandPalette: () => void;
}

export function useKeyboardShortcuts({
  onEscape,
  onToggleGlossary,
  onRefresh,
  onToggleCommandPalette,
}: ShortcutHandlers): void {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      if (e.key === "Escape") {
        onEscape();
        return;
      }

      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key === "?") {
        onToggleGlossary();
      } else if ((e.key === "r" || e.key === "R") && !e.metaKey && !e.ctrlKey && !e.altKey) {
        onRefresh();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onEscape, onToggleGlossary, onRefresh, onToggleCommandPalette]);
}
