/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/layout/CommandPalette.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Paleta de comandos (`Ctrl/⌘ + K`): navegación, acciones operativas y
 * accesos directos a cada sitio, completamente operable con teclado.
 */

import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { IconComponent } from "../../constants/status-meta";
import { Kbd, cx } from "../ui/primitives";

export interface CommandItem {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: IconComponent;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  commands: CommandItem[];
}

export function CommandPalette({ open, onClose, commands }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) =>
      `${c.label} ${c.hint ?? ""} ${c.group}`.toLowerCase().includes(q)
    );
  }, [commands, query]);

  if (!open) return null;

  function execute(command: CommandItem) {
    onClose();
    command.run();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const command = filtered[activeIndex];
      if (command) execute(command);
    }
  }

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        className="animate-scale-in relative w-full max-w-xl overflow-hidden rounded-xl border border-line-strong bg-surface shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search className="h-4 w-4 shrink-0 text-ink-3" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Escribe un comando, sección o dominio…"
            className="h-12 w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-10 text-center text-[13px] text-ink-3">
              Sin resultados para “{query}”.
            </p>
          ) : (
            filtered.map((command, index) => {
              const Icon = command.icon;
              const showGroup = command.group !== lastGroup;
              lastGroup = command.group;
              const isActive = index === activeIndex;

              return (
                <div key={command.id}>
                  {showGroup && (
                    <p className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-ink-3">
                      {command.group}
                    </p>
                  )}
                  <button
                    type="button"
                    ref={isActive ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => execute(command)}
                    className={cx(
                      "flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13px] transition-colors",
                      isActive ? "bg-hover text-ink" : "text-ink-2"
                    )}
                  >
                    <Icon className={cx("h-4 w-4 shrink-0", isActive ? "text-ink" : "text-ink-3")} />
                    <span className="truncate">{command.label}</span>
                    {command.hint && (
                      <span className="ml-auto truncate pl-3 text-xs text-ink-3">{command.hint}</span>
                    )}
                    {isActive && (
                      <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-4 border-t border-line bg-surface-2 px-4 py-2 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> navegar
          </span>
          <span className="inline-flex items-center gap-1">
            <Kbd>↵</Kbd> ejecutar
          </span>
          <span className="ml-auto">{filtered.length} comando(s)</span>
        </div>
      </div>
    </div>
  );
}
