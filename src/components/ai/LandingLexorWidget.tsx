"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, Loader2, Send, X } from "lucide-react";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import { useLocale } from "@/components/i18n/LocaleProvider";

interface PublicMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const PUBLIC_SUGGESTIONS_ES = [
  "¿Qué podré hacer en Lexora si me registro?",
  "¿Cómo funciona el cálculo de plazos LEC?",
  "¿Qué hace Lexor cuando inicio sesión?",
  "¿Cómo protege Lexora los datos del despacho?",
];

const PUBLIC_SUGGESTIONS_EN = [
  "What can I do in Lexora once I register?",
  "How does the statutory deadline calculator work?",
  "What can Lexor do after I sign in?",
  "How does Lexora protect my law firm's data?",
];

export function LandingLexorWidget() {
  const { locale, isEn } = useLocale();
  const publicSuggestions = isEn ? PUBLIC_SUGGESTIONS_EN : PUBLIC_SUGGESTIONS_ES;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<PublicMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, open]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    setInput("");
    const historySnapshot = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: trimmed },
    ]);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/public-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          history: historySnapshot,
          locale,
        }),
      });

      const rawText = await res.text();
      let data: { ok?: boolean; reply?: string; error?: string } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setError(
          res.status === 504
            ? "El servidor tardó demasiado en responder. Inténtalo de nuevo."
            : "No se pudo recibir respuesta de Lexor. Inténtalo de nuevo."
        );
        return;
      }

      if (!res.ok || !data.ok || !data.reply) {
        setError(data.error ?? "No se pudo consultar a Lexor en este momento.");
        return;
      }

      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", content: data.reply ?? "" },
      ]);
    } catch {
      setError("Error de conexión con Lexor.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void send(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-[var(--dd-z-dropdown)]">
      {open ? (
        <div
          role="dialog"
          aria-label="Lexor, asistente guía de Lexora"
          className="flex h-[540px] max-h-[82dvh] w-[390px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]"
        >
          {/* Cabecera */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <LexorAvatar size="md" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--dd-text-primary)] leading-none">
                  Lexor
                </p>
                <p className="mt-1 truncate text-[11px] text-[var(--dd-text-muted)]">
                  Tu asistente IA · Guía de Lexora
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar Lexor"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mensajes */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3 py-2">
                <div className="flex items-start gap-2.5">
                  <LexorAvatar size="sm" className="mt-0.5" />
                  <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
                    {isEn ? (
                      <>
                        Hello! I&apos;m <strong>Lexor</strong>. Ask me anything
                        about how Lexora works or what you can do in your
                        practice once you sign up:
                      </>
                    ) : (
                      <>
                        ¡Hola! Soy <strong>Lexor</strong>. Pregúntame cualquier
                        duda sobre cómo funciona Lexora o qué podrás hacer en tu
                        despacho cuando te registres:
                      </>
                    )}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {publicSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send(s)}
                      className="block w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-left text-xs text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)]"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex items-start gap-2 ${
                    m.role === "user" ? "flex-row-reverse" : ""
                  }`}
                >
                  {m.role === "assistant" && (
                    <LexorAvatar size="xs" className="mt-1" />
                  )}
                  <div
                    data-no-translate="true"
                    className={`max-w-[86%] rounded-[var(--dd-radius-lg)] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] font-medium"
                        : "border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)]"
                    }`}
                  >
                    {m.content}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2">
                <LexorAvatar size="xs" />
                <div className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                  <span>Lexor está escribiendo...</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div className="mx-3 mb-2 flex items-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--dd-danger)]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Barra rápida de registro/acceso */}
          <div className="flex items-center justify-between gap-2 border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-[11px]">
            <span className="text-[var(--dd-text-muted)]">
              ¿Quieres conectarlo a tu despacho?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/login"
                className="font-semibold text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              >
                Entrar
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] bg-[var(--dd-primary)] px-2 py-1 font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
              >
                <span>Registrarse</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </div>

          {/* Entrada */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--dd-border)] p-3"
          >
            <div className="flex items-end gap-1.5">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Pregúntale a Lexor sobre Lexora..."
                className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-busy={loading}
                aria-label="Enviar"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Hablar con Lexor"
          className="inline-flex h-12 w-12 items-center justify-center rounded-[var(--dd-radius-full)] bg-[var(--dd-primary)] p-0.5 text-sm font-semibold text-[var(--dd-text-on-primary)] shadow-[var(--dd-shadow-popover)] transition-transform hover:scale-[1.03] hover:bg-[var(--dd-primary-hover)] sm:h-auto sm:w-auto sm:gap-2.5 sm:py-2 sm:pl-2 sm:pr-4"
        >
          <LexorAvatar
            size="sm"
            className="h-11 w-11 border-white/30 sm:h-7 sm:w-7"
          />
          <span className="hidden sm:inline">Preguntar a Lexor</span>
        </button>
      )}
    </div>
  );
}
