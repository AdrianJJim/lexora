"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Maximize2,
  Send,
  X,
  XCircle,
} from "lucide-react";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import { SimpleMarkdown } from "@/components/ui/SimpleMarkdown";
import { useLocale } from "@/components/i18n/LocaleProvider";
import {
  PORTAL_ASSISTANT_DISCLAIMER,
  PORTAL_ASSISTANT_STARTERS,
} from "@/lib/portal/portal-tools";
import { notifyUnreadChatsUpdated } from "@/lib/messages/unread";

interface PortalToolTrace {
  name: string;
  label: string;
  summary: string;
  ok: boolean;
}

interface MiniMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTrace?: PortalToolTrace[];
}

interface FloatingPortalAssistantProps {
  firmName: string;
  lawyerName?: string;
}

function extractPortalMatterIdFromPath(pathname: string): string | null {
  const match = /^\/portal\/expedientes\/([0-9a-f-]{36})$/i.exec(pathname);
  return match ? match[1] : null;
}

export function FloatingPortalAssistant({
  firmName,
  lawyerName = "tu abogado",
}: FloatingPortalAssistantProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, isEn } = useLocale();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<MiniMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const currentMatterId = extractPortalMatterIdFromPath(pathname);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, open]);

  useEffect(() => {
    if (!open) return;
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [open]);

  // No mostrar el botón flotante en la propia pantalla completa de Lexor
  if (pathname.startsWith("/portal/asistente")) {
    return null;
  }

  const contextSuggestions: readonly string[] = currentMatterId
    ? isEn
      ? [
          "How is this matter progressing?",
          "Do I have any upcoming appointments on this matter?",
          "What documents are shared in this matter?",
          "I would like to leave a message for my solicitor about this matter",
        ]
      : [
          "¿Cómo va este asunto?",
          "¿Tengo alguna cita próxima en este asunto?",
          "¿Qué documentos hay compartidos en este asunto?",
          "Quiero dejarle un mensaje a mi abogado sobre este asunto",
        ]
    : isEn
    ? [
        "How are my matters progressing?",
        "Do I have any upcoming appointments or hearings?",
        "What documents are awaiting my signature?",
        "I would like to leave a message for my solicitor",
      ]
    : PORTAL_ASSISTANT_STARTERS;

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: trimmed },
    ]);
    setLoading(true);

    try {
      const res = await fetch("/api/portal/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          conversationId,
          currentMatterId,
          locale,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        conversationId?: string | null;
        reply?: string;
        toolTrace?: PortalToolTrace[];
        sentMessage?: boolean;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        setError(
          res.status === 504
            ? "El servidor tardó demasiado en responder. Inténtalo de nuevo."
            : "El servidor devolvió una respuesta inesperada. Inténtalo de nuevo."
        );
        return;
      }

      if (!res.ok || !data.ok || !data.reply) {
        setError(data.error ?? "No se pudo consultar a Lexor.");
        return;
      }

      if (data.conversationId) {
        setConversationId(data.conversationId);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.reply ?? "",
          toolTrace: data.toolTrace,
        },
      ]);

      if (data.sentMessage) {
        notifyUnreadChatsUpdated();
        router.refresh();
      }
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
    <div className="fixed bottom-4 right-4 z-[var(--dd-z-dropdown)] sm:bottom-5 sm:right-5">
      {open ? (
        <div
          role="dialog"
          aria-label="Lexor, tu asistente IA"
          className="flex h-[540px] max-h-[calc(100dvh-2rem)] sm:max-h-[82dvh] w-[calc(100vw-2rem)] sm:w-[390px] flex-col overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]"
        >
          {/* Cabecera */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <LexorAvatar size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)] leading-none">
                    Lexor
                  </p>
                  {currentMatterId && (
                    <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dd-primary-text-on-soft)] leading-none">
                      Asunto actual
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate text-[11px] text-[var(--dd-text-muted)]">
                  Tu asistente IA en {firmName}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <Link
                href="/portal/asistente"
                onClick={() => setOpen(false)}
                title="Abrir a pantalla completa"
                aria-label="Abrir Lexor a pantalla completa"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar Lexor"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mensajes */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3 py-3">
                <div className="flex items-start gap-2.5">
                  <LexorAvatar size="sm" className="mt-0.5" />
                  <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
                    {currentMatterId
                      ? isEn
                        ? `Hello, I'm Lexor and I'm viewing this matter with you. Ask me about its status, appointments or documents, or tell me to leave a message for ${lawyerName}:`
                        : `Hola, soy Lexor y estoy viendo este asunto contigo. Pregúntame por su estado, citas o documentos, o pídeme dejar un mensaje a ${lawyerName}:`
                      : isEn
                      ? `Hello, I'm Lexor. Ask me about your matters, appointments, documents or invoices, or tell me to leave a message for ${lawyerName}:`
                      : `Hola, soy Lexor. Pregúntame por tus asuntos, citas, documentos o facturas, o pídeme dejar un mensaje a ${lawyerName}:`}
                  </p>
                </div>
                <div className="space-y-1.5">
                  {contextSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send(s)}
                      className="block w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-left text-xs text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)]"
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
                  className={`flex flex-col gap-1 ${
                    m.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  {m.toolTrace && m.toolTrace.length > 0 && (
                    <div className="flex flex-wrap gap-1 max-w-[92%]">
                      {m.toolTrace.map((t, i) => (
                        <span
                          key={`${t.name}-${i}`}
                          className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[10px] text-[var(--dd-text-secondary)]"
                        >
                          {t.ok ? (
                            <CheckCircle2 className="h-2.5 w-2.5 text-[var(--dd-success)]" />
                          ) : (
                            <XCircle className="h-2.5 w-2.5 text-[var(--dd-danger)]" />
                          )}
                          <span>{t.summary}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div
                    className={`flex items-start gap-2 max-w-[94%] ${
                      m.role === "user" ? "flex-row-reverse" : ""
                    }`}
                  >
                    {m.role === "assistant" && (
                      <LexorAvatar size="xs" className="mt-1" />
                    )}
                    <div className="flex flex-col gap-1 min-w-0">
                      <div
                        className={`rounded-[var(--dd-radius-lg)] px-3 py-2 text-xs leading-relaxed break-words ${
                          m.role === "user"
                            ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] font-medium whitespace-pre-wrap"
                            : "border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {m.role === "user" ? (
                          m.content
                        ) : (
                          <SimpleMarkdown content={m.content} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2">
                <LexorAvatar size="xs" />
                <div className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                  <span>Lexor está consultando...</span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {error && (
            <div
              role="alert"
              className="mx-3 mb-2 flex items-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--dd-border)] p-3 space-y-1.5"
          >
            <div className="flex items-end gap-1.5">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Pregúntale a Lexor..."
                aria-label="Mensaje para Lexor"
                className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm sm:text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-busy={loading}
                aria-label="Enviar"
                className="flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
            <p className="text-[10px] text-[var(--dd-text-muted)]">
              {PORTAL_ASSISTANT_DISCLAIMER}
            </p>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Lexor"
          className="inline-flex h-12 w-12 items-center justify-center rounded-[var(--dd-radius-full)] bg-[var(--dd-primary)] p-0.5 text-sm font-semibold text-[var(--dd-text-on-primary)] shadow-[var(--dd-shadow-popover)] transition-transform hover:scale-[1.03] hover:bg-[var(--dd-primary-hover)] sm:h-auto sm:w-auto sm:gap-2.5 sm:py-2 sm:pl-2 sm:pr-4"
        >
          <LexorAvatar
            size="sm"
            className="h-11 w-11 border-white/30 sm:h-7 sm:w-7"
          />
          <span className="hidden sm:inline">Lexor</span>
        </button>
      )}
    </div>
  );
}
