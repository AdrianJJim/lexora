"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileCheck2,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import type { DocumentReviewIssue } from "@/types/database";

interface DocumentReviewExportModalProps {
  open: boolean;
  reviewId: string;
  documentName: string;
  isDocxOriginal: boolean;
  acceptedIssues: DocumentReviewIssue[];
  onClose: () => void;
  onSavedCopy?: () => void;
}

export function DocumentReviewExportModal({
  open,
  reviewId,
  documentName,
  isDocxOriginal,
  acceptedIssues,
  onClose,
  onSavedCopy,
}: DocumentReviewExportModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    acceptedIssues.map((i) => i.id)
  );
  const [saveCopyToDocuments, setSaveCopyToDocuments] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneNotice, setDoneNotice] = useState<string | null>(null);

  if (!open) return null;

  const activeSelection = acceptedIssues.filter((i) =>
    selectedIds.includes(i.id)
  );

  function toggleId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleExport() {
    if (activeSelection.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    setDoneNotice(null);

    try {
      const patches = activeSelection.map((i) => ({
        issueId: i.id,
        originalExcerpt: i.excerpt,
        replacementText: i.accepted_correction!.trim(),
      }));

      const res = await fetch(
        `/api/reviews/${encodeURIComponent(reviewId)}/export-docx`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ patches, saveCopyToDocuments }),
        }
      );

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "No se pudo generar la copia DOCX revisada.");
        return;
      }

      const appliedCount = res.headers.get("X-Lexora-Review-Applied-Count");
      const skippedCount = res.headers.get("X-Lexora-Review-Skipped-Count");
      const blob = await res.blob();
      const baseTitle = documentName.replace(/\.(docx|pdf)$/i, "");
      const filename = `${baseTitle} (revisado).docx`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (saveCopyToDocuments) {
        onSavedCopy?.();
      }

      setDoneNotice(
        `Copia «${filename}» descargada (${appliedCount ?? patches.length} cambio(s) aplicado(s)${
          Number(skippedCount ?? 0) > 0
            ? `, ${skippedCount} sin coincidencia exacta en XML`
            : ""
        }). El documento original permanece intacto.`
      );
    } catch {
      setError("Error de conexión al generar la copia revisada.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-docx-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={() => !busy && onClose()}
        aria-hidden="true"
      />

      <div className="relative z-10 flex max-h-[86dvh] w-full max-w-[740px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--dd-border)] px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <FileCheck2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="export-docx-title"
                className="truncate text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Revisar cambios y generar copia DOCX
              </h2>
              <p className="truncate text-xs text-[var(--dd-text-muted)]">
                {isDocxOriginal
                  ? "Conserva el formato, estilos y estructura del DOCX original."
                  : "El original es PDF: se generará un DOCX limpio con el membrete del despacho."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => !busy && onClose()}
            aria-label="Cerrar diálogo"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-success)]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>El documento original nunca se modifica.</strong>{" "}
              Verifica cada sustitución antes de descargar la copia revisada.
            </span>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {doneNotice && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-success)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{doneNotice}</span>
            </div>
          )}

          <div className="space-y-3">
            {acceptedIssues.map((issue) => {
              const checked = selectedIds.includes(issue.id);
              return (
                <label
                  key={issue.id}
                  className={`block rounded-[var(--dd-radius-md)] border p-3.5 cursor-pointer transition-colors ${
                    checked
                      ? "border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)]"
                      : "border-[var(--dd-border)] bg-[var(--dd-surface)] opacity-70"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(issue.id)}
                      className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
                    />
                    <div className="min-w-0 flex-1 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--dd-text-primary)]">
                          {issue.title}
                        </span>
                        <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                          Página {issue.page}
                        </span>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]/50 p-2.5">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-danger)]">
                            Fragmento original
                          </p>
                          <p className="text-[var(--dd-text-secondary)] line-through">
                            {issue.excerpt}
                          </p>
                        </div>
                        <div className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)]/50 p-2.5">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-success)]">
                            Texto corregido aprobado
                          </p>
                          <p className="text-[var(--dd-text-primary)]">
                            {issue.accepted_correction}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>

          <label className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={saveCopyToDocuments}
              onChange={(e) => setSaveCopyToDocuments(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--dd-primary)]"
            />
            <span>
              Guardar también esta copia revisada como un documento nuevo en
              Lexora (interno, sin sobrescribir el original)
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={busy || activeSelection.length === 0}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50 min-h-[38px]"
          >
            {busy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Generando copia DOCX...</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>
                  Descargar copia revisada ({activeSelection.length})
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
