/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/modals/SiteDiagnosticsDrawer.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Diagnóstico técnico profundo bajo demanda (`SiteDiagnosticsDrawer`):
 *  - Transporte HTTPS y redirección forzada HTTP → HTTPS.
 *  - Consulta DNS-over-HTTPS (`A`, `AAAA`, `CAA`, `SPF/DMARC` y `security.txt`).
 *  - Auditoría extendida de 7 cabeceras defensivas con vista previa de valores.
 */

import {
  CheckCircle2,
  Globe,
  Lock,
  RefreshCw,
  Server,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { inspectSiteDiagnostics } from "../../services/api.client";
import type { SiteDeepDiagnostics, SiteSummary } from "../../types/dashboard.types";
import { Drawer } from "../ui/Overlay";
import { Badge, IconButton, SectionTitle, Skeleton, cx } from "../ui/primitives";

interface SiteDiagnosticsDrawerProps {
  site: SiteSummary | null;
  onClose: () => void;
}

export function SiteDiagnosticsDrawer({ site, onClose }: SiteDiagnosticsDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [diag, setDiag] = useState<SiteDeepDiagnostics | null>(null);

  const runInspection = useCallback(async (siteId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await inspectSiteDiagnostics(siteId);
      setDiag(res.diagnostics);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error ejecutando diagnóstico");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (site) {
      setDiag(null);
      void runInspection(site.id);
    }
  }, [site, runInspection]);

  return (
    <Drawer
      open={Boolean(site)}
      onClose={onClose}
      size="lg"
      eyebrow="Diagnóstico profundo en vivo"
      title={site ? site.name : ""}
      subtitle={
        site ? <span className="font-mono text-xs text-ink-2">{site.domain}</span> : undefined
      }
      headerAction={
        site ? (
          <IconButton
            label="Repetir diagnóstico"
            disabled={loading}
            onClick={() => void runInspection(site.id)}
          >
            <RefreshCw className={cx("h-4 w-4", loading && "animate-spin")} />
          </IconButton>
        ) : undefined
      }
    >
      {loading && !diag && (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-crit/30 bg-crit/10 px-4 py-3 text-xs text-crit">
          {error}
        </div>
      )}

      {diag && (
        <div className="space-y-5">
          {/* 1. Transporte y cifrado */}
          <div>
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-ok" />
                Transporte y cifrado Edge
              </span>
            </SectionTitle>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-surface-2 p-4 text-xs">
              <div>
                <span className="text-ink-3">Estado HTTPS</span>
                <div className="mt-1">
                  <Badge tone={diag.httpsProbe.ok ? "ok" : "crit"} dot className="font-mono">
                    HTTP {diag.httpsProbe.statusCode ?? "ERR"} · {diag.httpsProbe.latencyMs} ms
                  </Badge>
                </div>
              </div>

              <div>
                <span className="text-ink-3">Redirección HTTP → HTTPS</span>
                <div className="mt-1">
                  <Badge tone={diag.httpToHttpsRedirect.enforced ? "ok" : "warn"}>
                    {diag.httpToHttpsRedirect.enforced
                      ? `Forzada (${diag.httpToHttpsRedirect.statusCode})`
                      : "No detectada"}
                  </Badge>
                </div>
              </div>

              <div>
                <span className="text-ink-3">Servidor borde</span>
                <div className="mt-1 font-mono text-ink">{diag.httpsProbe.server ?? "—"}</div>
              </div>

              <div>
                <span className="text-ink-3">Cloudflare Ray</span>
                <div className="mt-1 font-mono text-ink">{diag.httpsProbe.cfRay ?? "—"}</div>
              </div>
            </div>
          </div>

          {/* 2. Registros DNS-over-HTTPS */}
          <div>
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-info" />
                Registros DNS públicos (DoH 1.1.1.1)
              </span>
            </SectionTitle>

            <div className="space-y-3 rounded-xl border border-line bg-surface-2 p-4 text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-ink-3">IPv4 (A)</span>
                <span className="font-mono text-ink">
                  {diag.dns.aRecords.length > 0 ? diag.dns.aRecords.join(", ") : "Sin registros A"}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-2.5">
                <span className="text-ink-3">IPv6 (AAAA)</span>
                <span className="font-mono text-ink">
                  {diag.dns.aaaaRecords.length > 0
                    ? diag.dns.aaaaRecords.join(", ")
                    : "Sin registros AAAA"}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-line pt-2.5">
                <span className="text-ink-3">Autoridad SSL permitida (CAA)</span>
                <span className="font-mono text-ink-2">
                  {diag.dns.caaRecords.length > 0
                    ? diag.dns.caaRecords.join(" · ")
                    : "No configurada (opcional)"}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-line pt-2.5">
                <Badge tone={diag.dns.hasSpfOrDmarc ? "ok" : "warn"}>
                  {diag.dns.hasSpfOrDmarc ? "SPF / DMARC presente" : "Sin SPF / DMARC"}
                </Badge>
                <Badge tone={diag.hasSecurityTxt ? "ok" : "neutral"}>
                  {diag.hasSecurityTxt
                    ? "/.well-known/security.txt activo"
                    : "Sin security.txt"}
                </Badge>
              </div>
            </div>
          </div>

          {/* 3. Auditoría de 7 cabeceras */}
          <div>
            <SectionTitle
              action={
                <Badge tone={diag.headersAudit.score >= 85 ? "ok" : "warn"} className="font-mono">
                  {diag.headersAudit.score}/100
                </Badge>
              }
            >
              <span className="inline-flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-accent" />
                Auditoría extendida (7 cabeceras)
              </span>
            </SectionTitle>

            <div className="divide-y divide-line rounded-xl border border-line bg-surface-2 px-4">
              {diag.headersAudit.headers.map((h) => (
                <div key={h.name} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-mono text-xs text-ink">
                      {h.present ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ok" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-warn" />
                      )}
                      <span>{h.name}</span>
                    </div>
                    {h.valuePreview && (
                      <div className="mt-0.5 truncate pl-5 font-mono text-[11px] text-ink-3">
                        {h.valuePreview}
                      </div>
                    )}
                  </div>
                  <Badge tone={h.present ? "ok" : "warn"}>{h.present ? "Presente" : "Falta"}</Badge>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}
