"use client";

import { useRef, useState, type ChangeEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  FileSearch,
  Loader2,
  Upload,
} from "lucide-react";
import type {
  DocumentAiAnalysis,
  FirmHoliday,
  Jurisdiction,
} from "@/types/database";
import {
  calculateProceduralDeadline,
  formatSpanishLongDate,
  type DeadlineUnit,
} from "@/lib/legal/deadlines";
import { createDeadlineAction } from "@/app/actions/deadlines";
import { addMatterActivityAction } from "@/app/actions/matters";

interface MatterLexnetNotificationCardProps {
  matterId: string;
  clientId: string;
  jurisdiction: Jurisdiction;
  autonomousCommunity?: string;
  firmHolidays?: FirmHoliday[];
  onUpdated: () => void;
}

interface ExtractedSuggestion {
  key: string;
  title: string;
  dueDate: string;
  graceDate: string;
  basis: string;
  notes: string;
  saved: boolean;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function MatterLexnetNotificationCard({
  matterId,
  clientId,
  jurisdiction,
  autonomousCommunity = "",
  firmHolidays = [],
  onUpdated,
}: MatterLexnetNotificationCardProps) {
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [notificationDate, setNotificationDate] = useState(todayIso);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [docName, setDocName] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<ExtractedSuggestion[]>([]);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  async function processFile(file: File) {
    setError(null);
    setSummary(null);
    setDocName(file.name);
    setSuggestions([]);
    setBusyStep("Subiendo notificación al expediente...");

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", file.name);
      formData.append("category", "notificacion_lexnet");
      formData.append("folder", "Resoluciones y notificaciones");
      formData.append("matterId", matterId);
      formData.append("clientId", clientId);
      formData.append("sharedWithClient", "false");

      const uploadRes = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const uploadJson = (await uploadRes.json()) as {
        ok?: boolean;
        error?: string;
        document?: { id: string; name: string };
      };

      if (!uploadRes.ok || !uploadJson.ok || !uploadJson.document?.id) {
        setError(
          uploadJson.error ?? "No se pudo subir la notificación al expediente."
        );
        return;
      }

      setBusyStep("Leyendo resolución con IA y calculando plazos...");
      const analyzeRes = await fetch("/api/ai/analyze-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: uploadJson.document.id,
          anonymize: true,
        }),
      });
      const analyzeJson = (await analyzeRes.json()) as {
        ok?: boolean;
        error?: string;
        analysis?: DocumentAiAnalysis;
      };

      if (!analyzeRes.ok || !analyzeJson.ok || !analyzeJson.analysis) {
        setError(
          analyzeJson.error ??
            "El archivo se archivó, pero no se pudo analizar automáticamente con IA."
        );
        onUpdated();
        return;
      }

      const analysis = analyzeJson.analysis;
      setSummary(analysis.summary);

      // Anotar la actuación automáticamente en la bitácora del expediente
      setBusyStep("Anotando actuación en la bitácora...");
      await addMatterActivityAction({
        matterId,
        activityType: "notificacion",
        title: `Notificación LexNET: ${analysis.document_type || file.name}`,
        body: analysis.summary,
        occurredAt: new Date(`${notificationDate}T09:00:00Z`).toISOString(),
        visibleToClient: false,
      });

      // Calcular cada plazo detectado con el motor determinista del despacho
      const computed: ExtractedSuggestion[] = [];
      for (let i = 0; i < (analysis.suggested_deadlines ?? []).length; i++) {
        const s = analysis.suggested_deadlines![i];
        let dueDate = s.due_date && /^\d{4}-\d{2}-\d{2}$/.test(s.due_date)
          ? s.due_date
          : "";
        let graceDate = "";
        let basis = s.notes ?? "";

        if (typeof s.days === "number" && s.days >= 1) {
          const unit: DeadlineUnit =
            s.unit === "naturales" || s.unit === "meses" ? s.unit : "habiles";
          try {
            const calc = calculateProceduralDeadline({
              notificationDate,
              amount: Math.floor(s.days),
              unit,
              jurisdiction,
              autonomousCommunity,
              firmHolidays,
            });
            dueDate = calc.dueDate;
            graceDate = calc.graceDate ?? "";
            basis = calc.explanation;
          } catch {
            // conservar dueDate si existía
          }
        }

        if (dueDate) {
          computed.push({
            key: `sug-${i}-${dueDate}`,
            title: s.title,
            dueDate,
            graceDate,
            basis,
            notes: s.notes ?? `Extraído de notificación LexNET (${file.name}).`,
            saved: false,
          });
        }
      }

      setSuggestions(computed);
      onUpdated();
    } catch {
      setError("Error de conexión al procesar la notificación.");
    } finally {
      setBusyStep(null);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void processFile(file);
    }
  }

  async function handleSaveSuggestion(item: ExtractedSuggestion) {
    setSavingKey(item.key);
    setError(null);
    try {
      const res = await createDeadlineAction({
        matterId,
        title: item.title,
        itemType: "plazo",
        dueDate: item.dueDate,
        graceDate: item.graceDate,
        jurisdiction,
        calculationBasis: item.basis,
        priority: "alta",
        notes: item.notes,
        visibleToClient: false,
      });

      if (!res.ok) {
        setError(res.error ?? "No se pudo guardar el plazo.");
        return;
      }

      setSuggestions((prev) =>
        prev.map((s) => (s.key === item.key ? { ...s, saved: true } : s))
      );
      onUpdated();
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <section className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-2.5 border-b border-[var(--dd-border-subtle)] pb-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
          <FileSearch className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Notificación de LexNET
          </h3>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Sube el PDF o hazle una foto: la IA lo lee, anota la actuación y calcula cada plazo que fija la resolución.
          </p>
        </div>
      </div>

      <div className="space-y-1">
        <label
          htmlFor="matter-lexnet-date"
          className="block text-xs font-medium text-[var(--dd-text-secondary)]"
        >
          Fecha de notificación
        </label>
        <input
          id="matter-lexnet-date"
          type="date"
          value={notificationDate}
          onChange={(e) => setNotificationDate(e.target.value)}
          disabled={Boolean(busyStep)}
          className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <input
          ref={pdfInputRef}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={Boolean(busyStep)}
          onClick={() => pdfInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors min-h-[40px]"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Subir PDF</span>
        </button>

        <button
          type="button"
          disabled={Boolean(busyStep)}
          onClick={() => photoInputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] transition-colors min-h-[40px]"
        >
          <Camera className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
          <span>Hacer foto</span>
        </button>
      </div>

      {busyStep && (
        <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2.5 text-xs text-[var(--dd-text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--dd-primary)] shrink-0" />
          <span>{busyStep}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2.5 text-xs text-[var(--dd-danger)]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {summary && (
        <div className="space-y-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 text-xs">
          <div className="space-y-1">
            <p className="font-semibold text-[var(--dd-text-primary)]">
              Actuación anotada ({docName})
            </p>
            <p className="text-[var(--dd-text-secondary)] leading-relaxed">
              {summary}
            </p>
          </div>

          {suggestions.length === 0 ? (
            <p className="text-[11px] text-[var(--dd-text-muted)]">
              La IA no detectó un plazo concreto en esta resolución. Si existe un plazo, calcúlalo debajo.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-start gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-2.5 py-2 text-[11px] text-[var(--dd-warning)]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Revisa cada vencimiento extraído por la IA uno a uno antes de guardarlo.
                </span>
              </div>

              {suggestions.map((sug) => (
                <div
                  key={sug.key}
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-2.5 space-y-1.5"
                >
                  <p className="font-semibold text-[var(--dd-text-primary)]">
                    {sug.title}
                  </p>
                  <p className="text-[11px] text-[var(--dd-text-secondary)] capitalize tabular-nums">
                    Vence: {formatSpanishLongDate(sug.dueDate)}
                    {sug.graceDate ? ` · Gracia 15:00: ${sug.graceDate}` : ""}
                  </p>
                  {sug.basis && (
                    <p className="text-[11px] text-[var(--dd-text-muted)] leading-relaxed">
                      {sug.basis}
                    </p>
                  )}
                  <div className="pt-1">
                    {sug.saved ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--dd-success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Guardado en el expediente
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={savingKey === sug.key}
                        onClick={() => handleSaveSuggestion(sug)}
                        className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] bg-[var(--dd-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                      >
                        {savingKey === sug.key ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <BookmarkPlus className="h-3 w-3" />
                        )}
                        <span>Guardar plazo</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
