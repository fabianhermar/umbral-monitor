/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/modals/GlossaryDrawer.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Guía de métricas y glosario interactivo (`GlossaryDrawer`).
 * Explica los 30 conceptos, estados, siglas (`UP`, `HDR`, `DEF`, `P50`, `P95`,
 * `MTTR`, `SLA`), códigos `52x` y controles criptográficos de UMBRAL.
 */

import { BookOpen, Search } from "lucide-react";
import { useMemo, useState } from "react";
import {
  GLOSSARY_ENTRIES,
  GLOSSARY_GROUPS,
  type GlossaryGroup,
} from "../../constants/glossary";
import { Drawer } from "../ui/Overlay";
import { EmptyState, Kbd, TextInput, cx } from "../ui/primitives";

interface GlossaryDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function GlossaryDrawer({ open, onClose }: GlossaryDrawerProps) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<GlossaryGroup | "all">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GLOSSARY_ENTRIES.filter((entry) => {
      if (group !== "all" && entry.group !== group) return false;
      if (!q) return true;
      return (
        entry.term.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        (entry.shortTag?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, group]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      eyebrow="Manual de referencia"
      title="Guía de métricas y estados"
      subtitle="Significado de cada indicador, sigla operativa, categoría y capa defensiva."
      footer={
        <div className="flex w-full items-center justify-between text-xs text-ink-3">
          <span>{filtered.length} concepto(s)</span>
          <span className="inline-flex items-center gap-1">
            Atajo <Kbd>?</Kbd>
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Buscador y filtros */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
            <TextInput
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar: HDR, DEF, degradado, 522, P95, HMAC, SLA…"
              className="pl-8"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {GLOSSARY_GROUPS.map((g) => {
              const active = group === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  className={cx(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "bg-ink text-ink-inverse"
                      : "border border-line bg-inset text-ink-2 hover:text-ink"
                  )}
                >
                  {g.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tarjetas de definición */}
        {filtered.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Sin coincidencias"
            description={`No se encontraron términos para «${query}».`}
          />
        ) : (
          <div className="space-y-2.5">
            {filtered.map((entry) => (
              <article
                key={entry.key}
                className="rounded-xl border border-line bg-surface-2 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-ink">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: entry.accent ?? "var(--ink-muted)" }}
                    />
                    {entry.term}
                  </h3>
                  {entry.shortTag && (
                    <span
                      className="rounded bg-inset px-2 py-0.5 text-[10.5px] font-medium"
                      style={{ color: entry.accent ?? "var(--ink-secondary)" }}
                    >
                      {entry.shortTag}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-xs font-medium text-ink">{entry.summary}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-2">{entry.details}</p>
              </article>
            ))}
          </div>
        )}
      </div>
    </Drawer>
  );
}
