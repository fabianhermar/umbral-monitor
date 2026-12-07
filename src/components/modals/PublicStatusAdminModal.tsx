/**
 * @license MIT
 * @project UMBRAL — Private Perimeter & Incident Observatory
 * @module  src/components/modals/PublicStatusAdminModal.tsx
 *
 * Copyright (c) 2026 UMBRAL Contributors. All rights reserved.
 *
 * This source code is licensed under the MIT License found in the
 * LICENSE file in the root directory of this source tree.
 *
 * SPDX-License-Identifier: MIT
 */

import { CalendarClock, ExternalLink, Megaphone, Radio } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  publishPublicIncident,
  schedulePublicMaintenance,
} from "../../services/status.client";
import type { SiteSummary } from "../../types/dashboard.types";
import type { PublicIncidentImpact, PublicIncidentStatus } from "../../types/status.types";
import { Modal } from "../ui/Overlay";
import { Button, Segmented, cx } from "../ui/primitives";

interface PublicStatusAdminModalProps {
  open: boolean;
  onClose: () => void;
  sites: SiteSummary[];
  isDemo?: boolean;
  onNotify: (msg: string) => void;
}

export function PublicStatusAdminModal({
  open,
  onClose,
  sites,
  isDemo = false,
  onNotify,
}: PublicStatusAdminModalProps) {
  const [tab, setTab] = useState<string>("incident");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Campos de incidencia pública
  const [incTitle, setIncTitle] = useState("");
  const [incMessage, setIncMessage] = useState("");
  const [incImpact, setIncImpact] = useState<PublicIncidentImpact>("minor");
  const [incStatus, setIncStatus] = useState<PublicIncidentStatus>("investigating");
  const [selectedSites, setSelectedSites] = useState<string[]>([]);

  // Campos de mantenimiento programado
  const [mntTitle, setMntTitle] = useState("");
  const [mntDesc, setMntDesc] = useState("");
  const [mntStart, setMntStart] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [mntEnd, setMntEnd] = useState(() => {
    const d = new Date(Date.now() + 2 * 3600_000);
    return d.toISOString().slice(0, 16);
  });

  const toggleSite = (id: string) => {
    setSelectedSites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handlePublishIncident = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      onNotify("En Modo Demo los comunicados públicos son de solo lectura. Abre /status para ver la vista pública.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await publishPublicIncident({
        title: incTitle.trim(),
        message: incMessage.trim(),
        impact: incImpact,
        status: incStatus,
        affectedComponents: selectedSites,
      });
      setIncTitle("");
      setIncMessage("");
      setSelectedSites([]);
      onNotify("Incidencia publicada en el panel público de estado.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo publicar la incidencia.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    if (isDemo) {
      onNotify("En Modo Demo los mantenimientos programados son de solo lectura.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await schedulePublicMaintenance({
        title: mntTitle.trim(),
        description: mntDesc.trim(),
        status: "scheduled",
        affectedComponents: selectedSites,
        scheduledFor: new Date(mntStart).toISOString(),
        scheduledUntil: new Date(mntEnd).toISOString(),
      });
      setMntTitle("");
      setMntDesc("");
      setSelectedSites([]);
      onNotify("Ventana de mantenimiento publicada en status.");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo programar el mantenimiento.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Página Pública de Estado (status.dominio.com)"
      size="md"
    >
      <div className="space-y-4">
        {/* Acceso directo a la vista pública */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-inset p-3.5">
          <div className="flex items-center gap-2.5">
            <Radio className="h-4 w-4 text-ok" />
            <div className="text-xs">
              <div className="font-semibold text-ink">Panel público desplegado y sin login</div>
              <div className="text-ink-3">
                Accesible en <code>/status</code> y automáticamente en <code>status.tudominio.com</code>
              </div>
            </div>
          </div>
          <a
            href="/status"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-medium text-ink transition-colors hover:bg-hover"
          >
            Abrir /status
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="flex items-center justify-between">
          <Segmented
            value={tab}
            onChange={(next: string) => {
              setTab(next);
              setError(null);
            }}
            options={[
              { value: "incident", label: "Publicar incidencia" },
              { value: "maintenance", label: "Programar mantenimiento" },
            ]}
          />
        </div>

        {error && (
          <div className="rounded-lg border border-crit/30 bg-crit/10 px-3 py-2 text-xs text-crit">
            {error}
          </div>
        )}

        {/* Selector de servicios afectados */}
        {sites.length > 0 && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-2">
              Servicios afectados
            </label>
            <div className="flex flex-wrap gap-1.5">
              {sites.map((s) => {
                const active = selectedSites.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSite(s.id)}
                    className={cx(
                      "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                      active
                        ? "border-accent/50 bg-accent/15 text-ink font-medium"
                        : "border-line bg-inset text-ink-2 hover:text-ink"
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === "incident" ? (
          <form onSubmit={(e) => void handlePublishIncident(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-2">
                Título público de la incidencia
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Ej. Latencia elevada en la API REST"
                className="h-9 w-full rounded-lg border border-line bg-inset px-3 text-xs text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-2">Impacto</label>
                <select
                  value={incImpact}
                  onChange={(e) => setIncImpact(e.target.value as PublicIncidentImpact)}
                  className="h-9 w-full rounded-lg border border-line bg-inset px-2.5 text-xs text-ink"
                >
                  <option value="none">Informativo</option>
                  <option value="minor">Menor (Degradado)</option>
                  <option value="major">Mayor (Parcial)</option>
                  <option value="critical">Crítico (Caída)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-2">Estado inicial</label>
                <select
                  value={incStatus}
                  onChange={(e) => setIncStatus(e.target.value as PublicIncidentStatus)}
                  className="h-9 w-full rounded-lg border border-line bg-inset px-2.5 text-xs text-ink"
                >
                  <option value="investigating">Investigando</option>
                  <option value="identified">Identificado</option>
                  <option value="monitoring">Monitoreando</option>
                  <option value="resolved">Resuelto</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-2">
                Comunicado para usuarios
              </label>
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={incMessage}
                onChange={(e) => setIncMessage(e.target.value)}
                placeholder="Describe qué está ocurriendo y qué medidas están tomando (sin datos internos sensibles)."
                className="w-full rounded-lg border border-line bg-inset p-3 text-xs text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                <Megaphone className="h-3.5 w-3.5" />
                {submitting ? "Publicando…" : "Publicar en Status"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleScheduleMaintenance(e)} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-2">
                Título del mantenimiento
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={mntTitle}
                onChange={(e) => setMntTitle(e.target.value)}
                placeholder="Ej. Actualización de base de datos y nodos Edge"
                className="h-9 w-full rounded-lg border border-line bg-inset px-3 text-xs text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-2">Inicio (local)</label>
                <input
                  type="datetime-local"
                  required
                  value={mntStart}
                  onChange={(e) => setMntStart(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-inset px-2.5 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-2">Fin estimado</label>
                <input
                  type="datetime-local"
                  required
                  value={mntEnd}
                  onChange={(e) => setMntEnd(e.target.value)}
                  className="h-9 w-full rounded-lg border border-line bg-inset px-2.5 text-xs text-ink"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-ink-2">Descripción</label>
              <textarea
                required
                rows={3}
                maxLength={1000}
                value={mntDesc}
                onChange={(e) => setMntDesc(e.target.value)}
                placeholder="Indica si se espera alguna breve interrupción o si el mantenimiento es transparente."
                className="w-full rounded-lg border border-line bg-inset p-3 text-xs text-ink placeholder:text-ink-3 focus:border-line-strong focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                <CalendarClock className="h-3.5 w-3.5" />
                {submitting ? "Programando…" : "Programar ventana"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
