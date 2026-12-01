/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/ui/InfoTip.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Tooltip contextual en portal (`document.body` + `position: fixed`).
 * Evita recortes por `overflow-hidden` o contextos de apilamiento y ajusta
 * automáticamente su posición dentro de los márgenes de la ventana.
 */

import { HelpCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getGlossaryEntry } from "../../constants/glossary";
import { cx } from "./primitives";

interface InfoTipProps {
  glossaryKey: string;
  align?: "left" | "right" | "center";
  size?: "sm" | "xs";
}

interface PopoverCoords {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

const POPOVER_WIDTH = 288;
const VIEWPORT_MARGIN = 12;

export function InfoTip({ glossaryKey, align = "center", size = "xs" }: InfoTipProps) {
  const entry = getGlossaryEntry(glossaryKey);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);

    let left = rect.left + rect.width / 2 - width / 2;
    if (align === "left") {
      left = rect.left;
    } else if (align === "right") {
      left = rect.right - width;
    }

    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - width - VIEWPORT_MARGIN));

    const estimatedHeight = 155;
    const openAbove = rect.top >= estimatedHeight + 16;
    const top = openAbove ? rect.top - 8 : rect.bottom + 8;

    setCoords({
      top,
      left,
      placement: openAbove ? "top" : "bottom",
    });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleScrollOrResize() {
      updatePosition();
    }

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  if (!entry) return null;

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => {
        updatePosition();
        setOpen(true);
      }}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => {
        e.stopPropagation();
        updatePosition();
        setOpen((v) => !v);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`¿Qué significa ${entry.term}?`}
        className={cx(
          "inline-flex items-center justify-center rounded-full text-ink-3 transition-colors hover:text-ink focus:outline-none",
          size === "sm" ? "h-4 w-4" : "h-3.5 w-3.5"
        )}
      >
        <HelpCircle className={size === "sm" ? "h-3.5 w-3.5" : "h-3 w-3"} />
      </button>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            role="tooltip"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            onClick={(e) => e.stopPropagation()}
            className="umbral-panel fixed z-[9999] w-72 max-w-[calc(100vw-24px)] rounded-xl border border-line-strong bg-surface p-3.5 text-left"
            style={{
              top: coords.top,
              left: coords.left,
              transform: coords.placement === "top" ? "translateY(-100%)" : "none",
              boxShadow: "var(--shadow-elevated)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold text-ink">{entry.term}</span>
              {entry.shortTag && (
                <span
                  className="shrink-0 rounded bg-inset px-1.5 py-0.5 text-[10px] font-medium"
                  style={{ color: entry.accent ?? "var(--ink-secondary)" }}
                >
                  {entry.shortTag}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs font-medium leading-snug text-ink">{entry.summary}</p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-2">{entry.details}</p>
          </div>,
          document.body
        )}
    </span>
  );
}
