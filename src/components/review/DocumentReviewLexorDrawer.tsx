"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Loader2,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import type { DocumentReviewIssue } from "@/types/database";
import { LexorAvatar } from "@/components/ai/LexorAvatar";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

interface DocumentReviewLexorDrawerProps {
  reviewId: string;
  documentName: string;
  focusedIssue: DocumentReviewIssue | null;
  onClearFocus?: () => void;
  onClose?: () => void;
}

export function DocumentReviewLexorDrawer({
  reviewId,
  documentName,
  focusedIssue,
  onClearFocus,
  onClose,
}: DocumentReviewLexorDrawerProps) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [saveToHistory, setSaveToHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const quickPrompts = focusedIssue
    ? [
        `¿Por qué has señalado esta incidencia («${focusedIssue.title}»)?`,
        "Propón dos alternativas de redacción claras y formales para este fragmento.",
        "¿Qué documentos fuente del expediente respaldan esta comprobación?",
      ]
    : [
        "Resume los problemas más importantes antes de presentar el escrito.",
        "¿Qué anexos o documentos citados requieren comprobación prioritaria?",
        "¿Hay discrepancias en cantidades, fechas o identificación de partes?",
      ];

  async function askLexor(questionText: string) {
    const clean = questionText.trim();
    if (!clean || busy) return;

    setBusy(true);
    setError(null);
    const nextHistory: ChatTurn[] = [
      ...turns,
      { role: "user", content: clean },
    ];
    setTurns(nextHistory);
    setInput("");

    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: clean,
          issueId: focusedIssue?.id ?? null,
          history: turns.slice(-6),
          saveToLexorHistory: saveToHistory,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.answer) {
        setError(data.error ?? "No se pudo consultar a Lexor IA.");
        return;
      }
      setTurns((prev) => [
        ...prev,
        { role: "assistant", content: data.answer! },
      ]);
    } catch {
      setError("Error de conexión al consultar con Lexor IA.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void askLexor(input);
  }

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <LexorAvatar size="xs" />
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
              Lexor IA · Consulta de revisión
            </h3>
            <p className="truncate text-[11px] text-[var(--dd-text-muted)]">
              {documentName}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de Lexor IA"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Incidencia enfocada */}
      {focusedIssue && (
        <div className="flex items-start justify-between gap-2 border-b border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 px-4 py-2.5 text-xs">
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-[var(--dd-primary-text-on-soft)]">
              Consultando sobre incidencia (Pág. {focusedIssue.page}):
            </p>
            <p className="truncate text-[var(--dd-text-primary)]">
              {focusedIssue.title}
            </p>
          </div>
          {onClearFocus && (
            <button
              type="button"
              onClick={onClearFocus}
              className="shrink-0 text-[11px] font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            >
              Ver revisión global
            </button>
          )}
        </div>
      )}

      {/* Conversación */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {turns.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-[var(--dd-text-secondary)]">
              Pregunta a Lexor IA sobre cualquier discrepancia detectada,
              solicita la justificación con sus fuentes del expediente o pide
              alternativas de redacción.
            </p>
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Preguntas sugeridas
              </p>
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => void askLexor(prompt)}
                  className="flex w-full items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-left text-xs text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-surface-hover)]"
                >
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((turn, idx) => (
            <div
              key={idx}
              className={`rounded-[var(--dd-radius-md)] px-3.5 py-2.5 text-xs leading-relaxed ${
                turn.role === "user"
                  ? "ml-6 border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-text-primary)]"
                  : "mr-4 border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] whitespace-pre-wrap"
              }`}
            >
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                {turn.role === "user" ? "Tú" : "Lexor IA"}
              </p>
              <div>{turn.content}</div>
            </div>
          ))
        )}

        {busy && (
          <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-xs text-[var(--dd-text-secondary)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
            <span>Consultando fuentes autorizadas y preparando explicación…</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Formulario */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3 space-y-2"
      >
        <label className="inline-flex items-center gap-2 text-[11px] text-[var(--dd-text-muted)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={saveToHistory}
            onChange={(e) => setSaveToHistory(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--dd-primary)]"
          />
          <span>Guardar esta consulta también en el historial de Lexor</span>
        </label>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ej.: ¿Por qué has marcado como incorrecta esta cantidad?"
            disabled={busy}
            className="flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[38px]"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            aria-label="Enviar pregunta a Lexor IA"
            className="inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
