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

import { useEffect, useRef, useState } from "react";
import { STATUS_I18N, type StatusLang } from "../../constants/status-i18n";
import type { PublicDailyBar } from "../../types/status.types";
import { cx } from "../ui/primitives";

interface UptimeHistoryBarProps {
  bars: PublicDailyBar[];
  uptime90d: number | null;
  lang: StatusLang;
}

const OPEN_DELAY_MS = 140;
const CLOSE_DELAY_MS = 90;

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
  maintenance: "bg-info/90 hover:bg-info",
  no_data: "bg-line-strong/60 hover:bg-ink-3/50",
};

const STATUS_DOT_COLOR: Record<PublicDailyBar["status"], string> = {
  operational: "bg-ok",
  degraded: "bg-warn",
  outage: "bg-crit",
  maintenance: "bg-info",
  no_data: "bg-ink-3",
};

const DETAIL_BOX_STYLE: Record<
  Exclude<PublicDailyBar["status"], "operational" | "no_data">,
  string
> = {
  outage: "border-crit/25 bg-crit/10 text-crit",
  degraded: "border-warn/25 bg-warn/10 text-warn",
  maintenance: "border-info/25 bg-info/10 text-info",
};

export function UptimeHistoryBar({ bars, uptime90d, lang }: UptimeHistoryBarProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [shownIdx, setShownIdx] = useState<number | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);

  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => clearTimers, []);

  const handleEnterBar = (idx: number) => {
    clearTimers();
    setHoveredIdx(idx);
    if (tooltipVisible) {
      // Ya estaba visible: deslizar suavemente a la nueva barra sin volver a esperar
      setShownIdx(idx);
      return;
    }
    setShownIdx(idx);
    openTimerRef.current = window.setTimeout(() => {
      setTooltipVisible(true);
    }, OPEN_DELAY_MS);
  };

  const handleLeaveStrip = () => {
    clearTimers();
    setHoveredIdx(null);
    closeTimerRef.current = window.setTimeout(() => {
      setTooltipVisible(false);
    }, CLOSE_DELAY_MS);
  };

  const activeBar = shownIdx !== null ? bars[shownIdx] ?? null : null;
  const t = STATUS_I18N[lang];

  const errorDetails: string[] = [];
  if (activeBar) {
    if (activeBar.incidentDetails && activeBar.incidentDetails.length > 0) {
      errorDetails.push(...activeBar.incidentDetails);
    } else if (activeBar.incidentSummary) {
      errorDetails.push(activeBar.incidentSummary);
    }
  }

  const tooltipLeftPct =
    shownIdx !== null
      ? Math.min(84, Math.max(16, ((shownIdx + 0.5) / Math.max(1, bars.length)) * 100))
      : 50;

  return (
    <div className="relative mt-3 select-none">
      {/* Tooltip flotante con retardo suave y animación fluida */}
      {activeBar && (
        <div
          role="tooltip"
          aria-hidden={!tooltipVisible}
          className={cx(
            "pointer-events-none absolute bottom-full z-20 mb-2.5 w-64 -translate-x-1/2 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-xs shadow-[var(--shadow-elevated)] transition-[left,opacity,transform] duration-200 ease-out",
            tooltipVisible
              ? "translate-y-0 scale-100 opacity-100"
              : "translate-y-1.5 scale-95 opacity-0"
          )}
          style={{ left: `${tooltipLeftPct}%` }}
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
                      : activeBar.status === "maintenance"
                        ? "text-info"
                        : "text-ink-3"
              )}
            >
              {activeBar.uptimePct !== null ? `${activeBar.uptimePct.toFixed(2)}%` : "—"}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <span className={cx("h-1.5 w-1.5 rounded-full", STATUS_DOT_COLOR[activeBar.status])} />
              <span>{t.uptimeBar.statusLabels[activeBar.status]}</span>
            </span>
            {activeBar.avgLatencyMs !== null && (
              <span className="font-mono tabular-nums text-ink-3">{activeBar.avgLatencyMs} ms</span>
            )}
          </div>

          {activeBar.failedChecks > 0 && (
            <div className="mt-1.5 text-[10.5px] font-medium text-crit">
              {t.uptimeBar.failedChecks(activeBar.failedChecks, activeBar.totalChecks)}
            </div>
          )}

          {errorDetails.length > 0 &&
            (activeBar.status === "outage" ||
              activeBar.status === "degraded" ||
              activeBar.status === "maintenance") && (
              <div
                className={cx(
                  "mt-2 space-y-1 rounded-lg border px-2 py-1.5 text-[10.5px] leading-snug",
                  DETAIL_BOX_STYLE[activeBar.status]
                )}
              >
                {errorDetails.map((detail, i) => (
                  <p key={`${activeBar.date}-err-${i}`} className="break-words">
                    {errorDetails.length > 1 ? `• ${detail}` : detail}
                  </p>
                ))}
              </div>
            )}

          {/* Flecha inferior */}
          <span
            aria-hidden="true"
            className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-line-strong bg-surface"
          />
        </div>
      )}

      {/* Tira de 90 barras diarias */}
      <div
        className="flex h-7 items-stretch gap-[2px]"
        onMouseLeave={handleLeaveStrip}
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
              onMouseEnter={() => handleEnterBar(idx)}
              onFocus={() => handleEnterBar(idx)}
              onBlur={handleLeaveStrip}
              aria-label={`${formatDayLabel(bar.date, t.locale)}: ${
                bar.uptimePct !== null ? `${bar.uptimePct}%` : t.uptimeBar.noData
              }${bar.incidentSummary ? ` — ${bar.incidentSummary}` : ""}`}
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
