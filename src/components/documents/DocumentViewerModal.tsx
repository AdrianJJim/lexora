"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import type { DocumentRecord } from "@/types/database";
import { formatBytes, formatDateTime } from "@/lib/crm/constants";
import { DocumentCategoryBadge } from "@/components/ui/StatusBadge";

interface DocumentViewerModalProps {
  document: DocumentRecord | null;
  onClose: () => void;
}

export function DocumentViewerModal({
  document: doc,
  onClose,
}: DocumentViewerModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState("");
  const [tab, setTab] = useState<"preview" | "text">("preview");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSignedUrl(null);
    setExtractedText(doc.extracted_text || "");
    setTab("preview");

    fetch(`/api/documents/${doc.id}`)
      .then((res) => res.json())
      .then(
        (data: {
          ok?: boolean;
          url?: string;
          extractedText?: string;
          error?: string;
        }) => {
          if (cancelled) return;
          if (!data.ok || !data.url) {
            setError(data.error ?? "No se pudo abrir el documento.");
            return;
          }
          setSignedUrl(data.url);
          if (typeof data.extractedText === "string") {
            setExtractedText(data.extractedText);
          }
        }
      )
      .catch(() => {
        if (!cancelled) setError("Error de conexión al cargar el documento.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [doc, onClose]);

  if (!doc) return null;

  const isPdf = doc.mime_type === "application/pdf";
  const isImage = doc.mime_type.startsWith("image/");
  const isPlainText = doc.mime_type === "text/plain";

  async function handleDownload() {
    if (!doc) return;
    const res = await fetch(`/api/documents/${doc.id}?download=1`);
    const data = (await res.json()) as { ok?: boolean; url?: string };
    if (data.ok && data.url) {
      window.open(data.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="doc-viewer-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-[88dvh] w-full max-w-[980px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
        {/* Cabecera */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dd-border)] px-5 py-3.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="doc-viewer-title"
                className="truncate text-base font-semibold text-[var(--dd-text-primary)]"
              >
                {doc.name}
              </h2>
              <DocumentCategoryBadge category={doc.category} />
            </div>
            <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
              {formatBytes(doc.size_bytes)} · Subido el {formatDateTime(doc.created_at)}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[36px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Descargar</span>
            </button>
            {signedUrl && (
              <a
                href={signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[36px]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Abrir pestaña</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Pestañas Vista previa / Texto indexado */}
        <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-5 py-2">
          <button
            type="button"
            onClick={() => setTab("preview")}
            className={`rounded-[var(--dd-radius-sm)] px-3 py-1 text-xs font-semibold transition-colors ${
              tab === "preview"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            Vista previa
          </button>
          <button
            type="button"
            onClick={() => setTab("text")}
            className={`rounded-[var(--dd-radius-sm)] px-3 py-1 text-xs font-semibold transition-colors ${
              tab === "text"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            Texto indexado ({extractedText.length > 0 ? "disponible" : "sin texto"})
          </button>
        </div>

        {/* Contenido */}
        <div className="flex-1 overflow-auto bg-[var(--dd-bg)] p-4">
          {loading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-[var(--dd-text-secondary)]">
              <Loader2 className="h-5 w-5 animate-spin text-[var(--dd-primary)]" />
              <span>Cargando documento...</span>
            </div>
          ) : error ? (
            <div className="mx-auto mt-10 max-w-md rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-5 text-sm text-[var(--dd-danger)] flex items-start gap-3">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : tab === "text" ? (
            <div className="mx-auto max-w-[760px] rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6">
              {extractedText ? (
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--dd-text-primary)]">
                  {extractedText}
                </pre>
              ) : (
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  No se ha extraído texto buscable de este archivo (por ejemplo, si
                  es una imagen o un PDF escaneado sin capa de texto).
                </p>
              )}
            </div>
          ) : isPdf && signedUrl ? (
            <iframe
              src={signedUrl}
              title={doc.name}
              className="h-full w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-white"
            />
          ) : isImage && signedUrl ? (
            <div className="flex h-full items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={signedUrl}
                alt={doc.name}
                className="max-h-full max-w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] object-contain"
              />
            </div>
          ) : (isPlainText || extractedText) ? (
            <div className="mx-auto max-w-[760px] rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--dd-text-primary)]">
                {extractedText}
              </pre>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <FileText className="h-10 w-10 text-[var(--dd-text-muted)]" />
              <p className="text-sm text-[var(--dd-text-secondary)]">
                Este formato no admite vista previa embebida. Puedes descargarlo para
                abrirlo en tu equipo.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)]"
              >
                <Download className="h-4 w-4" />
                <span>Descargar archivo</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
