"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  Loader2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Matter } from "@/types/database";
import {
  detectMatterCleanupAndDuplicates,
  type MatterDuplicatePair,
} from "@/lib/legal/matter-tools";
import { formatShortDate } from "@/lib/crm/constants";
import { MatterStatusBadge } from "@/components/ui/StatusBadge";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import {
  dismissDuplicateMattersAction,
  mergeDuplicateMattersAction,
  trashMattersBatchAction,
} from "@/app/actions/matters";

export interface CleanupMatterSource extends Matter {
  client_name: string;
  documents_count: number;
  activities_count: number;
}

interface MatterCleanupModalProps {
  open: boolean;
  onClose: () => void;
  matters: CleanupMatterSource[];
}

export function MatterCleanupModal({
  open,
  onClose,
  matters,
}: MatterCleanupModalProps) {
  const router = useRouter();
  const [subTab, setSubTab] = useState<"cleanup" | "duplicates">("cleanup");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [comparingPair, setComparingPair] =
    useState<MatterDuplicatePair | null>(null);
  const [keepChoice, setKeepChoice] = useState<"older" | "newer">("older");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  const { cleanupSuggestions, duplicatePairs } = useMemo(
    () => detectMatterCleanupAndDuplicates(matters),
    [matters]
  );

  if (!open) return null;

  const allSelected =
    cleanupSuggestions.length > 0 &&
    selectedIds.length === cleanupSuggestions.length;

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cleanupSuggestions.map((c) => c.matterId));
    }
  }

  async function handleTrashSelected() {
    if (selectedIds.length === 0) return;
    setBusyKey("batch-trash");
    setFeedback(null);
    try {
      const res = await trashMattersBatchAction(selectedIds);
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudieron enviar a la papelera.",
        });
        return;
      }
      setFeedback({
        tone: "ok",
        text: `${res.data?.trashedCount ?? selectedIds.length} expediente(s) enviados a la papelera (recuperables durante 30 días).`,
      });
      setSelectedIds([]);
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleMergePair(
    keepId: string,
    mergeId: string,
    busyId: string
  ) {
    setBusyKey(busyId);
    setFeedback(null);
    try {
      const res = await mergeDuplicateMattersAction(keepId, mergeId);
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudieron unir los expedientes.",
        });
        return;
      }
      setComparingPair(null);
      setFeedback({
        tone: "ok",
        text: "Expedientes unidos correctamente. La ficha duplicada se ha enviado a la papelera.",
      });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDismissPair(pair: MatterDuplicatePair) {
    setBusyKey(`dismiss-${pair.older.id}-${pair.newer.id}`);
    setFeedback(null);
    try {
      const res = await dismissDuplicateMattersAction(
        pair.older.id,
        pair.newer.id
      );
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo marcar como distintos.",
        });
        return;
      }
      setFeedback({
        tone: "ok",
        text: "Marcados como asuntos distintos. No volverán a sugerirse como duplicados.",
      });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleMergeAllCompatible() {
    if (duplicatePairs.length === 0) return;
    setBusyKey("merge-all");
    setFeedback(null);
    const mergedIds = new Set<string>();
    let count = 0;
    try {
      for (const pair of duplicatePairs) {
        if (mergedIds.has(pair.older.id) || mergedIds.has(pair.newer.id)) {
          continue;
        }
        const res = await mergeDuplicateMattersAction(
          pair.older.id,
          pair.newer.id
        );
        if (res.ok) {
          mergedIds.add(pair.newer.id);
          count++;
        }
      }
      setFeedback({
        tone: "ok",
        text: `${count} pareja(s) unidas en bloque conservando la ficha más antigua.`,
      });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cleanup-modal-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-[760px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="cleanup-modal-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Limpiar expedientes y revisar duplicados
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Retira posibles gestiones internas a la papelera (recuperables 30
                días) o une parejas duplicadas conservando todos sus documentos y
                actuaciones.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-pestañas */}
        <HorizontalTabStrip
          ariaLabel="Opciones de limpieza de expedientes"
          listClassName="gap-2 border-b border-[var(--dd-border-subtle)] pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "cleanup"}
            onClick={() => {
              setSubTab("cleanup");
              setComparingPair(null);
            }}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === "cleanup"
                ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <span>Posibles gestiones internas</span>
            <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface)] px-1.5 py-0.5 text-[11px] tabular-nums">
              {cleanupSuggestions.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "duplicates"}
            onClick={() => {
              setSubTab("duplicates");
              setComparingPair(null);
            }}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === "duplicates"
                ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <GitMerge className="h-3.5 w-3.5 shrink-0" />
            <span>Duplicados</span>
            <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface)] px-1.5 py-0.5 text-[11px] tabular-nums">
              {duplicatePairs.length}
            </span>
          </button>
        </HorizontalTabStrip>

        {feedback && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-[var(--dd-radius-md)] border px-3.5 py-2.5 text-xs ${
              feedback.tone === "ok"
                ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                : "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
            }`}
          >
            {feedback.tone === "ok" ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Pestaña 1: Posibles gestiones internas / fichas vacías */}
        {subTab === "cleanup" && (
          <div className="space-y-4">
            {cleanupSuggestions.length === 0 ? (
              <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-6 py-10 text-center space-y-1.5">
                <CheckCircle2 className="mx-auto h-6 w-6 text-[var(--dd-success)]" />
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Tu lista de expedientes está limpia
                </p>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  No se detectan gestiones internas, fichas de prueba ni asuntos
                  vacíos sin actividad.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--dd-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded accent-[var(--dd-primary)]"
                    />
                    <span>
                      Seleccionar todos ({selectedIds.length}/
                      {cleanupSuggestions.length})
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={
                      selectedIds.length === 0 || busyKey === "batch-trash"
                    }
                    onClick={handleTrashSelected}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-danger)] hover:text-white disabled:opacity-50"
                  >
                    {busyKey === "batch-trash" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>
                      Enviar seleccionados a papelera ({selectedIds.length})
                    </span>
                  </button>
                </div>

                <ul className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)]">
                  {cleanupSuggestions.map((item) => {
                    const checked = selectedIds.includes(item.matterId);
                    return (
                      <li
                        key={item.matterId}
                        className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelect(item.matterId)}
                            aria-label={`Seleccionar ${item.referenceNumber}`}
                            className="mt-1 h-4 w-4 rounded accent-[var(--dd-primary)]"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                                {item.referenceNumber}
                              </span>
                              <Link
                                href={`/app/expedientes/${item.matterId}`}
                                onClick={onClose}
                                className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] hover:underline"
                              >
                                {item.title}
                              </Link>
                              <MatterStatusBadge status={item.status} />
                            </div>
                            <p className="text-xs text-[var(--dd-text-secondary)]">
                              {item.clientName} · {item.reason}
                            </p>
                            <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                              Documentos adjuntos: {item.documentsCount}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={busyKey === `one-${item.matterId}`}
                          onClick={async () => {
                            setBusyKey(`one-${item.matterId}`);
                            setFeedback(null);
                            try {
                              const res = await trashMattersBatchAction([
                                item.matterId,
                              ]);
                              if (res.ok) {
                                setFeedback({
                                  tone: "ok",
                                  text: `${item.referenceNumber} enviado a la papelera (recuperable 30 días).`,
                                });
                                setSelectedIds((prev) =>
                                  prev.filter((id) => id !== item.matterId)
                                );
                                router.refresh();
                              } else {
                                setFeedback({
                                  tone: "error",
                                  text:
                                    res.error ??
                                    "No se pudo enviar a la papelera.",
                                });
                              }
                            } finally {
                              setBusyKey(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Papelera</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}

        {/* Pestaña 2: Duplicados */}
        {subTab === "duplicates" && (
          <div className="space-y-4">
            {comparingPair ? (
              <div className="space-y-4 rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    Comparar y elegir qué ficha conservar
                  </h3>
                  <button
                    type="button"
                    onClick={() => setComparingPair(null)}
                    className="text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  >
                    Volver a parejas
                  </button>
                </div>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Motivo de coincidencia: <strong>{comparingPair.matchReason}</strong>.
                  Todas las actuaciones, documentos, plazos, partes y partidas
                  económicas pasarán a la ficha que conserves.
                </p>

                <div className="grid gap-3 sm:grid-cols-2">
                  {(["older", "newer"] as const).map((side) => {
                    const m = comparingPair[side];
                    const selected = keepChoice === side;
                    return (
                      <button
                        key={side}
                        type="button"
                        onClick={() => setKeepChoice(side)}
                        className={`rounded-[var(--dd-radius-md)] border p-3.5 text-left space-y-1.5 transition-colors ${
                          selected
                            ? "border-[var(--dd-primary)] bg-[var(--dd-primary-soft)]"
                            : "border-[var(--dd-border)] bg-[var(--dd-surface)] hover:border-[var(--dd-border-strong)]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                            {m.reference_number}
                          </span>
                          <span className="text-[11px] font-semibold text-[var(--dd-text-secondary)]">
                            {side === "older" ? "Más antigua" : "Más reciente"}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                          {m.title}
                        </p>
                        <p className="text-xs text-[var(--dd-text-secondary)]">
                          Órgano: {m.court || "—"} · Autos: {m.case_number || "—"}
                        </p>
                        <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                          Creada: {formatShortDate(m.created_at)} · Docs:{" "}
                          {m.documents_count ?? 0}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setComparingPair(null)}
                    className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3.5 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === "compare-merge"}
                    onClick={() => {
                      const keep =
                        keepChoice === "older"
                          ? comparingPair.older.id
                          : comparingPair.newer.id;
                      const merge =
                        keepChoice === "older"
                          ? comparingPair.newer.id
                          : comparingPair.older.id;
                      void handleMergePair(keep, merge, "compare-merge");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                  >
                    {busyKey === "compare-merge" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <GitMerge className="h-3.5 w-3.5" />
                    )}
                    <span>Unir conservando la seleccionada</span>
                  </button>
                </div>
              </div>
            ) : duplicatePairs.length === 0 ? (
              <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-6 py-10 text-center space-y-1.5">
                <CheckCircle2 className="mx-auto h-6 w-6 text-[var(--dd-success)]" />
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  No se detectan expedientes duplicados
                </p>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Comprobamos NIG, número de autos, cliente y coincidencia de
                  asunto.
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--dd-text-secondary)]">
                    Al unir en bloque se conserva la ficha más antigua. Pulsa
                    «Comparar y unir» si prefieres elegir la otra.
                  </p>
                  <button
                    type="button"
                    disabled={busyKey === "merge-all"}
                    onClick={handleMergeAllCompatible}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                  >
                    {busyKey === "merge-all" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <GitMerge className="h-3.5 w-3.5" />
                    )}
                    <span>Unir en bloque ({duplicatePairs.length})</span>
                  </button>
                </div>

                <ul className="space-y-3">
                  {duplicatePairs.map((pair) => {
                    const key = `${pair.older.id}-${pair.newer.id}`;
                    return (
                      <li
                        key={key}
                        className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--dd-warning)]">
                            {pair.matchReason}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyKey === `merge-${key}`}
                              onClick={() =>
                                handleMergePair(
                                  pair.older.id,
                                  pair.newer.id,
                                  `merge-${key}`
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                            >
                              <GitMerge className="h-3 w-3" />
                              <span>Unir</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setComparingPair(pair);
                                setKeepChoice("older");
                              }}
                              className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                            >
                              Comparar y unir
                            </button>
                            <button
                              type="button"
                              disabled={busyKey === `dismiss-${key}`}
                              onClick={() => handleDismissPair(pair)}
                              className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                            >
                              Son distintos
                            </button>
                          </div>
                        </div>

                        <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-3">
                            <p className="font-mono font-semibold text-[var(--dd-primary)] tabular-nums">
                              {pair.older.reference_number} · Más antigua
                            </p>
                            <p className="mt-0.5 font-semibold text-[var(--dd-text-primary)]">
                              {pair.older.title}
                            </p>
                            <p className="text-[var(--dd-text-muted)]">
                              {pair.older.client_name} · Autos{" "}
                              {pair.older.case_number || "—"}
                            </p>
                          </div>
                          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-3">
                            <p className="font-mono font-semibold text-[var(--dd-text-secondary)] tabular-nums">
                              {pair.newer.reference_number} · Más reciente
                            </p>
                            <p className="mt-0.5 font-semibold text-[var(--dd-text-primary)]">
                              {pair.newer.title}
                            </p>
                            <p className="text-[var(--dd-text-muted)]">
                              {pair.newer.client_name} · Autos{" "}
                              {pair.newer.case_number || "—"}
                            </p>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
