"use client";

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  Check,
  Copy,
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

export interface LexorExplanationExchange {
  question: string;
  answer: string;
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong
          key={key++}
          className="font-semibold text-[var(--dd-text-primary)]"
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-[var(--dd-surface-hover)] px-1 py-0.5 font-mono text-[11px] text-[var(--dd-text-primary)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  }

  return parts;
}

export function FormattedAiText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Encabezados markdown (#, ##, ###)
    const headingMatch = /^#{1,4}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push(
        <p
          key={blockKey++}
          className="pt-1 text-xs font-semibold text-[var(--dd-text-primary)]"
        >
          {renderInlineMarkdown(headingMatch[1])}
        </p>
      );
      i++;
      continue;
    }

    // Lista no ordenada (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul
          key={blockKey++}
          className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[var(--dd-text-secondary)]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Lista numerada (1. o 1))
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={blockKey++}
          className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--dd-text-secondary)]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Párrafo normal (agrupa líneas contiguas que no sean listas ni encabezados)
    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p
        key={blockKey++}
        className="text-xs leading-relaxed text-[var(--dd-text-secondary)]"
      >
        {paragraphLines.map((line, idx) => (
          <Fragment key={idx}>
            {idx > 0 && <br />}
            {renderInlineMarkdown(line)}
          </Fragment>
        ))}
      </p>
    );
  }

  return <div className="space-y-2">{blocks}</div>;
}

interface DocumentReviewLexorDrawerProps {
  open: boolean;
  reviewId: string;
  documentName: string;
  focusedIssue: DocumentReviewIssue | null;
  initialExchange?: LexorExplanationExchange | null;
  onClearFocus?: () => void;
  onClose: () => void;
}

export function DocumentReviewLexorDrawer({
  open,
  reviewId,
  documentName,
  focusedIssue,
  initialExchange = null,
  onClearFocus,
  onClose,
}: DocumentReviewLexorDrawerProps) {
  const contextKey = focusedIssue?.id ?? "__global__";
  const [turnsByContext, setTurnsByContext] = useState<
    Record<string, ChatTurn[]>
  >({});
  const [input, setInput] = useState("");
  const [saveToHistory, setSaveToHistory] = useState(false);
  const [busyContextKey, setBusyContextKey] = useState<string | null>(null);
  const [errorByContext, setErrorByContext] = useState<
    Record<string, string | null>
  >({});
  const [copiedTurnIdx, setCopiedTurnIdx] = useState<number | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const turns = useMemo<ChatTurn[]>(() => {
    const existing = turnsByContext[contextKey];
    if (existing) return existing;
    if (focusedIssue && initialExchange) {
      return [
        { role: "user", content: initialExchange.question },
        { role: "assistant", content: initialExchange.answer },
      ];
    }
    return [];
  }, [turnsByContext, contextKey, focusedIssue, initialExchange]);

  const busy = busyContextKey === contextKey;
  const error = errorByContext[contextKey] ?? null;

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, contextKey]);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, turns.length, busy, contextKey]);

  if (!open) return null;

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

  const followUpPrompts = focusedIssue
    ? [
        "Propón dos alternativas de redacción para este fragmento.",
        "¿Qué documentos fuente del expediente respaldan esto?",
      ]
    : [];

  async function askLexor(questionText: string) {
    const clean = questionText.trim();
    if (!clean || busyContextKey) return;

    const targetKey = contextKey;
    const targetIssueId = focusedIssue?.id ?? null;
    const baseTurns = turns;

    setBusyContextKey(targetKey);
    setErrorByContext((prev) => ({ ...prev, [targetKey]: null }));
    setTurnsByContext((prev) => ({
      ...prev,
      [targetKey]: [...baseTurns, { role: "user", content: clean }],
    }));
    setInput("");

    try {
      const res = await fetch(
        `/api/reviews/${encodeURIComponent(reviewId)}/ask`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: clean,
            issueId: targetIssueId,
            history: baseTurns.slice(-6),
            saveToLexorHistory: saveToHistory,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.answer) {
        setErrorByContext((prev) => ({
          ...prev,
          [targetKey]: data.error ?? "No se pudo consultar a Lexor IA.",
        }));
        return;
      }
      setTurnsByContext((prev) => ({
        ...prev,
        [targetKey]: [
          ...(prev[targetKey] ?? baseTurns),
          { role: "assistant", content: data.answer! },
        ],
      }));
    } catch {
      setErrorByContext((prev) => ({
        ...prev,
        [targetKey]: "Error de conexión al consultar con Lexor IA.",
      }));
    } finally {
      setBusyContextKey(null);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void askLexor(input);
  }

  async function handleCopyAnswer(idx: number, content: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTurnIdx(idx);
      window.setTimeout(() => {
        setCopiedTurnIdx((cur) => (cur === idx ? null : cur));
      }, 1800);
    } catch {
      // Silencioso si el navegador bloquea el portapapeles
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lexor-review-drawer-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 flex h-full w-full max-w-[520px] flex-col overflow-hidden border-l border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <LexorAvatar size="xs" />
            <div className="min-w-0">
              <h2
                id="lexor-review-drawer-title"
                className="truncate text-sm font-semibold text-[var(--dd-text-primary)]"
              >
                Lexor IA · Consulta de revisión
              </h2>
              <p className="truncate text-[11px] text-[var(--dd-text-muted)]">
                {documentName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de Lexor IA"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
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
                className="shrink-0 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-1 text-[11px] font-medium text-[var(--dd-text-secondary)] transition-colors hover:text-[var(--dd-text-primary)]"
              >
                Ver revisión global
              </button>
            )}
          </div>
        )}

        {/* Conversación */}
        <div
          className="flex-1 space-y-3 overflow-y-auto p-4"
          aria-live="polite"
        >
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
                    disabled={Boolean(busyContextKey)}
                    onClick={() => void askLexor(prompt)}
                    className="flex w-full items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2.5 text-left text-xs text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-50"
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
                    : "mr-2 border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)]"
                }`}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                    {turn.role === "user" ? "Tú" : "Lexor IA"}
                  </p>
                  {turn.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => void handleCopyAnswer(idx, turn.content)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dd-text-muted)] transition-colors hover:text-[var(--dd-primary)]"
                    >
                      {copiedTurnIdx === idx ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--dd-success)]" />
                          <span>Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          <span>Copiar</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                {turn.role === "assistant" ? (
                  <FormattedAiText text={turn.content} />
                ) : (
                  <div className="whitespace-pre-wrap">{turn.content}</div>
                )}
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

          <div ref={bottomRef} />
        </div>

        {/* Sugerencias rápidas de seguimiento cuando ya hay una explicación inicial */}
        {turns.length > 0 &&
          turns.length <= 2 &&
          followUpPrompts.length > 0 &&
          !busy && (
            <div className="flex flex-wrap gap-1.5 border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] px-3 py-2">
              {followUpPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={Boolean(busyContextKey)}
                  onClick={() => void askLexor(prompt)}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-[11px] font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-text-primary)] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3 shrink-0 text-[var(--dd-primary)]" />
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
          )}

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
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                focusedIssue
                  ? "Pregunta algo más sobre esta incidencia…"
                  : "Ej.: ¿Por qué has marcado como incorrecta esta cantidad?"
              }
              disabled={Boolean(busyContextKey)}
              className="flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
            />
            <button
              type="submit"
              disabled={Boolean(busyContextKey) || !input.trim()}
              aria-label="Enviar pregunta a Lexor IA"
              className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
