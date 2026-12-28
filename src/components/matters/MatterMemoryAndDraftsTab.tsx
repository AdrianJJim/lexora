"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Brain,
  Check,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileSearch,
  FileText,
  Loader2,
  Printer,
  Save,
} from "lucide-react";
import type {
  Client,
  DocumentRecord,
  DocumentTemplate,
  Matter,
  Profile,
} from "@/types/database";
import { buildSelectableTemplates } from "@/lib/templates/common-templates";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import { printHtmlDocument } from "@/lib/templates/print-html";
import { downloadDocumentById } from "@/lib/documents/download";
import { formatShortDate, TEMPLATE_TYPE_LABELS } from "@/lib/crm/constants";
import { updateMatterAiMemoryAction } from "@/app/actions/matters";
import { MatterAiDraftTab } from "@/components/matters/MatterAiDraftTab";
import { HighlightedDraftPreview } from "@/components/templates/HighlightedDraftPreview";

interface MatterMemoryAndDraftsTabProps {
  matter: Matter;
  client: Client | null;
  profile: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
  firmTemplates?: DocumentTemplate[];
  onOpenDocument?: (doc: DocumentRecord) => void;
}

export function MatterMemoryAndDraftsTab({
  matter,
  client,
  profile,
  firmTemplates = [],
  onOpenDocument,
}: MatterMemoryAndDraftsTabProps) {
  const router = useRouter();
  const [aiFacts, setAiFacts] = useState(matter.ai_facts ?? "");
  const [aiStrategy, setAiStrategy] = useState(matter.ai_strategy ?? "");
  const [aiInstructions, setAiInstructions] = useState(
    matter.ai_instructions ?? ""
  );
  const [savingMemory, setSavingMemory] = useState(false);
  const [memorySaved, setMemorySaved] = useState(false);
  const [memoryError, setMemoryError] = useState<string | null>(null);

  // Escritos desde plantilla (del despacho primero, marcadas como «del despacho» o «Word del despacho»)
  const selectableTemplates = useMemo(
    () => buildSelectableTemplates(firmTemplates),
    [firmTemplates]
  );
  const firmOptions = useMemo(
    () => selectableTemplates.filter((t) => t.origin !== "common"),
    [selectableTemplates]
  );
  const commonOptions = useMemo(
    () => selectableTemplates.filter((t) => t.origin === "common"),
    [selectableTemplates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState(
    selectableTemplates[0]?.id ?? ""
  );
  const [extraText, setExtraText] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{
    renderedText: string;
    missingCount: number;
  } | null>(null);
  const [generating, setGenerating] = useState(false);
  const [tplError, setTplError] = useState<string | null>(null);
  const [generatedDoc, setGeneratedDoc] = useState<{
    document: DocumentRecord;
    renderedText: string;
    missingCount: number;
    sourceKind: "text" | "docx";
  } | null>(null);

  const selectedTemplate = useMemo(
    () => selectableTemplates.find((t) => t.id === selectedTemplateId) ?? null,
    [selectableTemplates, selectedTemplateId]
  );

  async function handleSaveMemory(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSavingMemory(true);
    setMemoryError(null);
    setMemorySaved(false);
    try {
      const res = await updateMatterAiMemoryAction({
        matterId: matter.id,
        aiFacts,
        aiStrategy,
        aiInstructions,
      });
      if (!res.ok) {
        setMemoryError(res.error ?? "No se pudo guardar la memoria.");
        return;
      }
      setMemorySaved(true);
      router.refresh();
    } finally {
      setSavingMemory(false);
    }
  }

  async function handlePreviewTemplate() {
    if (!selectedTemplateId) return;
    setPreviewLoading(true);
    setTplError(null);
    try {
      const res = await fetch("/api/templates/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "preview",
          templateId: selectedTemplateId,
          matterId: matter.id,
          extraText,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        renderedText?: string;
        missingCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || typeof data.renderedText !== "string") {
        setTplError(data.error ?? "No se pudo previsualizar la plantilla.");
        return;
      }
      setPreviewData({
        renderedText: data.renderedText,
        missingCount: data.missingCount ?? 0,
      });
    } catch {
      setTplError("Error de conexión al previsualizar la plantilla.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleGenerateDraft() {
    if (!selectedTemplateId) return;
    setGenerating(true);
    setTplError(null);
    try {
      const res = await fetch("/api/templates/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          templateId: selectedTemplateId,
          matterId: matter.id,
          extraText,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        document?: DocumentRecord;
        renderedText?: string;
        missingCount?: number;
        sourceKind?: "text" | "docx";
        error?: string;
      };
      if (!res.ok || !data.ok || !data.document) {
        setTplError(data.error ?? "No se pudo generar el borrador.");
        return;
      }
      setGeneratedDoc({
        document: data.document,
        renderedText: data.renderedText ?? "",
        missingCount: data.missingCount ?? 0,
        sourceKind: data.sourceKind ?? "text",
      });
      setPreviewData({
        renderedText: data.renderedText ?? "",
        missingCount: data.missingCount ?? 0,
      });
      router.refresh();
    } catch {
      setTplError("Error de conexión al generar el borrador.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownloadWord(docId: string, docName?: string) {
    const result = await downloadDocumentById(docId, docName);
    if (!result.ok && result.error) {
      setTplError(result.error);
    }
  }

  async function handleExportLetterheadPdf(
    doc: DocumentRecord,
    bodyText: string
  ) {
    const html = buildLetterheadPrintHtml({
      title: doc.name,
      bodyText,
      dateLabel: formatShortDate(doc.created_at),
      firmProfile: profile,
    });
    const result = await printHtmlDocument(html, { documentTitle: doc.name });
    if (!result.ok && result.error) {
      setTplError(result.error);
    }
  }

  return (
    <div className="space-y-8">
      {/* Acceso rápido al Revisor inteligente de escritos con contexto del expediente */}
      <div className="flex flex-col gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Revisor inteligente de escritos
            </p>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Contrasta demandas, contestaciones o recursos de {matter.reference_number} con la memoria del expediente, partes, fechas, cuantías y anexos antes de presentarlos.
            </p>
          </div>
        </div>
        <Link
          href={`/app/revisor?matterId=${encodeURIComponent(matter.id)}`}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
        >
          <FileSearch className="h-3.5 w-3.5" />
          <span>Revisar escrito con IA</span>
        </Link>
      </div>

      {/* Bloque superior: Memoria del expediente (izq) + Escritos desde plantilla (der) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Memoria del expediente */}
        <form
          onSubmit={handleSaveMemory}
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 text-[var(--dd-primary)]" />
              <div>
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Memoria del expediente para la IA
                </h2>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Lexor y el redactor de borradores leen automáticamente estos
                  bloques siempre que trabajas con {matter.reference_number}.
                </p>
              </div>
            </div>
          </div>

          {memoryError && (
            <p
              role="alert"
              className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
            >
              {memoryError}
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="mem-facts"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Hechos relevantes
            </label>
            <textarea
              id="mem-facts"
              rows={4}
              value={aiFacts}
              onChange={(e) => {
                setAiFacts(e.target.value);
                setMemorySaved(false);
              }}
              placeholder="Cronología clave, contratos, fechas probadas, cantidades y documentos esenciales..."
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mem-strategy"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Estrategia procesal
            </label>
            <textarea
              id="mem-strategy"
              rows={3}
              value={aiStrategy}
              onChange={(e) => {
                setAiStrategy(e.target.value);
                setMemorySaved(false);
              }}
              placeholder="Línea de defensa, pretensiones subsidiarias, posibles acuerdos y puntos fuertes..."
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="mem-instructions"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Instrucciones para la IA en este asunto
            </label>
            <textarea
              id="mem-instructions"
              rows={3}
              value={aiInstructions}
              onChange={(e) => {
                setAiInstructions(e.target.value);
                setMemorySaved(false);
              }}
              placeholder="Ej.: tono técnico pero directo, citar siempre el contrato de 2023, evitar tecnicismos al escribir al cliente..."
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {memorySaved ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-success)]">
                <Check className="h-3.5 w-3.5" />
                <span>Memoria guardada</span>
              </span>
            ) : (
              <span className="text-[11px] text-[var(--dd-text-muted)]">
                Solo visible para el despacho y tu asistente IA.
              </span>
            )}
            <button
              type="submit"
              disabled={savingMemory}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              {savingMemory ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Guardar memoria</span>
            </button>
          </div>
        </form>

        {/* Tarjeta derecha: Escritos desde plantilla */}
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
              <div>
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Escritos desde plantilla
                </h2>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Rellena el escrito con los datos de {matter.reference_number}{" "}
                  {client ? `(${client.full_name})` : ""} y guárdalo en Word
                  como «Interno».
                </p>
              </div>
            </div>
            <Link
              href="/app/plantillas"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
            >
              <span>Plantillas</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>

          {tplError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{tplError}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="matter-tpl-select"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Plantilla
            </label>
            <select
              id="matter-tpl-select"
              value={selectedTemplateId}
              onChange={(e) => {
                setSelectedTemplateId(e.target.value);
                setPreviewData(null);
                setGeneratedDoc(null);
                setTplError(null);
              }}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {firmOptions.length > 0 && (
                <optgroup label="De tu despacho">
                  {firmOptions.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.originLabel})
                    </option>
                  ))}
                </optgroup>
              )}
              {commonOptions.length > 0 && (
                <optgroup label="Comunes de Lexora">
                  {commonOptions.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} · {TEMPLATE_TYPE_LABELS[tpl.template_type]}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {selectedTemplate?.description && (
              <p className="text-[11px] text-[var(--dd-text-muted)]">
                {selectedTemplate.description}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="matter-tpl-extra"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Texto específico{" "}
              <span className="font-normal text-[var(--dd-text-muted)]">
                (opcional · va en {"{{extra}}"} o antes del SUPLICO)
              </span>
            </label>
            <textarea
              id="matter-tpl-extra"
              rows={3}
              value={extraText}
              onChange={(e) => setExtraText(e.target.value)}
              placeholder="Ej.: relación de documentos aportados, hechos concretos o lista de testigos..."
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={previewLoading || !selectedTemplateId}
              onClick={handlePreviewTemplate}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              {previewLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
              )}
              <span>Ver cómo queda</span>
            </button>

            <button
              type="button"
              disabled={generating || !selectedTemplateId}
              onClick={handleGenerateDraft}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <span>Generar borrador</span>
            </button>
          </div>

          {generatedDoc && (
            <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-[var(--dd-success)]">
                <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">
                    Borrador guardado en Documentos como «Interno»
                  </p>
                  <p className="mt-0.5 text-[var(--dd-text-secondary)]">
                    {generatedDoc.document.name} · Anotado en la bitácora. El
                    cliente no lo ve salvo que decidas compartirlo.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {onOpenDocument && (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(generatedDoc.document)}
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Abrir</span>
                  </button>
                )}
                <Link
                  href={`/app/revisor?documentId=${encodeURIComponent(
                    generatedDoc.document.id
                  )}&matterId=${encodeURIComponent(matter.id)}`}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90"
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  <span>Revisar escrito con IA</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    void handleDownloadWord(
                      generatedDoc.document.id,
                      generatedDoc.document.name
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar Word</span>
                </button>
                {generatedDoc.sourceKind !== "docx" && (
                  <button
                    type="button"
                    onClick={() =>
                      handleExportLetterheadPdf(
                        generatedDoc.document,
                        generatedDoc.renderedText
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    <Printer className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>PDF con membrete</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {previewData && (
            <HighlightedDraftPreview
              text={previewData.renderedText}
              missingCount={previewData.missingCount}
              maxHeightClass="max-h-[300px]"
            />
          )}
        </div>
      </div>

      {/* Bloque inferior: Redactor IA con escudo PII (lee también la memoria guardada) */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
          Redacción asistida con IA (usa la memoria y partes del expediente)
        </p>
        <MatterAiDraftTab
          matterId={matter.id}
          matterRef={matter.reference_number}
        />
      </div>
    </div>
  );
}
