/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/modals/SetupModal.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Modal de integraciones y SDK (`SetupModal`).
 * Muestra el estado de cada conector del Worker sin exponer secretos,
 * permite enviar una alerta real de prueba a Telegram/Discord y ofrece un
 * ejemplo copiable del conector `sdk/vercel-monitor.ts`.
 */

import { BellRing, Check, CheckCircle2, Copy, XCircle } from "lucide-react";
import { useState } from "react";
import { sendTestAlert } from "../../services/api.client";
import type { OverviewResponse } from "../../types/dashboard.types";
import { Modal } from "../ui/Overlay";
import { Badge, Button, Kbd, SectionTitle } from "../ui/primitives";

interface SetupModalProps {
  open: boolean;
  overview: OverviewResponse | null;
  onClose: () => void;
}

const SDK_SNIPPET = `import { reportSecurityBlock, reportAppError } from "@/lib/vercel-monitor";

// En tu API Route o Middleware de Vercel:
await reportSecurityBlock(
  req,
  "Más de 10 intentos fallidos de acceso en 1 minuto.",
  "high"
);`;

export function SetupModal({ open, overview, onClose }: SetupModalProps) {
  const [copied, setCopied] = useState(false);
  const [copiedBeacon, setCopiedBeacon] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [alertResult, setAlertResult] = useState<string | null>(null);

  const firstSiteId = overview?.sites[0]?.id ?? "mi-web-principal";
  const beaconOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://umbral.tudominio.com";
  const beaconSnippet = `<script defer src="${beaconOrigin}/beacon.js" data-site-id="${firstSiteId}"></script>`;

  async function handleTestAlert() {
    setTestingAlert(true);
    setAlertResult(null);
    try {
      const res = await sendTestAlert();
      setAlertResult(
        `Telegram: ${res.delivery.telegram.toUpperCase()} · Discord: ${res.delivery.discord.toUpperCase()}`
      );
    } catch (err) {
      setAlertResult(err instanceof Error ? err.message : "Error enviando prueba");
    } finally {
      setTestingAlert(false);
    }
  }

  async function copySnippet() {
    await navigator.clipboard.writeText(SDK_SNIPPET).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  async function copyBeacon() {
    await navigator.clipboard.writeText(beaconSnippet).catch(() => undefined);
    setCopiedBeacon(true);
    window.setTimeout(() => setCopiedBeacon(false), 1800);
  }

  const integrations = overview?.integrations;

  const rows = [
    {
      label: "Cloudflare GraphQL API (WAF, DDoS y bloqueos)",
      ok: Boolean(integrations?.cloudflareConfigured),
      hint: "CLOUDFLARE_API_TOKEN + cloudflareZoneId por dominio en config/sites.config.ts",
    },
    {
      label: "Vercel REST API (Despliegues fallidos)",
      ok: Boolean(integrations?.vercelConfigured),
      hint: "VERCEL_API_TOKEN + vercelProjectId por dominio en config/sites.config.ts",
    },
    {
      label: "Ingesta HMAC-SHA256 + Anti-Replay",
      ok: Boolean(integrations?.ingestSecretsConfigured),
      hint: "SITE_SECRETS_JSON configurado + sdk/vercel-monitor.ts en tus aplicaciones",
    },
    {
      label: "Cloudflare Access Zero Trust (JWT RS256)",
      ok: Boolean(integrations?.cfAccessVerifiedConfigured),
      hint: "Opcional: CF_ACCESS_TEAM_DOMAIN + CF_ACCESS_AUD para validar sesión Zero Trust",
    },
    {
      label: "Alertas instantáneas (Telegram / Discord)",
      ok: Boolean(integrations?.telegramConfigured || integrations?.discordConfigured),
      hint: "TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID o DISCORD_WEBHOOK_URL",
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      eyebrow="Configuración privada"
      title="Integraciones y conectores"
      subtitle="UMBRAL opera bajo lista blanca estricta: cualquier dominio externo o firma inválida es rechazado."
      footer={
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
            <span className="inline-flex items-center gap-1">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd> comandos
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Kbd>R</Kbd> refrescar
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Kbd>?</Kbd> guía
            </span>
          </div>
          <Button variant="primary" onClick={onClose}>
            Listo
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Checklist de conectores */}
        <div>
          <SectionTitle>Estado de conectores en el Worker</SectionTitle>
          <div className="divide-y divide-line rounded-xl border border-line bg-surface-2">
            {rows.map((item) => (
              <div key={item.label} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  {item.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
                  )}
                  <div>
                    <div className="text-xs font-medium text-ink">{item.label}</div>
                    <div className="mt-0.5 text-[11.5px] text-ink-3">{item.hint}</div>
                  </div>
                </div>
                <Badge tone={item.ok ? "ok" : "neutral"}>
                  {item.ok ? "Activo" : "Pendiente"}
                </Badge>
              </div>
            ))}
          </div>
        </div>

        {/* Prueba de notificaciones */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
          <div className="min-w-0 flex-1 text-xs text-ink-2">
            Verifica la entrega de notificaciones push sin esperar a una caída real.
            {alertResult && (
              <div className="mt-1 font-mono text-[11px] font-medium text-ok">{alertResult}</div>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={testingAlert}
            onClick={() => void handleTestAlert()}
          >
            <BellRing className="h-3.5 w-3.5" />
            {testingAlert ? "Enviando…" : "Enviar alerta de prueba"}
          </Button>
        </div>

        {/* Beacon de Audiencia en Tiempo Real */}
        <div>
          <SectionTitle
            action={
              <Button variant="ghost" size="sm" onClick={() => void copyBeacon()}>
                {copiedBeacon ? (
                  <Check className="h-3.5 w-3.5 text-ok" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedBeacon ? "Copiado" : "Copiar"}
              </Button>
            }
          >
            Beacon de audiencia en tiempo real (`&lt;head&gt;`, sin cookies)
          </SectionTitle>
          <pre className="overflow-x-auto rounded-xl border border-line bg-inset p-3.5 font-mono text-xs leading-relaxed text-ink">
            {beaconSnippet}
          </pre>
        </div>

        {/* Ejemplo SDK */}
        <div>
          <SectionTitle
            action={
              <Button variant="ghost" size="sm" onClick={() => void copySnippet()}>
                {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </Button>
            }
          >
            Conector SDK para proyectos en Vercel (`sdk/vercel-monitor.ts`)
          </SectionTitle>
          <pre className="overflow-x-auto rounded-xl border border-line bg-inset p-4 font-mono text-xs leading-relaxed text-ink">
            {SDK_SNIPPET}
          </pre>
        </div>
      </div>
    </Modal>
  );
}
