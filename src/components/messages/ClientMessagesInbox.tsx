"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ExternalLink,
  Loader2,
  MessageSquare,
  Search,
  Send,
} from "lucide-react";
import type {
  Client,
  ClientMessage,
  Matter,
  MessageChannel,
} from "@/types/database";
import {
  formatDateTime,
  MESSAGE_CHANNEL_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import {
  markLawyerMessagesReadAction,
  sendLawyerClientMessageAction,
} from "@/app/actions/messages";
import { notifyUnreadChatsUpdated } from "@/lib/messages/unread";

interface ClientMessagesInboxProps {
  clients: Pick<Client, "id" | "full_name" | "email" | "portal_enabled" | "portal_user_id">[];
  matters: Pick<Matter, "id" | "client_id" | "reference_number" | "title">[];
  messages: ClientMessage[];
  initialClientId?: string | null;
}

export function ClientMessagesInbox({
  clients,
  matters,
  messages,
  initialClientId = null,
}: ClientMessagesInboxProps) {
  const router = useRouter();
  const [channelFilter, setChannelFilter] = useState<"all" | "portal">("all");
  const [search, setSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<string | null>(
    initialClientId
  );
  const [replyChannel, setReplyChannel] = useState<MessageChannel>("portal");
  const [replyMatterId, setReplyMatterId] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Construir lista de conversaciones agrupadas por cliente
  const threads = useMemo(() => {
    const filteredMsgs =
      channelFilter === "portal"
        ? messages.filter((m) => m.channel === "portal")
        : messages;

    const byClient = new Map<string, ClientMessage[]>();
    for (const msg of filteredMsgs) {
      const list = byClient.get(msg.client_id) ?? [];
      list.push(msg);
      byClient.set(msg.client_id, list);
    }

    const q = normalizeSearchText(search);
    return clients
      .map((client) => {
        const list = byClient.get(client.id) ?? [];
        const unread = list.filter(
          (m) => m.sender_role === "client" && !m.read_by_lawyer
        ).length;
        const last = list[list.length - 1] ?? null;
        return { client, messages: list, unread, last };
      })
      .filter((t) => {
        if (t.messages.length === 0 && t.client.id !== initialClientId) {
          return false;
        }
        if (!q) return true;
        return normalizeSearchText(
          `${t.client.full_name} ${t.client.email} ${t.last?.body ?? ""}`
        ).includes(q);
      })
      .sort((a, b) => {
        if (b.unread !== a.unread) return b.unread - a.unread;
        const aTime = a.last?.created_at ?? "";
        const bTime = b.last?.created_at ?? "";
        return bTime.localeCompare(aTime);
      });
  }, [clients, messages, channelFilter, search, initialClientId]);

  const activeThread = useMemo(() => {
    if (selectedClientId) {
      const exact = threads.find((t) => t.client.id === selectedClientId);
      if (exact) return exact;
    }
    return threads[0] ?? null;
  }, [threads, selectedClientId]);

  const activeClientMatters = useMemo(
    () =>
      activeThread
        ? matters.filter((m) => m.client_id === activeThread.client.id)
        : [],
    [matters, activeThread]
  );

  const matterRefMap = useMemo(
    () =>
      new Map(matters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])),
    [matters]
  );

  const activeClientId = activeThread?.client.id ?? null;
  const activeUnread = activeThread?.unread ?? 0;

  useEffect(() => {
    if (!activeClientId || activeUnread <= 0) return;
    let cancelled = false;
    void markLawyerMessagesReadAction(activeClientId).then((res) => {
      if (!cancelled && res.ok) {
        notifyUnreadChatsUpdated();
        router.refresh();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeClientId, activeUnread, router]);

  const totalUnread = useMemo(
    () =>
      messages.filter((m) => m.sender_role === "client" && !m.read_by_lawyer)
        .length,
    [messages]
  );

  async function handleSendReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!activeThread || !replyBody.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendLawyerClientMessageAction({
        clientId: activeThread.client.id,
        matterId: replyMatterId || null,
        channel: replyChannel,
        body: replyBody,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar la respuesta.");
        return;
      }
      setReplyBody("");
      notifyUnreadChatsUpdated();
      router.refresh();
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Mensajes de clientes
            </h1>
            {totalUnread > 0 && (
              <Badge tone="warning">{totalUnread} sin leer</Badge>
            )}
          </div>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Bandeja unificada con los mensajes del Portal del Cliente, correo y
            WhatsApp. Responde directamente al portal sin salir de Lexora.
          </p>
        </div>

        {/* Filtro Todos / Portal */}
        <div className="inline-flex shrink-0 self-start sm:self-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setChannelFilter("all")}
            className={`rounded-[var(--dd-radius-sm)] px-3 py-1.5 transition-colors ${
              channelFilter === "all"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            Todos
          </button>
          <button
            type="button"
            onClick={() => setChannelFilter("portal")}
            className={`rounded-[var(--dd-radius-sm)] px-3 py-1.5 transition-colors ${
              channelFilter === "portal"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            Portal
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 min-h-[560px]">
        {/* Lista de conversaciones */}
        <aside className="lg:col-span-4 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] flex flex-col overflow-hidden">
          <div className="border-b border-[var(--dd-border-subtle)] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dd-text-muted)]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar cliente o mensaje..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] py-2 pl-9 pr-3 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          {threads.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-2">
              <MessageSquare className="h-6 w-6 text-[var(--dd-text-muted)]" />
              <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                Sin conversaciones en este filtro
              </p>
              <p className="text-xs text-[var(--dd-text-muted)]">
                Cuando un cliente te escriba desde su portal o le envíes un
                mensaje desde su ficha, aparecerá aquí.
              </p>
            </div>
          ) : (
            <ul className="flex-1 divide-y divide-[var(--dd-border-subtle)] overflow-y-auto max-h-[240px] lg:max-h-[520px]">
              {threads.map((thread) => {
                const isSelected = activeThread?.client.id === thread.client.id;
                return (
                  <li key={thread.client.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClientId(thread.client.id);
                        setReplyMatterId("");
                      }}
                      className={`w-full px-4 py-3.5 text-left transition-colors space-y-1 ${
                        isSelected
                          ? "bg-[var(--dd-primary-soft)]"
                          : "hover:bg-[var(--dd-surface-hover)]/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                          {thread.client.full_name}
                        </span>
                        {thread.unread > 0 && (
                          <span className="shrink-0 rounded-[var(--dd-radius-full)] bg-[var(--dd-primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--dd-text-on-primary)] tabular-nums">
                            {thread.unread}
                          </span>
                        )}
                      </div>
                      {thread.last ? (
                        <>
                          <p className="truncate text-xs text-[var(--dd-text-secondary)]">
                            {thread.last.sender_role === "lawyer" ? "Tú: " : ""}
                            {thread.last.body}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-[var(--dd-text-muted)] tabular-nums">
                            <span>
                              {MESSAGE_CHANNEL_LABELS[thread.last.channel]}
                            </span>
                            <span>{formatDateTime(thread.last.created_at)}</span>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-[var(--dd-text-muted)]">
                          Sin mensajes todavía
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Conversación activa */}
        <section className="lg:col-span-8 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] flex flex-col overflow-hidden">
          {!activeThread ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquare className="h-8 w-8 text-[var(--dd-text-muted)]" />
              <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Selecciona una conversación
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                También puedes iniciar una conversación desde la ficha de
                cualquier cliente o expediente.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-5 py-3.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                    {activeThread.client.full_name}
                  </p>
                  <p className="text-xs text-[var(--dd-text-muted)]">
                    {activeThread.client.portal_user_id &&
                    activeThread.client.portal_enabled
                      ? "Portal del cliente activo"
                      : "Portal pendiente de activar"}
                  </p>
                </div>
                <Link
                  href={`/app/clientes/${activeThread.client.id}`}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                >
                  <span>Abrir ficha</span>
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[420px]">
                {activeThread.messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[var(--dd-text-muted)]">
                    No hay mensajes en esta conversación todavía.
                  </p>
                ) : (
                  activeThread.messages.map((msg) => {
                    const fromClient = msg.sender_role === "client";
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-[var(--dd-radius-md)] border p-3.5 space-y-1.5 ${
                          fromClient
                            ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50"
                            : "border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[var(--dd-text-primary)]">
                              {fromClient
                                ? activeThread.client.full_name
                                : "Despacho"}
                            </span>
                            <Badge
                              tone={
                                msg.channel === "portal" ? "primary" : "neutral"
                              }
                            >
                              {MESSAGE_CHANNEL_LABELS[msg.channel]}
                            </Badge>
                            {msg.matter_id && matterRefMap.has(msg.matter_id) && (
                              <span className="text-[11px] text-[var(--dd-text-muted)]">
                                · {matterRefMap.get(msg.matter_id)}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                            {formatDateTime(msg.created_at)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-primary)] leading-relaxed">
                          {msg.body}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendReply}
                className="border-t border-[var(--dd-border-subtle)] p-4 space-y-2.5"
              >
                {error && (
                  <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]">
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs">
                    <span className="shrink-0 text-[var(--dd-text-muted)]">Canal:</span>
                    <select
                      value={replyChannel}
                      onChange={(e) =>
                        setReplyChannel(e.target.value as MessageChannel)
                      }
                      className="min-w-0 max-w-full bg-transparent font-medium text-[var(--dd-text-primary)] focus:outline-none"
                    >
                      <option value="portal">
                        Responder por el portal del cliente
                      </option>
                      <option value="email">Registrar correo</option>
                      <option value="whatsapp">Registrar WhatsApp</option>
                      <option value="nota">Nota interna de llamada</option>
                    </select>
                  </label>

                  {activeClientMatters.length > 0 && (
                    <label className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs">
                      <span className="shrink-0 text-[var(--dd-text-muted)]">Asunto:</span>
                      <select
                        value={replyMatterId}
                        onChange={(e) => setReplyMatterId(e.target.value)}
                        className="min-w-0 max-w-[220px] bg-transparent font-medium text-[var(--dd-text-primary)] focus:outline-none"
                      >
                        <option value="">General del cliente</option>
                        {activeClientMatters.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.reference_number} · {m.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={
                      replyChannel === "portal"
                        ? "Responder por el portal del cliente..."
                        : "Registrar comunicación con el cliente..."
                    }
                    className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    aria-busy={sending}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Enviar</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
