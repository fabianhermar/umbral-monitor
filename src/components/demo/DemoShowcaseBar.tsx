/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/demo/DemoShowcaseBar.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Barra de demostración interactiva (`DemoShowcaseBar`).
 * Se renderiza únicamente cuando el Worker opera con `DEMO_MODE=true`.
 * Permite simular ataques WAF o caídas 522 sobre datos ficticios y probar el
 * analizador público protegido contra SSRF.
 */

import {
  CheckCircle2,
  Flame,
  Globe,
  RotateCcw,
  Search,
  Sparkles,
  WifiOff,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import {
  resetDemoData,
  runDemoProbe,
  simulateDemoIncident,
} from "../../services/api.client";
import type { DemoProbeResult } from "../../types/dashboard.types";
import { Badge, Button, Card, TextInput } from "../ui/primitives";

interface DemoShowcaseBarProps {
  onRefreshDashboard: () => void;
}

const SAFE_PRESETS = [
  { label: "example.com", url: "https://example.com" },
  { label: "cloudflare.com", url: "https://www.cloudflare.com" },
  { label: "vercel.com", url: "https://vercel.com" },
  { label: "github.com", url: "https://github.com" },
];

export function DemoShowcaseBar({ onRefreshDashboard }: DemoShowcaseBarProps) {
  const [urlInput, setUrlInput] = useState("https://example.com");
  const [probing, setProbing] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [result, setResult] = useState<DemoProbeResult | null>(null);

  async function handleProbe(targetUrl?: string) {
    const url = (targetUrl ?? urlInput).trim();
    if (!url) return;
    setUrlInput(url);
    setProbing(true);
    setProbeError(null);
    try {
      const res = await runDemoProbe(url);
      setResult(res.result);
    } catch (err) {
      setProbeError(err instanceof Error ? err.message : "Error analizando URL");
    } finally {
      setProbing(false);
    }
  }

  async function handleSimulate(kind: "attack" | "downtime") {
    setSimulating(true);
    try {
      await simulateDemoIncident(kind);
      onRefreshDashboard();
    } finally {
      setSimulating(false);
    }
  }

  async function handleReset() {
    setSimulating(true);
    try {
      await resetDemoData();
      setResult(null);
      setProbeError(null);
      onRefreshDashboard();
    } finally {
      setSimulating(false);
    }
  }

  return (
    <Card className="border-accent/35 p-4 sm:p-5">
      {/* Cabecera y simuladores */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge tone="accent">
            <Sparkles className="h-3 w-3" />
            Entorno Demo
          </Badge>
          <p className="text-xs text-ink-2">
            Dominios e incidencias ficticios aislados. Simula eventos o audita una URL pública:
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={simulating}
            onClick={() => void handleSimulate("attack")}
          >
            <Flame className="h-3.5 w-3.5 text-accent" />
            Simular ataque WAF
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={simulating}
            onClick={() => void handleSimulate("downtime")}
          >
            <WifiOff className="h-3.5 w-3.5 text-crit" />
            Simular caída 522
          </Button>

          <Button
            variant="ghost"
            size="sm"
            disabled={simulating}
            onClick={() => void handleReset()}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restablecer
          </Button>
        </div>
      </div>

      {/* Analizador público con protección Anti-SSRF */}
      <div className="mt-4 border-t border-line pt-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleProbe();
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <div className="relative flex-1">
            <Globe className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
            <TextInput
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com — Auditar cabeceras y latencia HTTPS"
              className="pl-8 font-mono text-xs"
            />
          </div>

          <Button type="submit" variant="primary" disabled={probing}>
            <Search className="h-3.5 w-3.5" />
            {probing ? "Analizando…" : "Analizar página"}
          </Button>
        </form>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-3">Ejemplos seguros:</span>
          {SAFE_PRESETS.map((p) => (
            <button
              key={p.url}
              type="button"
              onClick={() => void handleProbe(p.url)}
              className="rounded-md border border-line bg-inset px-2 py-0.5 font-mono text-[11px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
            >
              {p.label}
            </button>
          ))}
        </div>

        {probeError && (
          <div className="mt-3 rounded-lg border border-crit/30 bg-crit/10 px-3 py-2 text-xs text-crit">
            {probeError}
          </div>
        )}

        {result && (
          <div className="mt-3 rounded-xl border border-line bg-surface-2 p-3.5">
            {result.error ? (
              <div className="flex items-center gap-2 text-xs text-crit">
                <XCircle className="h-4 w-4 shrink-0" />
                <span>{result.error}</span>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono text-xs text-ink">
                    {result.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-ok" />
                    ) : (
                      <XCircle className="h-4 w-4 text-crit" />
                    )}
                    <span className="font-medium">{result.finalUrl}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={result.ok ? "ok" : "crit"} className="font-mono">
                      HTTP {result.statusCode ?? "ERR"}
                    </Badge>
                    <Badge tone="neutral" className="font-mono">
                      {result.latencyMs} ms
                    </Badge>
                    <Badge tone={result.securityScore >= 100 ? "ok" : "warn"} className="font-mono">
                      HDR {result.securityScore}/100
                    </Badge>
                    {result.server && (
                      <Badge tone="neutral" className="font-mono">
                        {result.server}
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {result.presentHeaders.map((h) => (
                    <Badge key={h} tone="ok" className="font-mono">
                      ✓ {h}
                    </Badge>
                  ))}
                  {result.missingHeaders.map((h) => (
                    <Badge key={h} tone="warn" className="font-mono">
                      ✕ {h}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
