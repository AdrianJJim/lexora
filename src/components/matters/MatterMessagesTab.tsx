"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare, Send } from "lucide-react";
import type {
  Client,
  ClientMessage,
  Matter,
  MessageChannel,
} from "@/types/database";
import { formatDateTime, MESSAGE_CHANNEL_LABELS } from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import { sendLawyerClientMessageAction } from "@/app/actions/messages";

interface MatterMessagesTabProps {
  matter: Matter;
  client: Client | null;
  messages: ClientMessage[];
  draftBody?: string | null;
  onDraftConsumed?: () => void;
}

export function MatterMessagesTab({
  matter,
  client,
  messages,
  draftBody,
  onDraftConsumed,
}: MatterMessagesTabProps) {
  const router = useRouter();
  const [channel, setChannel] = useState<MessageChannel>("portal");
  const [body, setBody] = useState(() => draftBody?.trim() ?? "");
  const [draftNotice, setDraftNotice] = useState(() =>
    Boolean(draftBody?.trim())
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (draftBody && draftBody.trim()) {
      setBody(draftBody.trim());
      setDraftNotice(true);
      onDraftConsumed?.();
    }
  }, [draftBody, onDraftConsumed]);

  if (!client) {
    return (
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-10 text-center text-sm text-[var(--dd-text-muted)]">
        Este expediente no tiene un cliente vinculado para mostrar mensajes.
      </div>
    );
  }

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!client || !body.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendLawyerClientMessageAction({
        clientId: client.id,
        matterId: matter.id,
        channel,
        body: body.trim(),
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar el mensaje.");
        return;
      }
      setBody("");
      setDraftNotice(false);
      router.refresh();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Conversación */}
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-7 overflow-hidden flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[var(--dd-primary)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Mensajes y avisos con {client.full_name}
            </h2>
          </div>
          <Link
            href={`/app/clientes/${client.id}`}
            className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
          >
            Abrir ficha del cliente
          </Link>
        </div>

        <div className="p-5 space-y-3 max-h-[460px] overflow-y-auto">
          {messages.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--dd-text-muted)]">
              Todavía no hay mensajes registrados con este cliente.
            </p>
          ) : (
            messages.map((msg) => {
              const isClient = msg.sender_role === "client";
              return (
                <div
                  key={msg.id}
                  className={`rounded-[var(--dd-radius-md)] border p-3.5 space-y-1.5 ${
                    isClient
                      ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 ml-0 mr-6"
                      : "border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] ml-6 mr-0"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-[var(--dd-text-primary)]">
                        {isClient ? client.full_name : "Despacho"}
                      </span>
                      <Badge
                        tone={msg.channel === "portal" ? "primary" : "neutral"}
                      >
                        {MESSAGE_CHANNEL_LABELS[msg.channel] ?? msg.channel}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                      {formatDateTime(msg.created_at)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)]">
                    {msg.body}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Formulario enviar mensaje / registrar aviso */}
      <form
        onSubmit={handleSend}
        className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-5 h-fit space-y-4"
      >
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Enviar aviso o mensaje al cliente
          </h3>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Los mensajes por «Portal del cliente» aparecen de inmediato en el
            portal de {client.full_name}. El resto quedan registrados en el
            historial de comunicaciones.
          </p>
        </div>

        {draftNotice && (
          <p
            role="status"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2 text-xs font-medium text-[var(--dd-primary-text-on-soft)]"
          >
            Borrador sugerido por Lexor IA cargado. Revísalo y edítalo si lo
            deseas antes de enviarlo.
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
          >
            {error}
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="matter-msg-channel"
            className="block text-xs font-medium text-[var(--dd-text-secondary)]"
          >
            Canal
          </label>
          <select
            id="matter-msg-channel"
            value={channel}
            onChange={(e) => setChannel(e.target.value as MessageChannel)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            {Object.entries(MESSAGE_CHANNEL_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="matter-msg-body"
            className="block text-xs font-medium text-[var(--dd-text-secondary)]"
          >
            Mensaje *
          </label>
          <textarea
            id="matter-msg-body"
            rows={5}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={`Escribe una actualización sobre el expediente ${matter.reference_number}...`}
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={sending || !body.trim()}
          aria-busy={sending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          <span>
            {channel === "portal"
              ? "Enviar al portal del cliente"
              : "Registrar comunicación"}
          </span>
        </button>
      </form>
    </div>
  );
}
