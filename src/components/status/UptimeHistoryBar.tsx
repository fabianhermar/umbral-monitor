/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/status/UptimeHistoryBar.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { useState } from "react";
import { STATUS_I18N, type StatusLang } from "../../constants/status-i18n";
import type { PublicDailyBar } from "../../types/status.types";
import { cx } from "../ui/primitives";

interface UptimeHistoryBarProps {
  bars: PublicDailyBar[];
  uptime90d: number | null;
  lang: StatusLang;
}

function formatDayLabel(isoDate: string, locale: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const BAR_COLOR: Record<PublicDailyBar["status"], string> = {
  operational: "bg-ok/85 hover:bg-ok",
  degraded: "bg-warn/90 hover:bg-warn",
  outage: "bg-crit/90 hover:bg-crit",
  no_data: "bg-line-strong/60 hover:bg-ink-3/50",
};

export function UptimeHistoryBar({ bars, uptime90d, lang }: UptimeHistoryBarProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const activeBar = hoveredIdx !== null ? bars[hoveredIdx] ?? null : null;
  const t = STATUS_I18N[lang];

  return (
    <div className="relative mt-3 select-none">
      {/* Tooltip flotante del día inspeccionado */}
      {activeBar && hoveredIdx !== null && (
        <div
          role="tooltip"
          className="animate-fade-in pointer-events-none absolute -top-20 z-20 w-56 -translate-x-1/2 rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs shadow-[var(--shadow-elevated)]"
          style={{
            left: `${Math.min(86, Math.max(14, ((hoveredIdx + 0.5) / Math.max(1, bars.length)) * 100))}%`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium text-ink">
              {formatDayLabel(activeBar.date, t.locale)}
            </span>
            <span
              className={cx(
                "font-mono text-[11px] font-semibold tabular-nums",
                activeBar.status === "operational"
                  ? "text-ok"
                  : activeBar.status === "degraded"
                    ? "text-warn"
                    : activeBar.status === "outage"
                      ? "text-crit"
                      : "text-ink-3"
              )}
            >
              {activeBar.uptimePct !== null ? `${activeBar.uptimePct.toFixed(2)}%` : "—"}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-ink-2">
            <span>{t.uptimeBar.statusLabels[activeBar.status]}</span>
            {activeBar.avgLatencyMs !== null && (
              <span className="font-mono tabular-nums text-ink-3">{activeBar.avgLatencyMs} ms</span>
            )}
          </div>
          {activeBar.failedChecks > 0 && (
            <div className="mt-0.5 text-[10.5px] text-crit">
              {t.uptimeBar.failedChecks(activeBar.failedChecks, activeBar.totalChecks)}
            </div>
          )}
        </div>
      )}

      {/* Tira de 90 barras diarias */}
      <div
        className="flex h-7 items-stretch gap-[2px]"
        onMouseLeave={() => setHoveredIdx(null)}
        aria-label={t.uptimeBar.ariaLabel}
      >
        {bars.map((bar, idx) => {
          const hiddenOnMobile = idx < bars.length - 30 ? "hidden sm:block" : "block";
          const hiddenOnTablet =
            idx < bars.length - 60 ? "hidden md:block" : hiddenOnMobile;
          return (
            <button
              key={bar.date}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${formatDayLabel(bar.date, t.locale)}: ${
                bar.uptimePct !== null ? `${bar.uptimePct}%` : t.uptimeBar.noData
              }`}
              className={cx(
                "flex-1 rounded-[2px] transition-all duration-150 focus:outline-none focus:ring-1 focus:ring-ink",
                hiddenOnTablet,
                BAR_COLOR[bar.status],
                hoveredIdx === idx && "scale-y-110 brightness-110"
              )}
            />
          );
        })}
      </div>

      {/* Leyenda inferior */}
      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-3">
        <span className="hidden md:inline">{t.uptimeBar.daysAgo90}</span>
        <span className="hidden sm:inline md:hidden">{t.uptimeBar.daysAgo60}</span>
        <span className="sm:hidden">{t.uptimeBar.daysAgo30}</span>

        <div className="mx-3 h-px flex-1 bg-line" />

        <span className="font-mono text-[11px] tabular-nums text-ink-2">
          {uptime90d !== null
            ? t.uptimeBar.uptimeSummary(uptime90d.toFixed(2))
            : t.uptimeBar.activeMonitoring}
        </span>

        <div className="mx-3 h-px flex-1 bg-line" />

        <span>{t.uptimeBar.today}</span>
      </div>
    </div>
  );
}
