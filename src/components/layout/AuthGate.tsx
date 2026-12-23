/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/layout/AuthGate.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Pantalla de acceso privado. Se muestra cuando el Worker responde 401/403
 * y la sesión no proviene de Cloudflare Access.
 */

import { AlertCircle, ArrowRight, Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { getSavedApiKey } from "../../services/api.client";
import { UmbralLogo } from "../brand/UmbralLogo";
import { Button, Card, TextInput } from "../ui/primitives";

interface AuthGateProps {
  errorMessage: string | null;
  onSubmitKey: (apiKey: string, remember: boolean) => void | Promise<void>;
}

export function AuthGate({ errorMessage, onSubmitKey }: AuthGateProps) {
  const [apiKeyInput, setApiKeyInput] = useState(() => getSavedApiKey());
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!apiKeyInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitKey(apiKeyInput, remember);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="animate-rise w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <UmbralLogo size={44} status="healthy" />
          <h1 className="mt-5 text-lg font-semibold text-ink">Accede a UMBRAL</h1>
          <p className="mt-1 text-[13px] text-ink-3">
            Observatorio privado de incidencias y perímetro.
          </p>
        </div>

        <Card className="p-5">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {errorMessage && (
              <div className="flex items-start gap-2 rounded-lg bg-crit/10 px-3 py-2.5 text-xs text-crit">
                <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="umbral-api-key" className="text-xs font-medium text-ink-2">
                Clave de acceso
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
                <TextInput
                  id="umbral-api-key"
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="DASHBOARD_API_KEY"
                  className="h-9 pl-9 font-mono"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 select-none text-xs text-ink-2">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-line-strong bg-inset accent-[var(--signal-mint)]"
              />
              <span>Mantener sesión iniciada (máx. 7 días)</span>
            </label>

            <Button
              type="submit"
              variant="primary"
              className="h-9 w-full"
              disabled={!apiKeyInput.trim() || submitting}
            >
              {submitting ? "Verificando…" : "Continuar"}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </form>
        </Card>

        <p className="mt-5 text-center text-xs leading-relaxed text-ink-3">
          Tu sesión se protege con una cookie cifrada HttpOnly que caduca automáticamente en 7 días.
        </p>
      </div>
    </div>
  );
}
