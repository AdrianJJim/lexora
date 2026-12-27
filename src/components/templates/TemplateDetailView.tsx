"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  CopyPlus,
  Download,
  Eye,
  FileCheck2,
  FileText,
  FileUp,
  FlaskConical,
  Loader2,
  Printer,
  RotateCcw,
  Save,
} from "lucide-react";
import type {
  DocumentRecord,
  DocumentTemplate,
  Jurisdiction,
  Profile,
  TemplateType,
} from "@/types/database";
import type { CommonTemplateDefinition } from "@/lib/templates/common-templates";
import {
  extractTemplateVariables,
  findUnknownTemplateVariables,
  type TemplateVariableDef,
} from "@/lib/templates/variables";
import {
  formatBytes,
  formatShortDate,
  JURISDICTION_LABELS,
  normalizeSearchText,
  TEMPLATE_TYPE_LABELS,
  TEMPLATE_TYPES,
} from "@/lib/crm/constants";
import {
  archiveTemplateAction,
  duplicateCommonTemplateAction,
  restoreTemplateAction,
  updateTemplateAction,
} from "@/app/actions/templates";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import { printHtmlDocument } from "@/lib/templates/print-html";
import { downloadDocumentById } from "@/lib/documents/download";
import { VariablesSidebar } from "@/components/templates/VariablesSidebar";
import { HighlightedDraftPreview } from "@/components/templates/HighlightedDraftPreview";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { Badge } from "@/components/ui/StatusBadge";

export interface SimpleMatterOption {
  id: string;
  reference_number: string;
  title: string;
  client_name: string;
}

interface TemplateDetailViewProps {
  mode: "common" | "firm";
  commonTemplate?: CommonTemplateDefinition;
  firmTemplate?: DocumentTemplate;
  matters: SimpleMatterOption[];
  availableVariables: TemplateVariableDef[];
  firmProfile: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
}

export function TemplateDetailView({
  mode,
  commonTemplate,
  firmTemplate,
  matters,
  availableVariables,
  firmProfile,
}: TemplateDetailViewProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const isCommon = mode === "common";
  const isDocx = !isCommon && firmTemplate?.source_kind === "docx";
  const isArchived = !isCommon && Boolean(firmTemplate?.archived_at);
  const templateId = isCommon ? commonTemplate!.id : firmTemplate!.id;

  // Estado editable (solo cuando es propia)
  const [name, setName] = useState(
    isCommon ? commonTemplate!.name : firmTemplate!.name
  );
  const [templateType, setTemplateType] = useState<TemplateType>(
    isCommon ? commonTemplate!.template_type : firmTemplate!.template_type
  );
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction | "">(
    isCommon ? commonTemplate!.jurisdiction : firmTemplate!.jurisdiction
  );
  const [description, setDescription] = useState(
    isCommon ? commonTemplate!.description : firmTemplate!.description
  );
  const [content, setContent] = useState(
    isCommon ? commonTemplate!.content : firmTemplate!.content
  );

  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [replacingWord, setReplacingWord] = useState(false);
  const [showVarsPanel, setShowVarsPanel] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);

  // Tarjeta derecha: Probar con un expediente
  const [matterSearch, setMatterSearch] = useState("");
  const [selectedMatterId, setSelectedMatterId] = useState(
    matters[0]?.id ?? ""
  );
  const [extraText, setExtraText] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewResult, setPreviewResult] = useState<{
    renderedText: string;
    missingCount: number;
    matterId: string;
  } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [generating, setGenerating] = useState(false);
  const [generatedDoc, setGeneratedDoc] = useState<{
    document: DocumentRecord;
    renderedText: string;
    missingCount: number;
    matterId: string;
  } | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);

  const detectedVariables = useMemo(
    () => extractTemplateVariables(content),
    [content]
  );

  const unknownVariables = useMemo(
    () => findUnknownTemplateVariables(content, availableVariables),
    [content, availableVariables]
  );

  const filteredMatters = useMemo(() => {
    const q = normalizeSearchText(matterSearch);
    if (!q) return matters;
    return matters.filter((m) =>
      normalizeSearchText(
        `${m.reference_number} ${m.title} ${m.client_name}`
      ).includes(q)
    );
  }, [matters, matterSearch]);

  function handleInsertVariable(token: string) {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${token}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const next = content.slice(0, start) + token + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + token.length;
      el.setSelectionRange(pos, pos);
    });
  }

  async function handleSaveChanges(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isCommon || !firmTemplate) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await updateTemplateAction(firmTemplate.id, {
        name,
        templateType,
        jurisdiction,
        description,
        content: isDocx ? undefined : content,
      });
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudieron guardar los cambios.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: res.message ?? "Cambios guardados.",
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateCommon() {
    if (!commonTemplate) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = await duplicateCommonTemplateAction(commonTemplate.id);
      if (!res.ok || !res.id) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo duplicar la plantilla.",
        });
        return;
      }
      router.push(`/app/plantillas/${res.id}`);
      router.refresh();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleToggleArchive() {
    if (isCommon || !firmTemplate) return;
    setActionBusy(true);
    setFeedback(null);
    try {
      const res = isArchived
        ? await restoreTemplateAction(firmTemplate.id)
        : await archiveTemplateAction(firmTemplate.id);
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo actualizar el estado.",
        });
        return;
      }
      setFeedback({ tone: "success", text: res.message ?? "Actualizado." });
      router.refresh();
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReplaceWordFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !firmTemplate) return;

    setReplacingWord(true);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("templateId", firmTemplate.id);
      const res = await fetch("/api/templates/upload-docx", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        template?: DocumentTemplate;
        unknownVariables?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.template) {
        setFeedback({
          tone: "error",
          text: data.error ?? "No se pudo sustituir el archivo Word.",
        });
        return;
      }
      setContent(data.template.content);
      setPreviewResult(null);
      setFeedback({
        tone: "success",
        text:
          data.unknownVariables && data.unknownVariables.length > 0
            ? `Word sustituido correctamente. Aviso: variables no reconocidas (${data.unknownVariables
                .map((v) => `{{${v}}}`)
                .join(", ")}). Los escritos ya generados no cambian.`
            : "Word sustituido correctamente. Los escritos ya generados no cambian.",
      });
      router.refresh();
    } catch {
      setFeedback({
        tone: "error",
        text: "Error de conexión al sustituir el archivo Word.",
      });
    } finally {
      setReplacingWord(false);
    }
  }

  async function handlePreviewMatter() {
    if (!selectedMatterId) {
      setPreviewError("Elige un expediente para probar la plantilla.");
      return;
    }
    setPreviewLoading(true);
    setPreviewError(null);
    setGeneratedDoc(null);
    try {
      const res = await fetch("/api/templates/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "preview",
          templateId,
          matterId: selectedMatterId,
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
        setPreviewError(data.error ?? "No se pudo probar la plantilla.");
        return;
      }
      setPreviewResult({
        renderedText: data.renderedText,
        missingCount: data.missingCount ?? 0,
        matterId: selectedMatterId,
      });
    } catch {
      setPreviewError("Error de conexión al probar la plantilla.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleGenerateInMatter() {
    if (!selectedMatterId) {
      setPreviewError("Elige un expediente para generar el escrito.");
      return;
    }
    setGenerating(true);
    setPreviewError(null);
    try {
      const res = await fetch("/api/templates/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          templateId,
          matterId: selectedMatterId,
          extraText,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        document?: DocumentRecord;
        renderedText?: string;
        missingCount?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.document) {
        setPreviewError(data.error ?? "No se pudo generar el escrito.");
        return;
      }
      setGeneratedDoc({
        document: data.document,
        renderedText: data.renderedText ?? "",
        missingCount: data.missingCount ?? 0,
        matterId: selectedMatterId,
      });
      router.refresh();
    } catch {
      setPreviewError("Error de conexión al generar el escrito.");
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownloadGeneratedDoc(docId: string, docName?: string) {
    const result = await downloadDocumentById(docId, docName);
    if (!result.ok && result.error) {
      setPreviewError(result.error);
    }
  }

  async function handleOpenLetterheadPdf(doc: DocumentRecord, text: string) {
    const html = buildLetterheadPrintHtml({
      title: doc.name,
      bodyText: text,
      dateLabel: formatShortDate(doc.created_at),
      firmProfile,
    });
    const result = await printHtmlDocument(html, { documentTitle: doc.name });
    if (!result.ok && result.error) {
      setPreviewError(result.error);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-2 min-w-0">
          <Link
            href="/app/plantillas"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Volver a Plantillas de escritos</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              {name}
            </h1>
            {isCommon ? (
              <Badge tone="neutral">Común de Lexora</Badge>
            ) : isDocx ? (
              <Badge tone="primary">Word del despacho</Badge>
            ) : (
              <Badge tone="info">Propia del despacho</Badge>
            )}
            {isArchived && <Badge tone="warning">Archivada</Badge>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
          {isCommon ? (
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleDuplicateCommon}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
            >
              {actionBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CopyPlus className="h-3.5 w-3.5" />
              )}
              <span>Duplicar como propia</span>
            </button>
          ) : (
            <>
              {isDocx && firmTemplate && (
                <>
                  <a
                    href={`/api/templates/${firmTemplate.id}/download`}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Descargar Word</span>
                  </a>
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleReplaceWordFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={replacingWord}
                    onClick={() => replaceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[40px]"
                  >
                    {replacingWord ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileUp className="h-3.5 w-3.5" />
                    )}
                    <span>Sustituir el Word</span>
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleToggleArchive}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
              >
                {actionBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isArchived ? (
                  <RotateCcw className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                <span>{isArchived ? "Recuperar" : "Archivar"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`flex items-start gap-2 rounded-[var(--dd-radius-md)] border px-4 py-3 text-sm ${
            feedback.tone === "error"
              ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
              : "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
          }`}
        >
          {feedback.tone === "error" ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Grid principal: Ficha / Editor (izq) + Probar con un expediente (der) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna izquierda */}
        <div className="space-y-5 lg:col-span-7">
          {isCommon ? (
            <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--dd-text-secondary)]">
                <Badge tone="neutral">
                  {TEMPLATE_TYPE_LABELS[templateType]}
                </Badge>
                {jurisdiction && (
                  <Badge tone="neutral">
                    {JURISDICTION_LABELS[jurisdiction]}
                  </Badge>
                )}
                <span>· Las plantillas comunes no se pueden modificar.</span>
              </div>

              {description && (
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  {description}
                </p>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Variables que utiliza ({detectedVariables.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {detectedVariables.map((v) => (
                    <code
                      key={v}
                      className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--dd-primary)]"
                    >
                      {`{{${v}}}`}
                    </code>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Texto del modelo
                </p>
                <pre className="max-h-[540px] overflow-y-auto whitespace-pre-wrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 font-mono text-xs leading-relaxed text-[var(--dd-text-primary)]">
                  {content}
                </pre>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSaveChanges}
              className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label
                    htmlFor="edit-tpl-name"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Nombre de la plantilla *
                  </label>
                  <input
                    id="edit-tpl-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-tpl-type"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Tipo de escrito
                  </label>
                  <select
                    id="edit-tpl-type"
                    value={templateType}
                    onChange={(e) =>
                      setTemplateType(e.target.value as TemplateType)
                    }
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    {TEMPLATE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {TEMPLATE_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-tpl-jurisdiction"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Jurisdicción
                  </label>
                  <select
                    id="edit-tpl-jurisdiction"
                    value={jurisdiction}
                    onChange={(e) =>
                      setJurisdiction(e.target.value as Jurisdiction | "")
                    }
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    <option value="">Cualquier jurisdicción</option>
                    {Object.entries(JURISDICTION_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label
                    htmlFor="edit-tpl-desc"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Para qué sirve
                  </label>
                  <input
                    id="edit-tpl-desc"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Cuándo usar esta plantilla"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {unknownVariables.length > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-warning)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      Variables no reconocidas en esta plantilla
                    </p>
                    <p className="mt-0.5">
                      {unknownVariables.map((v) => `{{${v}}}`).join(", ")} no
                      existen en el catálogo ni en tus campos personalizados.
                    </p>
                  </div>
                </div>
              )}

              {isDocx && firmTemplate ? (
                <div className="space-y-3">
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 text-xs text-[var(--dd-text-secondary)] space-y-1">
                    <p className="font-semibold text-[var(--dd-text-primary)]">
                      Archivo Word: {firmTemplate.original_filename || "modelo.docx"}{" "}
                      ({formatBytes(firmTemplate.size_bytes)})
                    </p>
                    <p>
                      Una plantilla subida en Word conserva su propio diseño,
                      membrete, estilos y tablas (no usa el membrete de Ajustes).
                      Para modificar el texto, edita el Word en tu equipo y usa{" "}
                      <strong>«Sustituir el Word»</strong>.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                      Variables detectadas en el Word ({detectedVariables.length})
                    </p>
                    {detectedVariables.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {detectedVariables.map((v) => (
                          <code
                            key={v}
                            className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--dd-primary)]"
                          >
                            {`{{${v}}}`}
                          </code>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--dd-text-muted)]">
                        No se han detectado variables entre llaves dobles en este
                        Word.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                      Texto extraído del Word (solo lectura)
                    </p>
                    <pre className="max-h-[340px] overflow-y-auto whitespace-pre-wrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-bg)] p-3.5 font-mono text-xs leading-relaxed text-[var(--dd-text-secondary)]">
                      {content || "Sin texto extraído."}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="edit-tpl-content"
                      className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                    >
                      Texto de la plantilla *
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowVarsPanel((p) => !p)}
                      className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                    >
                      {showVarsPanel
                        ? "Ocultar buscador de variables"
                        : "Insertar variables automáticas"}
                    </button>
                  </div>

                  {showVarsPanel && (
                    <VariablesSidebar
                      variables={availableVariables}
                      unknownVariables={unknownVariables}
                      mode="insert"
                      onInsertVariable={handleInsertVariable}
                    />
                  )}

                  <textarea
                    ref={textareaRef}
                    id="edit-tpl-content"
                    rows={16}
                    required
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 font-mono text-xs leading-relaxed text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 border-t border-[var(--dd-border-subtle)] pt-3">
                <p className="text-[11px] text-[var(--dd-text-muted)]">
                  Los cambios no alteran los escritos ya generados.
                </p>
                <button
                  type="submit"
                  disabled={saving || !name.trim() || (!isDocx && !content.trim())}
                  aria-busy={saving}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Guardar cambios</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Columna derecha: Probar con un expediente */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <FlaskConical
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Probar con un expediente
                </h2>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Rellena las variables con los datos reales de un asunto sin
                  guardar nada. Si te convence, genera el escrito en Word en 1
                  clic.
                </p>
              </div>
            </div>

            {matters.length === 0 ? (
              <p className="rounded-[var(--dd-radius-md)] border border-dashed border-[var(--dd-border)] p-4 text-xs text-[var(--dd-text-muted)]">
                Abre primero un expediente en el despacho para poder probar esta
                plantilla con datos reales.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <label
                    htmlFor="test-matter-search"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Expediente
                  </label>
                  {matters.length > 8 && (
                    <input
                      id="test-matter-search"
                      type="text"
                      value={matterSearch}
                      onChange={(e) => setMatterSearch(e.target.value)}
                      placeholder="Filtrar expediente por referencia o cliente..."
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  )}
                  <select
                    aria-label="Seleccionar expediente para probar"
                    value={selectedMatterId}
                    onChange={(e) => {
                      setSelectedMatterId(e.target.value);
                      setPreviewResult(null);
                      setGeneratedDoc(null);
                    }}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    {filteredMatters.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.reference_number} · {m.title} ({m.client_name})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="test-extra-text"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Texto específico{" "}
                    <span className="font-normal text-[var(--dd-text-muted)]">
                      (opcional · va en {"{{extra}}"} o antes del SUPLICO)
                    </span>
                  </label>
                  <textarea
                    id="test-extra-text"
                    rows={3}
                    value={extraText}
                    onChange={(e) => setExtraText(e.target.value)}
                    placeholder="Ej.: relación de documentos, testigos o hechos propios de este escrito..."
                    className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                {previewError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{previewError}</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={previewLoading || !selectedMatterId}
                    onClick={handlePreviewMatter}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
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
                    disabled={generating || !selectedMatterId}
                    onClick={handleGenerateInMatter}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
                  >
                    {generating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    <span>Generar el escrito en este expediente</span>
                  </button>
                </div>

                {generatedDoc && (
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-3.5 space-y-2.5">
                    <div className="flex items-start gap-2 text-xs text-[var(--dd-success)]">
                      <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="font-semibold">
                          Escrito guardado en Documentos como «Interno»
                        </p>
                        <p className="mt-0.5 text-[var(--dd-text-secondary)]">
                          {generatedDoc.document.name} · Anotado en la bitácora
                          del expediente.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(generatedDoc.document)}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Abrir</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleDownloadGeneratedDoc(
                            generatedDoc.document.id,
                            generatedDoc.document.name
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Descargar Word</span>
                      </button>
                      {!isDocx && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenLetterheadPdf(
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
                      <Link
                        href={`/app/expedientes/${generatedDoc.matterId}?tab=documentos`}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
                      >
                        <span>Ir al expediente</span>
                      </Link>
                    </div>
                  </div>
                )}

                {previewResult && (
                  <HighlightedDraftPreview
                    text={previewResult.renderedText}
                    missingCount={previewResult.missingCount}
                  />
                )}
              </>
            )}
          </section>

          {!isCommon && isDocx && (
            <VariablesSidebar variables={availableVariables} mode="copy" />
          )}
        </div>
      </div>

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        firmProfile={firmProfile}
      />
    </div>
  );
}
