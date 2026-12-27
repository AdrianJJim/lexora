"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, MessageSquare, Send } from "lucide-react";
import type { ClientMessage, Matter } from "@/types/database";
import { formatDateTime } from "@/lib/crm/constants";
import { sendPortalClientMessageAction } from "@/app/actions/messages";
import { notifyUnreadChatsUpdated } from "@/lib/messages/unread";

interface PortalMessagesViewProps {
  clientName: string;
  firmName: string;
  lawyerName: string;
  matters: Matter[];
  messages: ClientMessage[];
}

export function PortalMessagesView({
  clientName,
  firmName,
  lawyerName,
  matters,
  messages,
}: PortalMessagesViewProps) {
  const router = useRouter();
  const [matterId, setMatterId] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    notifyUnreadChatsUpdated();
  }, [messages.length]);

  const matterMap = new Map(
    matters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])
  );

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    setSentNotice(false);
    try {
      const res = await sendPortalClientMessageAction({
        body,
        matterId: matterId || null,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar el mensaje.");
        return;
      }
      setBody("");
      setSentNotice(true);
      notifyUnreadChatsUpdated();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-[820px]">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
          {firmName} · {lawyerName}
        </p>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Hablar con mi abogado
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Escribe directamente a tu despacho. Tus mensajes y sus respuestas
          quedan guardados en esta conversación privada.
        </p>
      </div>

      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
        <div className="border-b border-[var(--dd-border-subtle)] px-5 py-3.5 flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[var(--dd-primary)]" />
          <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
            Conversación con {firmName}
          </h2>
        </div>

        <div className="p-5 space-y-4">
          {messages.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--dd-text-muted)]">
              Todavía no hay mensajes en esta conversación. Escribe abajo tu
              primera consulta para {lawyerName}.
            </p>
          ) : (
            <ul className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {messages.map((msg) => {
                const isMine = msg.sender_role === "client";
                return (
                  <li
                    key={msg.id}
                    className={`rounded-[var(--dd-radius-md)] border p-3.5 space-y-1.5 ${
                      isMine
                        ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50"
                        : "border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--dd-text-primary)]">
                        {isMine ? clientName : `${lawyerName} (${firmName})`}
                      </span>
                      <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                        {formatDateTime(msg.created_at)}
                      </span>
                    </div>
                    {msg.matter_id && matterMap.has(msg.matter_id) && (
                      <p className="text-[11px] font-medium text-[var(--dd-primary)]">
                        Asunto: {matterMap.get(msg.matter_id)}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-primary)] leading-relaxed">
                      {msg.body}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          {sentNotice && (
            <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-success)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Mensaje enviado a tu abogado.</span>
            </div>
          )}

          {error && (
            <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]">
              {error}
            </p>
          )}

          <form
            onSubmit={handleSubmit}
            className="space-y-3 border-t border-[var(--dd-border-subtle)] pt-4"
          >
            {matters.length > 0 && (
              <div className="space-y-1">
                <label
                  htmlFor="portal-msg-matter"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Asunto relacionado (opcional)
                </label>
                <select
                  id="portal-msg-matter"
                  value={matterId}
                  onChange={(e) => setMatterId(e.target.value)}
                  className="w-full sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                >
                  <option value="">Consulta general</option>
                  {matters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.reference_number} · {m.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="portal-msg-body"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Tu mensaje *
              </label>
              <textarea
                id="portal-msg-body"
                rows={3}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Escribe tu mensaje o consulta para el despacho..."
                className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !body.trim()}
                aria-busy={busy}
                className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Enviar mensaje</span>
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
