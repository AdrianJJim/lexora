"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  FileEdit,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { addMatterActivityAction } from "@/app/actions/matters";

type DraftType =
  | "correo_cliente"
  | "escrito_tramite"
  | "requerimiento"
  | "resumen_llamada";

const DRAFT_OPTIONS: Array<{
  id: DraftType;
  label: string;
  description: string;
}> = [
  {
    id: "correo_cliente",
    label: "Correo al cliente",
    description: "Actualización clara del estado del asunto y próximo paso.",
  },
  {
    id: "escrito_tramite",
    label: "Escrito de trámite",
    description: "Borrador formal para el juzgado con autos, partes y suplico.",
  },
  {
    id: "requerimiento",
    label: "Requerimiento / Burofax",
    description: "Reclamación extrajudicial previa a la parte contraria.",
  },
  {
    id: "resumen_llamada",
    label: "Guion de llamada",
    description: "Resumen ejecutivo en 30 segundos para devolver una llamada.",
  },
];

interface MatterAiDraftTabProps {
  matterId: string;
  matterRef: string;
}

export function MatterAiDraftTab({
  matterId,
  matterRef,
}: MatterAiDraftTabProps) {
  const router = useRouter();
  const [draftType, setDraftType] = useState<DraftType>("correo_cliente");
  const [instructions, setInstructions] = useState("");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftText, setDraftText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [anonymizePii, setAnonymizePii] = useState(true);
  const [privacySummary, setPrivacySummary] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savingToLog, setSavingToLog] = useState(false);
  const [savedToLog, setSavedToLog] = useState(false);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSavedToLog(false);
    setPrivacySummary(null);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matterId,
          draftType,
          instructions,
          anonymize: anonymizePii,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        title?: string;
        draft?: string;
        privacyReport?: { summary?: string };
        error?: string;
      };

      if (!res.ok || !data.ok || !data.draft) {
        setError(data.error ?? "No se pudo generar el borrador.");
        return;
      }

      setDraftTitle(data.title ?? `Borrador (${matterRef})`);
      setDraftText(data.draft);
      if (data.privacyReport?.summary) {
        setPrivacySummary(data.privacyReport.summary);
      }
    } catch {
      setError("Error de conexión con el servicio de IA.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCopy() {
    if (!draftText) return;
    await navigator.clipboard.writeText(draftText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handleDownloadTxt() {
    if (!draftText) return;
    const blob = new Blob([draftText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${matterRef.replace("/", "-")}-${draftType}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSaveToBitacora() {
    if (!draftText.trim()) return;
    setSavingToLog(true);
    setError(null);
    try {
      const res = await addMatterActivityAction({
        matterId,
        activityType: draftType === "correo_cliente" ? "nota" : "escrito",
        title: draftTitle || `Borrador generado (${matterRef})`,
        body: draftText.slice(0, 3900),
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo guardar en la bitácora.");
        return;
      }
      setSavedToLog(true);
      router.refresh();
    } finally {
      setSavingToLog(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Configuración del borrador */}
      <form
        onSubmit={handleGenerate}
        className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-5 space-y-4 h-fit"
      >
        <div className="flex items-center gap-2">
          <FileEdit className="h-4 w-4 text-[var(--dd-primary)]" />
          <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Redactar desde este expediente
          </h2>
        </div>

        <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
          La IA usa automáticamente los datos reales del cliente, juzgado, autos,
          actuaciones y plazos de <strong>{matterRef}</strong>.
        </p>

        <div className="space-y-2">
          {DRAFT_OPTIONS.map((opt) => {
            const selected = draftType === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDraftType(opt.id)}
                className={`w-full rounded-[var(--dd-radius-md)] border p-3 text-left transition-colors ${
                  selected
                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] hover:border-[var(--dd-border-strong)]"
                }`}
              >
                <p
                  className={`text-sm font-semibold ${
                    selected
                      ? "text-[var(--dd-primary-text-on-soft)]"
                      : "text-[var(--dd-text-primary)]"
                  }`}
                >
                  {opt.label}
                </p>
                <p className="mt-0.5 text-xs text-[var(--dd-text-secondary)]">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="draft-instructions"
            className="block text-xs font-medium text-[var(--dd-text-secondary)]"
          >
            Indicaciones adicionales{" "}
            <span className="text-[var(--dd-text-muted)]">(opcional)</span>
          </label>
          <textarea
            id="draft-instructions"
            rows={3}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Ej.: tono formal, solicita suspensión por 15 días o pide que confirme la asistencia de testigos..."
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <label
          htmlFor="draft-anonymize"
          className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-2.5 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none"
        >
          <input
            id="draft-anonymize"
            type="checkbox"
            checked={anonymizePii}
            onChange={(e) => setAnonymizePii(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
          />
          <span>
            <strong className="font-semibold text-[var(--dd-text-primary)]">
              Escudo de secreto profesional (PII)
            </strong>{" "}
            — pseudonimiza nombres, NIF, correos y teléfonos antes de enviar a Gemini
            y los restaura después.
          </span>
        </label>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2.5 text-xs text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Redactando borrador...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Generar borrador con IA</span>
            </>
          )}
        </button>
      </form>

      {/* Editor de resultado */}
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-7 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
          <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
            {draftTitle || "Borrador editable"}
          </h3>

          {draftText && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-[var(--dd-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? "Copiado" : "Copiar"}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadTxt}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>.txt</span>
              </button>

              <button
                type="button"
                disabled={savingToLog || savedToLog}
                onClick={handleSaveToBitacora}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
              >
                {savingToLog ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <BookmarkCheck className="h-3.5 w-3.5" />
                )}
                <span>
                  {savedToLog ? "Guardado en bitácora" : "Guardar en bitácora"}
                </span>
              </button>
            </div>
          )}
        </div>

        {privacySummary && (
          <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs text-[var(--dd-success)]">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{privacySummary}</span>
          </div>
        )}

        {draftText ? (
          <textarea
            rows={16}
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              setSavedToLog(false);
            }}
            aria-label="Texto del borrador generado"
            className="w-full flex-1 resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 text-sm leading-relaxed text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        ) : (
          <div className="flex flex-1 min-h-[300px] flex-col items-center justify-center rounded-[var(--dd-radius-md)] border border-dashed border-[var(--dd-border)] bg-[var(--dd-bg)] p-6 text-center space-y-2">
            <Sparkles className="h-6 w-6 text-[var(--dd-primary)]" />
            <p className="text-sm font-medium text-[var(--dd-text-primary)]">
              Elige un tipo de documento y pulsa «Generar borrador con IA»
            </p>
            <p className="max-w-sm text-xs text-[var(--dd-text-muted)]">
              Podrás editar el texto directamente, copiarlo, descargarlo o dejarlo
              registrado en la bitácora del expediente.
            </p>
          </div>
        )}

        <p className="text-[11px] text-[var(--dd-text-muted)]">
          Borrador orientativo generado por IA: revisa siempre hechos, plazos y
          datos marcados como [COMPLETAR] antes de enviarlo o presentarlo.
        </p>
      </div>
    </div>
  );
}
