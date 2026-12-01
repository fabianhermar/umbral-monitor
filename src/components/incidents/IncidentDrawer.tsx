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

  useEffect(() => {
    if (!incident) return;
    setNotes([]);
    setNoteInput("");
    setShowRaw(false);
    fetchIncidentNotes(incident.id)
      .then((res) => setNotes(res.notes))
      .catch(() => setNotes([]));
  }, [incident]);

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!incident || !noteInput.trim()) return;
    setSavingNote(true);
    try {
      const res = await addIncidentNote(incident.id, noteInput.trim());
      setNotes((prev) => [...prev, res.note]);
      setNoteInput("");
    } finally {
      setSavingNote(false);
    }
  }

  async function changeStatus(next: IncidentStatus) {
    if (!incident) return;
    setUpdating(true);
    try {
      await onUpdateStatus(incident.id, next);
    } finally {
      setUpdating(false);
    }
  }

  const meta = incident?.metadata ?? {};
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
            <Badge tone={stMeta.tone} dot>
              {stMeta.label}
            </Badge>
            {incident.occurrences > 1 && <Badge tone="accent">×{incident.occurrences}</Badge>}
          </div>
        ) : undefined
      }
      footer={
        incident ? (
          incident.status !== "resolved" ? (
            <>
              {incident.status !== "investigating" && (
                <Button
                  variant="secondary"
                  disabled={updating}
                  onClick={() => void changeStatus("investigating")}
                >
                  <Search className="h-3.5 w-3.5 text-warn" />
                  Investigar
                </Button>
              )}
              <Button
                variant="success"
                disabled={updating}
                onClick={() => void changeStatus("resolved")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Marcar resuelta
              </Button>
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

              <form onSubmit={(e) => void handleAddNote(e)} className="flex gap-2 pt-1">
                <TextInput
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Añadir hallazgo o acción correctiva…"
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
