"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  FileText,
  FileUp,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import type { Jurisdiction, TemplateType } from "@/types/database";
import {
  formatBytes,
  JURISDICTION_LABELS,
  TEMPLATE_TYPE_LABELS,
  TEMPLATE_TYPES,
} from "@/lib/crm/constants";
import {
  findUnknownTemplateVariables,
  type TemplateVariableDef,
} from "@/lib/templates/variables";
import { createTextTemplateAction } from "@/app/actions/templates";
import { VariablesSidebar } from "@/components/templates/VariablesSidebar";

const MAX_DOCX_BYTES = Math.floor(3.5 * 1024 * 1024);

interface CreateTextTemplateModalProps {
  open: boolean;
  onClose: () => void;
  availableVariables: TemplateVariableDef[];
}

export function CreateTextTemplateModal({
  open,
  onClose,
  availableVariables,
}: CreateTextTemplateModalProps) {
  const router = useRouter();
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [name, setName] = useState("");
  const [templateType, setTemplateType] =
    useState<TemplateType>("escrito_tramite");
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction | "">("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState(
    `AL {{expediente.organo_judicial}}\n\nProcedimiento: {{expediente.tipo_procedimiento}}\nAutos n.º: {{expediente.numero_autos}}\nNIG: {{expediente.nig}}\n\nD./D.ª {{expediente.procurador}}, Procurador/a de los Tribunales, en nombre y representación de {{cliente.nombre_completo}} (NIF {{cliente.nif}}), bajo la dirección letrada de D./D.ª {{abogado.nombre}} (Col. {{abogado.numero_colegiado}} · {{abogado.colegio}}), ante el Juzgado comparezco y DIGO:\n\nPRIMERO.— \n\n{{extra}}\n\nPor lo expuesto,\nSUPLICO AL JUZGADO que tenga por presentado este escrito y acuerde conforme a lo solicitado.\n\nEn {{despacho.ciudad}}, a {{fecha.hoy_en_letra}}.`
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unknownVariables = useMemo(
    () => findUnknownTemplateVariables(content, availableVariables),
    [content, availableVariables]
  );

  if (!open) return null;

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

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await createTextTemplateAction({
        name,
        templateType,
        jurisdiction,
        description,
        content,
      });
      if (!res.ok || !res.id) {
        setError(res.error ?? "No se pudo crear la plantilla.");
        return;
      }
      onClose();
      router.push(`/app/plantillas/${res.id}`);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-tpl-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex max-h-[92dvh] w-full max-w-[1060px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border)] px-5 py-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" aria-hidden="true" />
            <div>
              <h2
                id="new-tpl-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Nueva plantilla propia
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Redacta tu modelo usando variables entre llaves dobles. Al
                generar el escrito se aplicará el membrete del despacho.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Editor izquierdo */}
            <div className="space-y-4 lg:col-span-8">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1 sm:col-span-2">
                  <label
                    htmlFor="tpl-name"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Nombre de la plantilla *
                  </label>
                  <input
                    id="tpl-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej.: Escrito de citación de testigos"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="tpl-type"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Tipo de escrito
                  </label>
                  <select
                    id="tpl-type"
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
                    htmlFor="tpl-jurisdiction"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Jurisdicción{" "}
                    <span className="font-normal text-[var(--dd-text-muted)]">
                      (opcional)
                    </span>
                  </label>
                  <select
                    id="tpl-jurisdiction"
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
                    htmlFor="tpl-desc"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Para qué sirve{" "}
                    <span className="font-normal text-[var(--dd-text-muted)]">
                      (opcional)
                    </span>
                  </label>
                  <input
                    id="tpl-desc"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Breve explicación de cuándo usar esta plantilla"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="tpl-content"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Texto de la plantilla *
                  </label>
                  <span className="text-[11px] text-[var(--dd-text-muted)]">
                    Usa <code className="text-[var(--dd-primary)]">{"{{extra}}"}</code> para
                    el hueco del texto propio de cada asunto
                  </span>
                </div>
                <textarea
                  ref={textareaRef}
                  id="tpl-content"
                  rows={14}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 font-mono text-xs leading-relaxed text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            </div>

            {/* Panel derecho de variables */}
            <div className="lg:col-span-4">
              <VariablesSidebar
                variables={availableVariables}
                unknownVariables={unknownVariables}
                mode="insert"
                onInsertVariable={handleInsertVariable}
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim() || !content.trim()}
              aria-busy={saving}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Creando plantilla...</span>
                </>
              ) : (
                <span>Crear plantilla</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface UploadDocxTemplateModalProps {
  open: boolean;
  onClose: () => void;
  availableVariables: TemplateVariableDef[];
}

export function UploadDocxTemplateModal({
  open,
  onClose,
  availableVariables,
}: UploadDocxTemplateModalProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [templateType, setTemplateType] =
    useState<TemplateType>("escrito_tramite");
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction | "">("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleFilePick(picked: File | null) {
    setError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const lower = picked.name.toLowerCase();
    if (lower.endsWith(".docm")) {
      setError(
        "No se admiten archivos Word con macros (.docm). Guárdalo como .docx sin macros."
      );
      return;
    }
    if (!lower.endsWith(".docx")) {
      setError(
        "Solo se admiten plantillas de Word en formato .docx (no Excel ni PowerPoint)."
      );
      return;
    }
    if (picked.size > MAX_DOCX_BYTES) {
      setError("El archivo supera el tamaño máximo permitido de 3,5 MB.");
      return;
    }
    setFile(picked);
    if (!name.trim()) {
      setName(picked.name.replace(/\.docx$/i, ""));
    }
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!file) {
      setError("Selecciona tu archivo Word (.docx).");
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.set("file", file);
      formData.set("name", name.trim() || file.name.replace(/\.docx$/i, ""));
      formData.set("templateType", templateType);
      formData.set("jurisdiction", jurisdiction);
      formData.set("description", description.trim());

      const res = await fetch("/api/templates/upload-docx", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        template?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.ok || !data.template) {
        setError(data.error ?? "No se pudo subir la plantilla Word.");
        return;
      }
      onClose();
      router.push(`/app/plantillas/${data.template.id}`);
      router.refresh();
    } catch {
      setError("Error de conexión al subir el archivo Word.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-docx-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex max-h-[92dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border)] px-5 py-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileUp className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" aria-hidden="true" />
            <div>
              <h2
                id="upload-docx-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Subir un Word (.docx) como plantilla
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Conserva intacto tu membrete, estilos y tablas. Hasta 3,5 MB y
                sin macros.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-sm text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[var(--dd-text-primary)]">
                  Archivo Word (.docx) *
                </span>
                <label
                  htmlFor="docx-file-input"
                  className="flex flex-col items-center justify-center gap-2 rounded-[var(--dd-radius-lg)] border-2 border-dashed border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-5 py-7 text-center transition-colors hover:border-[var(--dd-primary-border)] cursor-pointer"
                >
                  <Upload className="h-6 w-6 text-[var(--dd-primary)]" />
                  {file ? (
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                        {file.name}
                      </p>
                      <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        {formatBytes(file.size)} · Haz clic para cambiar de archivo
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                        Selecciona tu modelo en Word (.docx)
                      </p>
                      <p className="text-xs text-[var(--dd-text-muted)]">
                        Máximo 3,5 MB · Sin macros · Escribe las variables entre
                        llaves dobles dentro del Word
                      </p>
                    </div>
                  )}
                  <input
                    id="docx-file-input"
                    type="file"
                    required
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="docx-tpl-name"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Nombre de la plantilla *
                  </label>
                  <input
                    id="docx-tpl-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej.: Demanda monitorio con membrete propio"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="docx-tpl-type"
                      className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                    >
                      Tipo de escrito
                    </label>
                    <select
                      id="docx-tpl-type"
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
                      htmlFor="docx-tpl-jurisdiction"
                      className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                    >
                      Jurisdicción (opcional)
                    </label>
                    <select
                      id="docx-tpl-jurisdiction"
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
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="docx-tpl-desc"
                    className="block text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    Para qué sirve (opcional)
                  </label>
                  <input
                    id="docx-tpl-desc"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Cuándo conviene utilizar este modelo"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <VariablesSidebar
                variables={availableVariables}
                mode="copy"
              />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={uploading || !file || !name.trim()}
              aria-busy={uploading}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Subiendo Word...</span>
                </>
              ) : (
                <>
                  <FileUp className="h-4 w-4" />
                  <span>Subir plantilla Word</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
