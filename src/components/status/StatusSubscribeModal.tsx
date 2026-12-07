/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/status/StatusSubscribeModal.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { Check, Code2, Copy, Rss, Terminal } from "lucide-react";
import { useState } from "react";
import { STATUS_I18N, type StatusLang } from "../../constants/status-i18n";
import { Modal } from "../ui/Overlay";
import { Button, Segmented } from "../ui/primitives";

interface StatusSubscribeModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  lang: StatusLang;
}

export function StatusSubscribeModal({ open, onClose, title, lang }: StatusSubscribeModalProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [badgeTheme, setBadgeTheme] = useState<string>("dark");
  const t = STATUS_I18N[lang].subscribeModal;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://status.ejemplo.com";

  const rssUrl = `${origin}/rss.xml`;
  const jsonUrl = `${origin}/status.json`;
  const badgeQuery = new URLSearchParams();
  if (lang === "en") badgeQuery.set("lang", "en");
  if (badgeTheme === "light") badgeQuery.set("theme", "light");
  const queryStr = badgeQuery.toString();
  const badgePath = queryStr ? `/badge.svg?${queryStr}` : "/badge.svg";
  const badgeUrl = `${origin}${badgePath}`;
  const markdownBadge = `[![${title}](${badgeUrl})](${origin})`;

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t.title} size="md">
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-ink-2">{t.description}</p>

        {/* RSS Feed */}
        <div className="rounded-xl border border-line bg-inset p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Rss className="h-3.5 w-3.5 text-warn" />
              <span>{t.rssTitle}</span>
            </div>
            <Button size="sm" variant="ghost" onClick={() => void copy("rss", rssUrl)}>
              {copiedKey === "rss" ? (
                <Check className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "rss" ? t.copied : t.copy}
            </Button>
          </div>
          <code className="mt-1.5 block truncate rounded-md bg-surface px-2.5 py-1.5 text-[11px] text-ink-2">
            {rssUrl}
          </code>
        </div>

        {/* JSON API */}
        <div className="rounded-xl border border-line bg-inset p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Terminal className="h-3.5 w-3.5 text-info" />
              <span>{t.jsonTitle}</span>
            </div>
            <Button size="sm" variant="ghost" onClick={() => void copy("json", jsonUrl)}>
              {copiedKey === "json" ? (
                <Check className="h-3.5 w-3.5 text-ok" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "json" ? t.copied : t.copy}
            </Button>
          </div>
          <code className="mt-1.5 block truncate rounded-md bg-surface px-2.5 py-1.5 text-[11px] text-ink-2">
            {jsonUrl}
          </code>
        </div>

        {/* SVG Badge */}
        <div className="rounded-xl border border-line bg-inset p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Code2 className="h-3.5 w-3.5 text-ok" />
              <span>{t.badgeTitle}</span>
            </div>
            <div className="flex items-center gap-2">
              <Segmented
                value={badgeTheme}
                onChange={setBadgeTheme}
                options={[
                  { value: "dark", label: t.badgeThemeDark },
                  { value: "light", label: t.badgeThemeLight },
                ]}
              />
              <Button size="sm" variant="ghost" onClick={() => void copy("badge", markdownBadge)}>
                {copiedKey === "badge" ? (
                  <Check className="h-3.5 w-3.5 text-ok" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "badge" ? t.copied : t.copy}
              </Button>
            </div>
          </div>

          <div
            className={`mt-3 flex items-center justify-between gap-3 rounded-lg border border-line px-3.5 py-3 ${
              badgeTheme === "light" ? "bg-[#f6f6f4]" : "bg-[#09090b]"
            }`}
          >
            <img src={badgePath} alt={t.badgePreviewAlt} className="h-6" />
            <span
              className={`text-[11px] ${
                badgeTheme === "light" ? "text-[#52525b]" : "text-[#8b8b94]"
              }`}
            >
              {t.badgeHint}
            </span>
          </div>

          <code className="mt-2.5 block overflow-x-auto rounded-md bg-surface px-2.5 py-1.5 text-[11px] text-ink-2">
            {markdownBadge}
          </code>
        </div>
      </div>
    </Modal>
  );
}
