/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/incidents/IncidentDrawer.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

/**
 * Inspector lateral de incidencias (`IncidentDrawer`).
 * Muestra cronología exacta, metadatos de red, notas post-mortem persistidas
 * en D1, payload técnico JSON opcional y transiciones de estado.
 */

import {
  CheckCircle2,
  Clock,
  Code2,
  MessageSquarePlus,
  RotateCcw,
  Search,
  Send,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  getCategoryMeta,
  getIncidentStatusMeta,
  getSeverityMeta,
} from "../../constants/status-meta";
import { addIncidentNote, fetchIncidentNotes } from "../../services/api.client";
import type {
  IncidentItem,
  IncidentNote,
  IncidentStatus,
  SiteSummary,
} from "../../types/dashboard.types";
import { formatIncidentDuration } from "../../utils/formatters";
import { Drawer } from "../ui/Overlay";
import { Badge, Button, SectionTitle, TextInput } from "../ui/primitives";

interface IncidentDrawerProps {
  incident: IncidentItem | null;
  site?: SiteSummary;
  onClose: () => void;
  onUpdateStatus: (id: string, status: IncidentStatus) => Promise<void>;
}

export function IncidentDrawer({
  incident,
  site,
  onClose,
  onUpdateStatus,
}: IncidentDrawerProps) {
  const [updating, setUpdating] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [notes, setNotes] = useState<IncidentNote[]>([]);
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteSubmittedInSession, setNoteSubmittedInSession] = useState(false);

  const incidentId = incident?.id ?? null;

  useEffect(() => {
    if (!incidentId) return;
    setNotes([]);
    setNoteInput("");
    setNoteError(null);
    setNoteSubmittedInSession(false);
    setShowRaw(false);
    fetchIncidentNotes(incidentId)
      .then((res) => setNotes(res.notes))
      .catch(() => setNotes([]));
  }, [incidentId]);

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!incident || !noteInput.trim()) return;
    setSavingNote(true);
    setNoteError(null);
    try {
      const res = await addIncidentNote(incident.id, noteInput.trim());
      setNotes((prev) => [...prev, res.note]);
      setNoteInput("");
      setNoteSubmittedInSession(true);
    } catch (err) {
      setNoteError(err instanceof Error ? err.message : "No se pudo guardar la nota.");
    } finally {
      setSavingNote(false);
    }
  }

  async function changeStatus(next: IncidentStatus) {
    if (!incident) return;
    setUpdating(true);
    try {
      await onUpdateStatus(incident.id, next);
      if (next === "resolved") {
        onClose();
      }
    } finally {
      setUpdating(false);
    }
  }

  const meta = incident?.metadata ?? {};
  const autoRecoveredAt =
    typeof meta.autoRecoveredAt === "string" && meta.autoRecoveredAt.length > 0
      ? meta.autoRecoveredAt
      : null;
  const recoveryMessage =
    typeof meta.recoveryMessage === "string" && meta.recoveryMessage.length > 0
      ? meta.recoveryMessage
      : null;
  const isRecoveredPendingClosure = Boolean(
    incident && incident.status !== "resolved" && autoRecoveredAt
  );
  const hasPostRecoveryNote = autoRecoveredAt
    ? noteSubmittedInSession ||
      notes.some((n) => Date.parse(n.created_at) >= Date.parse(autoRecoveredAt))
    : notes.length > 0 || noteSubmittedInSession;
  const showResolveAfterNote = Boolean(
    incident &&
      incident.status !== "resolved" &&
      (isRecoveredPendingClosure ? hasPostRecoveryNote : notes.length > 0 || noteSubmittedInSession)
  );
  const topIps = Array.isArray(meta.topIps) ? (meta.topIps as string[]) : [];
  const topPaths = Array.isArray(meta.topPaths) ? (meta.topPaths as string[]) : [];
  const missingHeaders = Array.isArray(meta.missingHeaders)
    ? (meta.missingHeaders as string[])
    : [];

  const sevMeta = incident ? getSeverityMeta(incident.severity) : null;
  const catMeta = incident ? getCategoryMeta(incident.category) : null;
  const stMeta = incident ? getIncidentStatusMeta(incident.status) : null;

  return (
    <Drawer
      open={Boolean(incident)}
      onClose={onClose}
      eyebrow={
        incident ? (
          <span className="font-mono text-[11px] text-ink-3">
            {incident.id} · {incident.source}
          </span>
        ) : undefined
      }
      title={incident?.title ?? ""}
      subtitle={
        incident && sevMeta && catMeta && stMeta ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Badge tone={sevMeta.tone}>{sevMeta.label}</Badge>
            <Badge tone="neutral">{catMeta.label}</Badge>
            {isRecoveredPendingClosure ? (
              <Badge tone="ok" dot>
                Recuperado · Pendiente cierre
              </Badge>
            ) : (
              <Badge tone={stMeta.tone} dot>
                {stMeta.label}
              </Badge>
            )}
            {incident.occurrences > 1 && <Badge tone="accent">×{incident.occurrences}</Badge>}
          </div>
        ) : undefined
      }
      footer={
        incident ? (
          incident.status !== "resolved" ? (
            <>
              {incident.status !== "investigating" && !isRecoveredPendingClosure && (
                <Button
                  variant="secondary"
                  disabled={updating}
                  onClick={() => void changeStatus("investigating")}
                >
                  <Search className="h-3.5 w-3.5 text-info" />
                  Investigar
                </Button>
              )}
              {isRecoveredPendingClosure && !hasPostRecoveryNote ? (
                <span className="text-xs text-ink-3">
                  Envía una nota final de resolución para habilitar el cierre.
                </span>
              ) : (
                <Button
                  variant="success"
                  disabled={updating}
                  onClick={() => void changeStatus("resolved")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Marcar como resuelta
                </Button>
              )}
            </>
          ) : (
            <Button
              variant="secondary"
              disabled={updating}
              onClick={() => void changeStatus("open")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reabrir incidencia
            </Button>
          )
        ) : undefined
      }
    >
      {incident && (
        <div className="space-y-5">
          {isRecoveredPendingClosure && (
            <div className="rounded-xl border border-ok/35 bg-ok/10 p-3.5 text-xs leading-relaxed text-ink">
              <div className="font-semibold text-ok">
                Servicio recuperado automáticamente ({new Date(autoRecoveredAt!).toLocaleString("es-MX")})
              </div>
              <p className="mt-1 text-ink-2">
                {recoveryMessage ? `${recoveryMessage} ` : ""}
                La incidencia permanece aquí para que escribas el comentario final en{" "}
                <strong className="text-ink">Notas de investigación</strong> explicando cómo se
                resolvió. Al enviarlo, aparecerá el botón{" "}
                <strong className="text-ink">Marcar como resuelta</strong> y tus notas quedarán
                guardadas en el panel público.
              </p>
            </div>
          )}

          <p className="text-[13.5px] leading-relaxed text-ink-2">{incident.description}</p>

          {/* Resumen clave */}
          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-line bg-surface-2 p-3.5 text-xs">
            <div>
              <span className="text-ink-3">Dominio afectado</span>
              <div className="mt-0.5 font-mono font-medium text-ink">
                {site?.domain ?? incident.site_id}
              </div>
            </div>
            <div>
              <span className="text-ink-3">Ocurrencias agrupadas</span>
              <div className="mt-0.5 font-mono font-medium text-ink">
                ×{incident.occurrences} evento(s)
              </div>
            </div>
            <div>
              <span className="text-ink-3">Fuente de detección</span>
              <div className="mt-0.5 font-mono font-medium text-ink">{incident.source}</div>
            </div>
            <div>
              <span className="text-ink-3">Duración acumulada</span>
              <div className="mt-0.5 font-mono font-medium text-ink">
                {formatIncidentDuration(incident.started_at, incident.resolved_at)}
              </div>
            </div>
          </div>

          {/* Cronología */}
          <div>
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                Cronología
              </span>
            </SectionTitle>
            <div className="divide-y divide-line rounded-xl border border-line bg-surface-2 px-4 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-ink-3">Detectada</span>
                <span className="font-mono tabular-nums text-ink">
                  {new Date(incident.started_at).toLocaleString("es-MX")}
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="text-ink-3">Última señal</span>
                <span className="font-mono tabular-nums text-ink">
                  {new Date(incident.last_seen_at).toLocaleString("es-MX")}
                </span>
              </div>
              {incident.resolved_at && (
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-ok">Resuelta</span>
                  <span className="font-mono tabular-nums text-ok">
                    {new Date(incident.resolved_at).toLocaleString("es-MX")}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Indicadores técnicos extraídos */}
          {(topIps.length > 0 ||
            topPaths.length > 0 ||
            missingHeaders.length > 0 ||
            typeof meta.clientIp === "string" ||
            typeof meta.path === "string") && (
            <div className="space-y-3">
              {(topIps.length > 0 || typeof meta.clientIp === "string") && (
                <div>
                  <SectionTitle>IPs involucradas</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {(topIps.length > 0 ? topIps : [String(meta.clientIp)]).map((ip) => (
                      <Badge key={ip} tone="accent" className="font-mono">
                        {ip}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {(topPaths.length > 0 || typeof meta.path === "string") && (
                <div>
                  <SectionTitle>Rutas objetivo</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {(topPaths.length > 0 ? topPaths : [String(meta.path)]).map((p) => (
                      <Badge key={p} tone="neutral" className="font-mono">
                        {p}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {missingHeaders.length > 0 && (
                <div>
                  <SectionTitle>Cabeceras de seguridad ausentes</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {missingHeaders.map((h) => (
                      <Badge key={h} tone="warn" className="font-mono">
                        {h}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notas de investigación / Post-Mortem */}
          <div>
            <SectionTitle>
              <span className="inline-flex items-center gap-1.5">
                <MessageSquarePlus className="h-3.5 w-3.5 text-accent" />
                Notas de investigación ({notes.length})
              </span>
            </SectionTitle>

            <div className="space-y-2.5 rounded-xl border border-line bg-surface-2 p-3.5">
              {notes.length > 0 ? (
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg border border-line bg-surface p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between font-mono text-[11px] text-ink-3">
                        <span>{n.author}</span>
                        <span>{new Date(n.created_at).toLocaleString("es-MX")}</span>
                      </div>
                      <p className="mt-1 text-ink">{n.content}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-3">
                  Aún no hay notas registradas para esta incidencia.
                </p>
              )}

              <p className="text-[11px] text-ink-3">
                Las notas guardadas aquí se muestran en este panel y también como actualizaciones
                públicas en <code className="font-mono">/status</code>, permaneciendo visibles
                incluso después de cerrar la incidencia.
              </p>

              {noteError && (
                <p className="rounded-lg border border-crit/30 bg-crit/10 px-2.5 py-1.5 text-xs text-crit">
                  {noteError}
                </p>
              )}

              <form onSubmit={(e) => void handleAddNote(e)} className="flex gap-2 pt-1">
                <TextInput
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder={
                    isRecoveredPendingClosure
                      ? "Describe cómo se resolvió la incidencia…"
                      : "Añadir hallazgo, causa detectada o acción correctiva…"
                  }
                />
                <Button
                  type="submit"
                  variant="primary"
                  disabled={savingNote || !noteInput.trim()}
                >
                  <Send className="h-3.5 w-3.5" />
                  Guardar
                </Button>
              </form>

              {showResolveAfterNote && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-ok/30 bg-ok/10 px-3 py-2">
                  <span className="text-xs text-ink-2">
                    Nota guardada. Ya puedes cerrar esta incidencia del libro activo.
                  </span>
                  <Button
                    type="button"
                    variant="success"
                    size="sm"
                    disabled={updating}
                    onClick={() => void changeStatus("resolved")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Marcar como resuelta
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Payload JSON */}
          <div>
            <Button variant="ghost" size="sm" onClick={() => setShowRaw((v) => !v)}>
              <Code2 className="h-3.5 w-3.5" />
              {showRaw ? "Ocultar payload JSON" : "Ver payload JSON y fingerprint"}
            </Button>

            {showRaw && (
              <div className="mt-2 rounded-xl border border-line bg-inset p-3.5">
                <div className="mb-2 font-mono text-[11px] text-ink-3">
                  Fingerprint: {incident.fingerprint}
                </div>
                <pre className="overflow-x-auto font-mono text-[11.5px] leading-relaxed text-ink-2">
                  {JSON.stringify(meta, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </Drawer>
  );
}
