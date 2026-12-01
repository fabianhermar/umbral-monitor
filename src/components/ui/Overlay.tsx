/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/ui/Overlay.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Contenedores superpuestos unificados:
 *  - `Drawer`: panel lateral derecho (inspectores y guías).
 *  - `Modal`: ventana centrada (configuración e integraciones).
 * El cierre con `Esc` se gestiona globalmente en `useKeyboardShortcuts`.
 */

import { X } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton, cx } from "./primitives";

interface OverlayBaseProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  headerAction?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

interface DrawerProps extends OverlayBaseProps {
  size?: "md" | "lg";
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  headerAction,
  footer,
  size = "md",
  children,
}: DrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />
      <aside
        role="dialog"
        aria-modal="true"
        className={cx(
          "animate-slide-in relative flex h-full w-full flex-col border-l border-line bg-surface shadow-2xl",
          size === "lg" ? "max-w-2xl" : "max-w-xl"
        )}
      >
        <header className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="mb-1.5 text-xs font-medium text-ink-3">{eyebrow}</div>}
            <h2 className="text-base leading-snug font-semibold text-ink">{title}</h2>
            {subtitle && <div className="mt-1.5 text-[13px] text-ink-3">{subtitle}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerAction}
            <IconButton label="Cerrar (Esc)" onClick={onClose}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2 px-6 py-3">
            {footer}
          </footer>
        )}
      </aside>
    </div>
  );
}

interface ModalProps extends OverlayBaseProps {
  size?: "md" | "lg";
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  eyebrow,
  headerAction,
  footer,
  size = "md",
  children,
}: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="animate-fade-in absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          "animate-scale-in relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl",
          size === "lg" ? "max-w-3xl" : "max-w-2xl"
        )}
      >
        <header className="flex items-start gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 flex-1">
            {eyebrow && <div className="mb-1.5 text-xs font-medium text-ink-3">{eyebrow}</div>}
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            {subtitle && <div className="mt-1 text-[13px] text-ink-3">{subtitle}</div>}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerAction}
            <IconButton label="Cerrar (Esc)" onClick={onClose}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {footer && (
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-2 px-6 py-3">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
