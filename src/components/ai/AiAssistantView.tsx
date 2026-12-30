"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  History,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
  Wrench,
  XCircle,
} from "lucide-react";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import { SimpleMarkdown } from "@/components/ui/SimpleMarkdown";
import { useLocale } from "@/components/i18n/LocaleProvider";
import type {
  AssistantNavigationTarget,
  ToolTraceItem,
} from "@/lib/ai/tools";
import { formatShortDate } from "@/lib/crm/constants";

export interface AiConversationSummary {
  id: string;
  title: string;
  matter_id: string | null;
  updated_at: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTrace?: ToolTraceItem[];
  navigateTo?: AssistantNavigationTarget | null;
}

interface AiAssistantViewProps {
  initialConversations: AiConversationSummary[];
  aiConfigured: boolean;
}

const STARTER_PROMPTS_ES = [
  "¿Qué expedientes están en rojo o requieren atención prioritaria?",
  "¿Qué plazos tengo vencidos o que venzan en los próximos 7 días?",
  "Calcula un plazo de 20 días hábiles desde hoy con día de gracia (LEC).",
  "¿Qué clientes tienen el RGPD pendiente de firmar?",
];

const STARTER_PROMPTS_EN = [
  "Which matters are in red or require priority attention?",
  "Which deadlines are overdue or due within the next 7 days?",
  "Calculate a 20 working-day deadline from today with grace day (LEC).",
  "Which clients still have GDPR consent pending?",
];

export function AiAssistantView({
  initialConversations,
  aiConfigured,
}: AiAssistantViewProps) {
  const router = useRouter();
  const { locale, isEn } = useLocale();
  const starterPrompts = isEn ? STARTER_PROMPTS_EN : STARTER_PROMPTS_ES;
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [conversations, setConversations] = useState(initialConversations);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function loadConversation(convId: string) {
    setActiveConvId(convId);
    setError(null);
    setLoadingHistory(true);
    try {
      const res = await fetch(
        `/api/ai/chat?conversationId=${encodeURIComponent(convId)}`
      );
      const data = (await res.json()) as {
        ok?: boolean;
        messages?: Array<{
          id: string;
          role: "user" | "assistant";
          content: string;
          tool_calls?: ToolTraceItem[] | null;
        }>;
      };
      if (data.ok && data.messages) {
        setMessages(
          data.messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            toolTrace: Array.isArray(m.tool_calls) ? m.tool_calls : undefined,
          }))
        );
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  async function refreshConversations() {
    const res = await fetch("/api/ai/chat");
    const data = (await res.json()) as {
      ok?: boolean;
      conversations?: AiConversationSummary[];
    };
    if (data.ok && data.conversations) {
      setConversations(data.conversations);
    }
  }

  async function handleDeleteConversation(convId: string) {
    await fetch(`/api/ai/chat?conversationId=${encodeURIComponent(convId)}`, {
      method: "DELETE",
    });
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    setInput("");
    const tempUserId = `u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: trimmed },
    ]);
    setLoading(true);

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          conversationId: activeConvId,
          pathname: "/app/asistente",
          locale,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        conversationId?: string | null;
        reply?: string;
        toolTrace?: ToolTraceItem[];
        mutatedData?: boolean;
        navigateTo?: AssistantNavigationTarget | null;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setError(
          res.status === 504
            ? "El servidor tardó demasiado en responder. Inténtalo de nuevo con una consulta más breve."
            : "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo."
        );
        return;
      }

      if (!res.ok || !data.ok || !data.reply) {
        setError(data.error ?? "No se pudo obtener respuesta del asistente.");
        return;
      }

      if (data.conversationId && data.conversationId !== activeConvId) {
        setActiveConvId(data.conversationId);
        void refreshConversations();
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.reply ?? "",
          toolTrace: data.toolTrace,
          navigateTo: data.navigateTo ?? null,
        },
      ]);

      if (data.mutatedData) {
        router.refresh();
      }
      if (data.navigateTo?.href) {
        router.push(data.navigateTo.href);
      }
    } catch {
      setError("Error de conexión con Lexor.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <LexorAvatar size="md" />
          <div className="min-w-0 space-y-0.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Lexor
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Tu asistente IA conectado a tu despacho
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={() => setShowHistoryMobile((v) => !v)}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px] lg:hidden"
          >
            <History className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
            <span>Historial ({conversations.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveConvId(null);
              setMessages([]);
              setError(null);
              setShowHistoryMobile(false);
            }}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Nueva consulta</span>
          </button>
        </div>
      </div>

      {!aiConfigured && (
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-sm text-[var(--dd-warning)]"
        >
          Falta configurar <code className="font-mono text-xs">GEMINI_API_KEY</code>{" "}
          como variable privada en el servidor para activar Lexor.
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12 min-h-[65dvh]">
        {/* Historial lateral */}
        <aside
          className={`rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-3 lg:col-span-3 flex-col max-h-[300px] lg:max-h-[68dvh] ${
            showHistoryMobile ? "flex" : "hidden lg:flex"
          }`}
        >
          <p className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Conversaciones recientes
          </p>

          {conversations.length === 0 ? (
            <p className="px-2 py-6 text-xs text-[var(--dd-text-muted)]">
              Tus consultas aparecerán guardadas aquí.
            </p>
          ) : (
            <ul className="flex-1 overflow-y-auto space-y-1 mt-1">
              {conversations.map((conv) => {
                const active = conv.id === activeConvId;
                return (
                  <li
                    key={conv.id}
                    className={`group flex items-center justify-between gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-2 transition-colors ${
                      active
                        ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                        : "border-transparent hover:bg-[var(--dd-surface-hover)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowHistoryMobile(false);
                        void loadConversation(conv.id);
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate text-xs font-semibold text-[var(--dd-text-primary)]">
                        {conv.title}
                      </p>
                      <p className="text-[10px] text-[var(--dd-text-muted)] tabular-nums">
                        {formatShortDate(conv.updated_at)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(conv.id)}
                      aria-label="Eliminar conversación"
                      className="opacity-70 hover:opacity-100 rounded p-1 text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Área de conversación */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-9 flex flex-col h-[68dvh] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {loadingHistory ? (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-[var(--dd-text-secondary)]">
                <Loader2 className="h-5 w-5 animate-spin text-[var(--dd-primary)]" />
                <span>Cargando conversación...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center max-w-[600px] mx-auto space-y-6">
                <div className="space-y-2.5">
                  <div className="mx-auto flex justify-center">
                    <LexorAvatar size="lg" className="shadow-[var(--dd-shadow-popover)]" />
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--dd-text-primary)]">
                    {isEn
                      ? "Hello, I'm Lexor. How can I help you today?"
                      : "Hola, soy Lexor. ¿En qué te ayudo hoy?"}
                  </h2>
                  <p className="text-sm text-[var(--dd-text-secondary)]">
                    {isEn
                      ? "I can search and open your clients, matters, documents and deadlines, calculate statutory dates or create validated records for your practice."
                      : "Puedo consultar y abrir tus clientes, expedientes, documentos y plazos, calcular vencimientos LEC o dar de alta registros con las mismas validaciones del despacho."}
                  </p>
                </div>

                <div className="grid w-full gap-2.5 sm:grid-cols-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void sendMessage(prompt)}
                      className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3 text-left text-xs text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-text-primary)]"
                    >
                      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-1.5 ${
                      msg.role === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    {msg.toolTrace && msg.toolTrace.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 max-w-[85%]">
                        {msg.toolTrace.map((t, idx) => (
                          <span
                            key={`${t.name}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-0.5 text-[11px] text-[var(--dd-text-secondary)]"
                          >
                            {t.ok ? (
                              <CheckCircle2 className="h-3 w-3 text-[var(--dd-success)]" />
                            ) : (
                              <XCircle className="h-3 w-3 text-[var(--dd-danger)]" />
                            )}
                            <span className="font-medium text-[var(--dd-text-primary)]">
                              {t.label}:
                            </span>
                            <span>{t.summary}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      className={`flex items-start gap-2.5 max-w-[88%] ${
                        msg.role === "user" ? "flex-row-reverse" : ""
                      }`}
                    >
                      {msg.role === "assistant" && (
                        <LexorAvatar size="sm" className="mt-0.5" />
                      )}
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div
                          className={`rounded-[var(--dd-radius-lg)] px-4 py-3 text-sm leading-relaxed break-words ${
                            msg.role === "user"
                              ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] font-medium whitespace-pre-wrap"
                              : "border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)]"
                          }`}
                        >
                          {msg.role === "user" ? (
                            msg.content
                          ) : (
                            <SimpleMarkdown content={msg.content} />
                          )}
                        </div>

                        {msg.navigateTo && (
                          <Link
                            href={msg.navigateTo.href}
                            className="inline-flex w-fit items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors"
                          >
                            <span>Abrir {msg.navigateTo.label}</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex items-center gap-2.5">
                    <LexorAvatar size="sm" />
                    <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-xs text-[var(--dd-text-secondary)] w-fit">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                      <Wrench className="h-3.5 w-3.5 text-[var(--dd-text-muted)]" />
                      <span>Lexor está consultando tu despacho...</span>
                    </div>
                  </div>
                )}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-4 mb-2 flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Campo de entrada */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--dd-border)] bg-[var(--dd-surface)] p-3.5 space-y-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Escribe a Lexor (ej. «Ábreme el 2026/0014» o «Da de alta un cliente nuevo»)..."
                aria-label="Mensaje para Lexor"
                className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-busy={loading}
                aria-label="Enviar consulta"
                className="inline-flex h-[44px] items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </div>
            <p className="text-[11px] text-[var(--dd-text-muted)]">
              La IA puede equivocarse: revisa siempre plazos y datos antes de
              actuar. Pulsa Intro para enviar, Mayús+Intro para salto de línea.
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
