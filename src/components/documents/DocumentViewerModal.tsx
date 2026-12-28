"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  Loader2,
  Printer,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  DocumentAiAnalysis,
  DocumentRecord,
  Profile,
} from "@/types/database";
import { formatBytes, formatDateTime, formatShortDate } from "@/lib/crm/constants";
import { calculateProceduralDeadline } from "@/lib/legal/deadlines";
import { createDeadlineAction } from "@/app/actions/deadlines";
import { trashDocumentAction } from "@/app/actions/documents";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import { printHtmlDocument } from "@/lib/templates/print-html";
import { downloadDocumentById } from "@/lib/documents/download";
import { DocumentCategoryBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";

interface DocumentViewerModalProps {
  document: DocumentRecord | null;
  onClose: () => void;
  allowAiAnalysis?: boolean;
  firmProfile?: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
}

export function DocumentViewerModal({
  document: doc,
  onClose,
  allowAiAnalysis = true,
  firmProfile = null,
}: DocumentViewerModalProps) {
  const router = useRouter();
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [extractedText, setExtractedText] = useState("");
  const [analysis, setAnalysis] = useState<DocumentAiAnalysis | null>(null);
  const [tab, setTab] = useState<"preview" | "ai" | "text">("preview");
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);
  const [fetchedFirmProfile, setFetchedFirmProfile] = useState<
    DocumentViewerModalProps["firmProfile"]
  >(null);
  const [anonymizePii, setAnonymizePii] = useState(true);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [savingDeadlineIdx, setSavingDeadlineIdx] = useState<number | null>(
    null
  );
  const [savedDeadlineIndices, setSavedDeadlineIndices] = useState<number[]>(
    []
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setAnalysisError(null);
    setSignedUrl(null);
    setExtractedText(doc.extracted_text || "");
    setAnalysis(doc.ai_analysis ?? null);
    setSavedDeadlineIndices([]);
    setConfirmTrashOpen(false);

    const isLegacyTextOnly =
      doc.mime_type === "message/rfc822" ||
      doc.mime_type === "application/msword" ||
      doc.name.toLowerCase().endsWith(".eml") ||
      doc.name.toLowerCase().endsWith(".doc");

    setTab(isLegacyTextOnly ? "text" : "preview");

    fetch(`/api/documents/${doc.id}`)
      .then((res) => res.json())
      .then(
        (data: {
          ok?: boolean;
          url?: string;
          extractedText?: string;
          firmProfile?: DocumentViewerModalProps["firmProfile"];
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
          if (data.firmProfile) {
            setFetchedFirmProfile(data.firmProfile);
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
      if (e.key === "Escape" && !confirmTrashOpen) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [doc, confirmTrashOpen, onClose]);

  if (!doc) return null;

  const isPdf =
    doc.mime_type === "application/pdf" ||
    doc.name.toLowerCase().endsWith(".pdf");
  const isImage = doc.mime_type.startsWith("image/");
  const isDocx =
    doc.mime_type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    doc.name.toLowerCase().endsWith(".docx");
  const isPlainText =
    doc.mime_type === "text/plain" || doc.mime_type === "message/rfc822";

  const previewTabUrl = `/api/documents/${encodeURIComponent(doc.id)}?mode=preview`;
  const embeddedPreviewUrl = `${previewTabUrl}&embed=1`;

  const canExportLetterheadPdf =
    allowAiAnalysis && extractedText.trim().length >= 30;

  async function handleDownload() {
    if (!doc || downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const result = await downloadDocumentById(doc.id, doc.name);
      if (!result.ok && result.error) {
        setError(result.error);
      }
    } finally {
      setDownloading(false);
    }
  }

  async function handleExportLetterheadPdf() {
    if (!doc || !extractedText.trim() || exportingPdf) return;
    setExportingPdf(true);
    setError(null);
    try {
      const html = buildLetterheadPrintHtml({
        title: doc.name,
        bodyText: extractedText,
        dateLabel: formatShortDate(doc.created_at),
        firmProfile: firmProfile ?? fetchedFirmProfile,
      });
      const result = await printHtmlDocument(html, {
        documentTitle: doc.name,
      });
      if (!result.ok && result.error) {
        setError(result.error);
      }
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleMoveToTrash() {
    if (!doc) return;
    setTrashing(true);
    setError(null);
    try {
      const res = await trashDocumentAction(doc.id, doc.matter_id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar a la papelera.");
        return;
      }
      setConfirmTrashOpen(false);
      router.refresh();
      onClose();
    } finally {
      setTrashing(false);
    }
  }

  async function handleAnalyze() {
    if (!doc) return;
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const res = await fetch("/api/ai/analyze-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: doc.id, anonymize: anonymizePii }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: DocumentAiAnalysis;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.analysis) {
        setAnalysisError(
          data.error ?? "No se pudo analizar el documento con IA."
        );
        return;
      }
      setAnalysis(data.analysis);
      setSavedDeadlineIndices([]);
      router.refresh();
    } catch {
      setAnalysisError("Error de conexión al analizar el documento.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSaveSuggestedDeadline(
    idx: number,
    suggestion: NonNullable<DocumentAiAnalysis["suggested_deadlines"]>[number]
  ) {
    if (!doc) return;
    setSavingDeadlineIdx(idx);
    setAnalysisError(null);

    try {
      let dueDate =
        suggestion.due_date && /^\d{4}-\d{2}-\d{2}$/.test(suggestion.due_date)
          ? suggestion.due_date
          : "";
      let graceDate = "";
      let basis = suggestion.notes ?? "";

      if (!dueDate) {
        const todayIso = new Date().toISOString().slice(0, 10);
        const days = Math.max(1, Math.floor(suggestion.days ?? 10));
        const unit =
          suggestion.unit === "naturales" || suggestion.unit === "meses"
            ? suggestion.unit
            : "habiles";
        const calc = calculateProceduralDeadline({
          notificationDate: todayIso,
          amount: days,
          unit,
        });
        dueDate = calc.dueDate;
        graceDate = calc.graceDate ?? "";
        basis = `Calculado desde hoy (${todayIso}) a partir de "${doc.name}". ${calc.explanation}`;
      }

      const res = await createDeadlineAction({
        title: suggestion.title,
        itemType: "plazo",
        matterId: doc.matter_id ?? "",
        dueDate,
        graceDate,
        jurisdiction: "civil",
        calculationBasis: basis,
        priority: "alta",
        notes: `Propuesto automáticamente por IA al leer "${doc.name}". Revisa siempre la fecha en la resolución original.`,
      });

      if (!res.ok) {
        setAnalysisError(res.error ?? "No se pudo guardar el plazo.");
        return;
      }

      setSavedDeadlineIndices((prev) => [...prev, idx]);
      router.refresh();
    } finally {
      setSavingDeadlineIdx(null);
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

      <div className="relative z-10 flex h-[88dvh] w-full max-w-[1040px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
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
              {formatBytes(doc.size_bytes)} · Subido el{" "}
              {formatDateTime(doc.created_at)}
              {doc.folder && doc.matter_id ? ` · Carpeta: ${doc.folder}` : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {allowAiAnalysis && (isPdf || isDocx) && (
              <Link
                href={`/app/revisor?documentId=${encodeURIComponent(doc.id)}${
                  doc.matter_id
                    ? `&matterId=${encodeURIComponent(doc.matter_id)}`
                    : ""
                }`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[36px]"
              >
                <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Revisar escrito con IA</span>
              </Link>
            )}

            {allowAiAnalysis && (
              <button
                type="button"
                onClick={() => {
                  setTab("ai");
                  if (!analysis && !analyzing) {
                    void handleAnalyze();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[36px]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{analysis ? "Ver análisis IA" : "Analizar con IA"}</span>
              </button>
            )}

            {canExportLetterheadPdf && (
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => {
                  void handleExportLetterheadPdf();
                }}
                title="Maquetar e imprimir en PDF con el membrete del despacho"
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-60 min-h-[36px]"
              >
                {exportingPdf ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                ) : (
                  <Printer className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                )}
                <span className="hidden md:inline">
                  {exportingPdf ? "Preparando PDF..." : "PDF con membrete"}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={downloading}
              onClick={() => {
                void handleDownload();
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-60 min-h-[36px]"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {downloading ? "Descargando..." : "Descargar"}
              </span>
            </button>

            <a
              href={previewTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Abrir vista previa en pestaña nueva"
              aria-label="Abrir vista previa en pestaña nueva"
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-2 text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[36px]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>

            {allowAiAnalysis && !doc.deleted_at && (
              <button
                type="button"
                disabled={trashing}
                onClick={() => setConfirmTrashOpen(true)}
                title="Borrar documento (enviar a la papelera durante 30 días)"
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-secondary)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[36px]"
              >
                {trashing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">A la papelera</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar visor"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Pestañas */}
        {allowAiAnalysis && (
          <HorizontalTabStrip
            ariaLabel="Vistas del documento"
            className="border-b border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-4 sm:px-5 py-2"
            listClassName="gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "preview"}
              onClick={() => setTab("preview")}
              className={`shrink-0 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-3 py-1 text-xs font-semibold transition-colors ${
                tab === "preview"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              Vista previa
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "text"}
              onClick={() => setTab("text")}
              className={`shrink-0 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-3 py-1 text-xs font-semibold transition-colors ${
                tab === "text"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              Texto ({extractedText.length > 0 ? "extraído" : "sin texto"})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              onClick={() => setTab("ai")}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-3 py-1 text-xs font-semibold transition-colors ${
                tab === "ai"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              <span>Análisis IA {analysis ? "(listo)" : ""}</span>
            </button>
          </HorizontalTabStrip>
        )}

        {/* Contenido */}
        <div className="flex-1 overflow-auto bg-[var(--dd-bg)] p-4">
          {tab === "ai" ? (
            <div className="mx-auto max-w-[780px] space-y-4">
              {analysisError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{analysisError}</span>
                </div>
              )}

              {analyzing ? (
                <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-10 text-center space-y-3">
                  <Loader2 className="mx-auto h-7 w-7 animate-spin text-[var(--dd-primary)]" />
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    Leyendo documento y extrayendo fechas, partes y plazos...
                  </p>
                  <p className="text-xs text-[var(--dd-text-muted)]">
                    Esto suele tardar entre 3 y 8 segundos.
                  </p>
                </div>
              ) : !analysis ? (
                <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-8 text-center space-y-4">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-[var(--dd-text-primary)]">
                      Lectura inteligente del documento
                    </h3>
                    <p className="text-sm text-[var(--dd-text-secondary)]">
                      Extrae automáticamente el resumen ejecutivo, partes
                      implicadas, fechas clave y plazos propuestos para guardar en
                      el expediente en 1 clic.
                    </p>
                  </div>
                  <label
                    htmlFor="doc-anonymize-pii"
                    className="mx-auto inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none"
                  >
                    <input
                      id="doc-anonymize-pii"
                      type="checkbox"
                      checked={anonymizePii}
                      onChange={(e) => setAnonymizePii(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
                    />
                    <span>
                      Proteger secreto profesional (pseudonimizar PII antes de enviar)
                    </span>
                  </label>
                  <div>
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                    >
                      <Sparkles className="h-4 w-4" />
                      <span>Analizar documento con IA</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
                        {analysis.document_type || "Documento analizado"}
                      </span>
                      <button
                        type="button"
                        onClick={handleAnalyze}
                        className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                      >
                        Volver a analizar
                      </button>
                    </div>
                    <h3 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                      Resumen ejecutivo
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--dd-text-primary)]">
                      {analysis.summary}
                    </p>
                    {analysis.privacy_report && (
                      <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-secondary)]">
                        <ShieldCheck
                          className={`h-4 w-4 shrink-0 ${
                            analysis.privacy_report.mode === "pseudonymized"
                              ? "text-[var(--dd-success)]"
                              : "text-[var(--dd-warning)]"
                          }`}
                        />
                        <span>{analysis.privacy_report.summary}</span>
                      </div>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                        <Users className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                        <span>Partes e intervinientes</span>
                      </div>
                      {analysis.parties && analysis.parties.length > 0 ? (
                        <ul className="space-y-1.5 text-sm text-[var(--dd-text-secondary)]">
                          {analysis.parties.map((party) => (
                            <li key={party} className="flex items-start gap-2">
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--dd-primary)]" />
                              <span>{party}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[var(--dd-text-muted)]">
                          No se detectaron partes explícitas.
                        </p>
                      )}
                    </div>

                    <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                        <Calendar className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                        <span>Fechas importantes</span>
                      </div>
                      {analysis.key_dates && analysis.key_dates.length > 0 ? (
                        <ul className="space-y-2 text-xs">
                          {analysis.key_dates.map((kd, i) => (
                            <li
                              key={`${kd.label}-${i}`}
                              className="flex items-baseline justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-1.5 last:border-none last:pb-0"
                            >
                              <span className="text-[var(--dd-text-secondary)]">
                                {kd.label}
                              </span>
                              <span className="font-mono font-semibold text-[var(--dd-text-primary)] tabular-nums shrink-0">
                                {kd.date}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-[var(--dd-text-muted)]">
                          Sin fechas relevantes detectadas.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Plazos propuestos */}
                  <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                      Plazos y actuaciones detectados
                    </h3>
                    {analysis.suggested_deadlines &&
                    analysis.suggested_deadlines.length > 0 ? (
                      <div className="space-y-2.5">
                        {analysis.suggested_deadlines.map((dl, idx) => {
                          const alreadySaved =
                            savedDeadlineIndices.includes(idx);
                          return (
                            <div
                              key={`${dl.title}-${idx}`}
                              className="flex flex-col gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                                  {dl.title}
                                </p>
                                <p className="text-xs text-[var(--dd-text-secondary)]">
                                  {dl.due_date
                                    ? `Fecha detectada: ${dl.due_date}`
                                    : dl.days
                                    ? `Duración detectada: ${dl.days} ${dl.unit ?? "días hábiles"}`
                                    : "Plazo propuesto"}
                                  {dl.notes ? ` · ${dl.notes}` : ""}
                                </p>
                              </div>
                              {alreadySaved ? (
                                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--dd-success)]">
                                  <CheckCircle2 className="h-4 w-4" />
                                  Guardado
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={savingDeadlineIdx === idx}
                                  onClick={() =>
                                    handleSaveSuggestedDeadline(idx, dl)
                                  }
                                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[34px]"
                                >
                                  {savingDeadlineIdx === idx ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <BookmarkPlus className="h-3.5 w-3.5" />
                                  )}
                                  <span>Guardar plazo</span>
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--dd-text-muted)]">
                        No se han detectado plazos procesales explícitos en este documento.
                      </p>
                    )}

                    <p className="pt-1 text-[11px] text-[var(--dd-text-muted)]">
                      La IA puede equivocarse: revisa siempre el texto original
                      y verifica fechas y plazos antes de actuar.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : loading ? (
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
            <div className="mx-auto max-w-[780px] rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 space-y-3">
              {extractedText ? (
                <>
                  <p className="text-xs text-[var(--dd-text-muted)]">
                    Texto extraído del archivo (de Word o correos .eml se
                    muestra su texto; para ver el formato original, descárgalo).
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--dd-text-primary)]">
                    {extractedText}
                  </pre>
                </>
              ) : (
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  No se ha extraído texto buscable de este archivo. Puedes usar
                  la pestaña <strong>Análisis IA</strong> para leerlo visualmente.
                </p>
              )}
            </div>
          ) : isPdf && signedUrl ? (
            <iframe
              src={signedUrl}
              title={doc.name}
              className="h-full w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-white"
            />
          ) : isDocx ? (
            <iframe
              src={embeddedPreviewUrl}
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
          ) : isPlainText || extractedText ? (
            <div className="mx-auto max-w-[780px] rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6">
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--dd-text-primary)]">
                {extractedText}
              </pre>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <FileText className="h-10 w-10 text-[var(--dd-text-muted)]" />
              <p className="text-sm text-[var(--dd-text-secondary)]">
                Este formato no admite vista previa embebida. Puedes descargarlo
                para abrirlo en tu equipo.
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

      <ConfirmDialog
        open={confirmTrashOpen}
        title={`¿Seguro que quieres borrar "${doc.name}"?`}
        description="El documento se enviará a la papelera durante 30 días. Podrás recuperarlo desde Documentos → Papelera antes de que se elimine definitivamente."
        confirmLabel="Sí, borrar documento"
        loadingLabel="Borrando..."
        loading={trashing}
        onConfirm={handleMoveToTrash}
        onCancel={() => {
          if (!trashing) setConfirmTrashOpen(false);
        }}
      />
    </div>
  );
}
