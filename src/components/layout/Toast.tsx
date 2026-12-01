/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/layout/Toast.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { CheckCircle2, X } from "lucide-react";
import { useEffect } from "react";
import { IconButton } from "../ui/primitives";

interface ToastProps {
  message: string;
  onClose: () => void;
}

/** Notificación flotante no intrusiva con cierre automático a los 6 s. */
export function Toast({ message, onClose }: ToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 6000);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-rise fixed right-4 bottom-4 z-[70] flex w-[calc(100vw-2rem)] max-w-sm items-start gap-3 rounded-xl border border-line-strong bg-surface p-3.5 shadow-2xl"
    >
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
      <p className="flex-1 text-[13px] leading-snug text-ink">{message}</p>
      <IconButton label="Cerrar notificación" className="-m-1.5 h-7 w-7" onClick={onClose}>
        <X className="h-3.5 w-3.5" />
      </IconButton>
    </div>
  );
}
