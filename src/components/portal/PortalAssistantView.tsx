"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  History,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  PORTAL_ASSISTANT_DISCLAIMER,
  PORTAL_ASSISTANT_STARTERS,
} from "@/lib/portal/portal-tools";
import { formatDateTime } from "@/lib/crm/constants";

interface PortalConvSummary {
  id: string;
  title: string;
  updated_at: string;
}

interface PortalToolTrace {
  name: string;
  label: string;
  summary: string;
  ok: boolean;
}

interface PortalChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  tool_calls?: PortalToolTrace[] | null;
  created_at?: string;
}

interface PortalAssistantViewProps {
  clientName: string;
  firmName: string;
  lawyerName: string;
}

export function PortalAssistantView({
  clientName,
  firmName,
  lawyerName,
}: PortalAssistantViewProps) {
  const [conversations, setConversations] = useState<PortalConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<PortalChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [showHistoryMobile, setShowHistoryMobile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  async function fetchConversations() {
    try {
      const res = await fetch("/api/portal/assistant");
      const data = (await res.json()) as {
        ok?: boolean;
        conversations?: PortalConvSummary[];
      };
      if (data.ok && Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // silencioso
    }
  }

  useEffect(() => {
    void fetchConversations();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function openConversation(convId: string) {
    setLoadingHistory(true);
    setError(null);
    setActiveConvId(convId);
    setShowHistoryMobile(false);
    try {
      const res = await fetch(
        `/api/portal/assistant?conversationId=${encodeURIComponent(convId)}`
      );
      const data = (await res.json()) as {
        ok?: boolean;
        messages?: PortalChatMessage[];
      };
      if (data.ok && Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  async function deleteConversation(convId: string) {
    await fetch(
      `/api/portal/assistant?conversationId=${encodeURIComponent(convId)}`,
      { method: "DELETE" }
    );
    setConversations((prev) => prev.filter((c) => c.id !== convId));
    if (activeConvId === convId) {
      setActiveConvId(null);
      setMessages([]);
    }
  }

  function startNewChat() {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
    setShowHistoryMobile(false);
  }

  async function sendMessage(text: string) {
    const clean = text.trim();
    if (!clean || busy) return;

    setError(null);
    setInput("");
    const tempUserId = `u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: "user", content: clean },
    ]);
    setBusy(true);

    try {
      const res = await fetch("/api/portal/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: clean,
          conversationId: activeConvId,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        conversationId?: string | null;
        reply?: string;
        toolTrace?: PortalToolTrace[];
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "No se pudo obtener respuesta del asistente.");
        return;
      }

      if (data.conversationId && !activeConvId) {
        setActiveConvId(data.conversationId);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.reply ?? "",
          tool_calls: data.toolTrace ?? null,
        },
      ]);
      void fetchConversations();
    } catch {
      setError("Error de conexión con el asistente.");
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void sendMessage(input);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
            {firmName} · Asistente del cliente
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Asistente IA
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Pregunta por tus asuntos, citas, documentos o facturas a cualquier
            hora, o pídele que deje un mensaje a {lawyerName}. Solo accede a lo
            que tú puedes ver en tu portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          <button
            type="button"
            onClick={() => setShowHistoryMobile((v) => !v)}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px] lg:hidden"
          >
            <History className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Historial ({conversations.length})</span>
          </button>
          <button
            type="button"
            onClick={startNewChat}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[38px]"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
            <span>Nueva consulta</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Historial */}
        <aside
          className={`lg:col-span-4 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden ${
            showHistoryMobile ? "block" : "hidden lg:block"
          }`}
        >
          <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] px-4 py-3.5">
            <History className="h-4 w-4 text-[var(--dd-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Historial
            </h2>
          </div>

          {conversations.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[var(--dd-text-muted)]">
              Tus conversaciones anteriores aparecerán aquí.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)] max-h-[520px] overflow-y-auto">
              {conversations.map((conv) => (
                <li
                  key={conv.id}
                  className={`flex items-center justify-between gap-2 px-3.5 py-3 text-xs transition-colors ${
                    activeConvId === conv.id
                      ? "bg-[var(--dd-primary-soft)]"
                      : "hover:bg-[var(--dd-surface-hover)]/50"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void openConversation(conv.id)}
                    className="min-w-0 flex-1 text-left space-y-0.5"
                  >
                    <p className="truncate font-semibold text-[var(--dd-text-primary)]">
                      {conv.title}
                    </p>
                    <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                      {formatDateTime(conv.updated_at)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteConversation(conv.id)}
                    aria-label="Eliminar conversación"
                    className="shrink-0 rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Área de conversación (sin micrófono ni cámara) */}
        <section className="lg:col-span-8 flex flex-col rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden min-h-[540px]">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {loadingHistory ? (
              <div className="flex items-center justify-center py-12 text-xs text-[var(--dd-text-muted)] gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Cargando conversación...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto max-w-[560px] py-8 text-center space-y-5">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-[var(--dd-text-primary)]">
                    Hola, {clientName}
                  </h2>
                  <p className="text-sm text-[var(--dd-text-secondary)]">
                    Puedo consultar el estado de tus asuntos, próximas citas,
                    documentos compartidos y facturas, o dejarle un mensaje a{" "}
                    <strong>{lawyerName}</strong>.
                  </p>
                </div>

                {/* Las 4 preguntas preparadas exactas de Despachator */}
                <div className="grid gap-2.5 sm:grid-cols-2 text-left">
                  {PORTAL_ASSISTANT_STARTERS.map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      disabled={busy}
                      onClick={() => void sendMessage(starter)}
                      className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-3 text-xs font-medium text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-surface-hover)] text-left"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${
                        isUser ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-[var(--dd-radius-lg)] border px-4 py-3 text-sm leading-relaxed space-y-2 ${
                          isUser
                            ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-text-primary)]"
                            : "border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {!isUser &&
                          Array.isArray(msg.tool_calls) &&
                          msg.tool_calls.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pb-1">
                              {msg.tool_calls.map((t, i) => (
                                <span
                                  key={`${t.name}-${i}`}
                                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--dd-text-muted)]"
                                >
                                  <CheckCircle2 className="h-3 w-3 text-[var(--dd-success)]" />
                                  <span>
                                    {t.label}: {t.summary}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        <div className="whitespace-pre-wrap">{msg.content}</div>
                      </div>
                    </div>
                  );
                })}
                {busy && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-4 py-3 text-xs text-[var(--dd-text-muted)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                      <span>Consultando los datos visibles de tu portal...</span>
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {error && (
            <div className="mx-5 mb-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2 text-xs text-[var(--dd-danger)]">
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-4 space-y-2"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                placeholder="Escribe tu pregunta sobre tus asuntos, citas o facturas..."
                className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Enviar consulta"
                className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>Enviar</span>
              </button>
            </div>
            <p className="text-[11px] text-[var(--dd-text-muted)]">
              {PORTAL_ASSISTANT_DISCLAIMER}
            </p>
          </form>
        </section>
      </div>
    </div>
  );
}
