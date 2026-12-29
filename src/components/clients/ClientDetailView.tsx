"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Check,
  Contact2,
  Copy,
  Eye,
  FileSignature,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  ShieldX,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  User,
  UserCheck,
  X,
} from "lucide-react";
import type {
  Client,
  ClientCustomFieldDefinition,
  ClientMessage,
  DocumentRecord,
  Matter,
  MatterCustomFieldDefinition,
  MessageChannel,
} from "@/types/database";
import {
  CLIENT_TYPE_LABELS,
  formatBytes,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
  MESSAGE_CHANNEL_LABELS,
} from "@/lib/crm/constants";
import { buildClientVCard, downloadVCardFile } from "@/lib/crm/csv";
import { toWhatsAppDigits } from "@/lib/phone/prefixes";
import type { ConflictCheckResult } from "@/lib/legal/conflicts";
import {
  Badge,
  ClientStatusBadge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ClientFormDrawer } from "@/components/clients/ClientFormDrawer";
import { ClientCustomFieldsModal } from "@/components/clients/ClientCustomFieldsModal";
import { ConflictResultsGrid } from "@/components/legal/ConflictResultsGrid";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { DocumentUploadModal } from "@/components/documents/DocumentUploadModal";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { RequestSignatureModal } from "@/components/portal/RequestSignatureModal";
import {
  restoreClientAction,
  trashClientAction,
  updateClientStatusAction,
  updateClientTagsAction,
} from "@/app/actions/clients";
import {
  markLawyerMessagesReadAction,
  sendLawyerClientMessageAction,
} from "@/app/actions/messages";
import { notifyUnreadChatsUpdated } from "@/lib/messages/unread";
import {
  generateClientInviteAction,
  toggleClientPortalEnabledAction,
  toggleDocumentShareAction,
} from "@/app/actions/portal";

interface ClientDetailViewProps {
  client: Client;
  matters: Matter[];
  documents: DocumentRecord[];
  messages?: ClientMessage[];
  customFieldDefs?: ClientCustomFieldDefinition[];
  matterCustomFieldDefs?: MatterCustomFieldDefinition[];
}

export function ClientDetailView({
  client,
  matters,
  documents,
  messages = [],
  customFieldDefs = [],
  matterCustomFieldDefs = [],
}: ClientDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [newMatterOpen, setNewMatterOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [trashConfirmOpen, setTrashConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  // Portal
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [portalEmailInput, setPortalEmailInput] = useState(
    client.portal_email || client.email || ""
  );
  const [portalCreatedBanner, setPortalCreatedBanner] = useState<{
    code: string;
    url: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [togglingDocId, setTogglingDocId] = useState<string | null>(null);
  const [sigModalOpen, setSigModalOpen] = useState(false);

  // Etiquetas inline
  const [editingTags, setEditingTags] = useState(false);
  const [tagsList, setTagsList] = useState<string[]>(client.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [tagsBusy, setTagsBusy] = useState(false);
  const [tagsError, setTagsError] = useState<string | null>(null);

  // Mensajes e historial
  const [messageFilter, setMessageFilter] = useState<"all" | "portal">("all");
  const [messageChannel, setMessageChannel] =
    useState<MessageChannel>("portal");
  const [messageMatterId, setMessageMatterId] = useState<string>("");
  const [messageBody, setMessageBody] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);

  // Conflicto de intereses manual desde la ficha
  const [conflictLoading, setConflictLoading] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [conflictResult, setConflictResult] =
    useState<ConflictCheckResult | null>(null);

  useEffect(() => {
    setTagsList(client.tags ?? []);
  }, [client.tags]);

  useEffect(() => {
    const nextEmail = client.portal_email || client.email || "";
    setPortalEmailInput((prev) => (prev.trim() ? prev : nextEmail));
  }, [client.portal_email, client.email]);

  const unreadCount = messages.filter((m) => !m.read_by_lawyer).length;

  useEffect(() => {
    if (unreadCount <= 0) return;
    let cancelled = false;
    void markLawyerMessagesReadAction(client.id).then((res) => {
      if (!cancelled && res.ok) {
        notifyUnreadChatsUpdated();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client.id, unreadCount]);

  const portalActivated = Boolean(client.portal_user_id);
  const portalEnabled = Boolean(client.portal_enabled);
  const hasInviteCode = Boolean(client.portal_invite_code);
  const isTrashed = Boolean(client.deleted_at);

  const visibleMessages =
    messageFilter === "portal"
      ? messages.filter((m) => m.channel === "portal")
      : messages;

  const matterRefMap = new Map(
    matters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])
  );

  async function handleGenerateInvite() {
    setPortalBusy(true);
    setPortalError(null);
    setPortalCreatedBanner(null);
    try {
      const res = await generateClientInviteAction(
        client.id,
        portalEmailInput.trim() || undefined
      );
      if (!res.ok || !res.data) {
        setPortalError(res.error ?? "No se pudo generar la invitación.");
        return;
      }
      const portalUrl = `${window.location.origin}/login?tipo=cliente&codigo=${encodeURIComponent(
        res.data.code
      )}`;
      setPortalCreatedBanner({ code: res.data.code, url: portalUrl });
      router.refresh();
    } finally {
      setPortalBusy(false);
    }
  }

  async function handleTogglePortal(nextEnabled: boolean) {
    setPortalBusy(true);
    setPortalError(null);
    try {
      const res = await toggleClientPortalEnabledAction(client.id, nextEnabled);
      if (!res.ok) {
        setPortalError(res.error ?? "No se pudo actualizar el portal.");
        return;
      }
      router.refresh();
    } finally {
      setPortalBusy(false);
    }
  }

  async function handleCopyInvite() {
    if (!client.portal_invite_code) return;
    const portalUrl = `${window.location.origin}/login?tipo=cliente&codigo=${encodeURIComponent(
      client.portal_invite_code
    )}`;
    const message = `Hola ${client.full_name}, te compartimos tu código de invitación para acceder a tu portal de cliente en Lexora:\n\nCódigo: ${client.portal_invite_code}\nEnlace: ${portalUrl}`;
    await navigator.clipboard.writeText(message);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  }

  async function handleToggleDocShare(doc: DocumentRecord) {
    setTogglingDocId(doc.id);
    setPortalError(null);
    try {
      const res = await toggleDocumentShareAction(
        doc.id,
        !Boolean(doc.shared_with_client),
        doc.matter_id,
        client.id
      );
      if (!res.ok) {
        setPortalError(res.error ?? "No se pudo cambiar la visibilidad.");
        return;
      }
      router.refresh();
    } finally {
      setTogglingDocId(null);
    }
  }

  async function handleTrashClient() {
    setDeleting(true);
    try {
      const result = await trashClientAction(client.id);
      if (result.ok) {
        router.push("/app/clientes");
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestoreClient() {
    setStatusBusy(true);
    try {
      await restoreClientAction(client.id);
      router.refresh();
    } finally {
      setStatusBusy(false);
    }
  }

  async function handlePromotePotential() {
    setStatusBusy(true);
    try {
      await updateClientStatusAction(client.id, "active");
      router.refresh();
    } finally {
      setStatusBusy(false);
    }
  }

  async function saveTags(nextTags: string[]) {
    setTagsBusy(true);
    setTagsError(null);
    try {
      const res = await updateClientTagsAction(client.id, nextTags);
      if (!res.ok) {
        setTagsError(res.error ?? "No se pudieron guardar las etiquetas.");
        return;
      }
      setTagsList(nextTags);
      router.refresh();
    } finally {
      setTagsBusy(false);
    }
  }

  function handleAddTagKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const clean = tagInput.trim().slice(0, 40);
      if (!clean) return;
      if (!tagsList.some((t) => t.toLowerCase() === clean.toLowerCase())) {
        void saveTags([...tagsList, clean]);
      }
      setTagInput("");
    }
  }

  async function handleSendMessage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!messageBody.trim()) return;
    setSendingMsg(true);
    setMessageError(null);
    try {
      const res = await sendLawyerClientMessageAction({
        clientId: client.id,
        matterId: messageMatterId || null,
        channel: messageChannel,
        body: messageBody,
      });
      if (!res.ok) {
        setMessageError(res.error ?? "No se pudo enviar el mensaje.");
        return;
      }
      setMessageBody("");
      router.refresh();
    } finally {
      setSendingMsg(false);
    }
  }

  async function handleCheckClientConflict() {
    setConflictLoading(true);
    setConflictError(null);
    try {
      const res = await fetch("/api/conflicts/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: client.full_name,
          taxId: client.tax_id,
          excludeClientId: client.id,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        result?: ConflictCheckResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.result) {
        setConflictError(data.error ?? "No se pudo comprobar el conflicto.");
        return;
      }
      setConflictResult(data.result);
    } catch {
      setConflictError("Error de conexión al comprobar conflictos.");
    } finally {
      setConflictLoading(false);
    }
  }

  function handleSaveVCard() {
    const slug = client.full_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    downloadVCardFile(`contacto-${slug || "cliente"}.vcf`, buildClientVCard(client));
  }

  return (
    <div className="space-y-6">
      {portalCreatedBanner && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <p className="font-semibold text-[var(--dd-success)]">
              Enlace de acceso al portal creado. Envíaselo al cliente por
              WhatsApp o email.
            </p>
            <p className="font-mono text-[11px] text-[var(--dd-text-secondary)] break-all">
              {portalCreatedBanner.url}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(portalCreatedBanner.url);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2500);
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              {copiedCode ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedCode ? "Enlace copiado" : "Copiar enlace"}</span>
            </button>
            <button
              type="button"
              onClick={() => setPortalCreatedBanner(null)}
              aria-label="Cerrar aviso"
              className="rounded p-1 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      {isTrashed && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-xs"
        >
          <span className="font-semibold text-[var(--dd-danger)]">
            Esta ficha se encuentra en la papelera (recuperable durante 30 días).
          </span>
          <button
            type="button"
            disabled={statusBusy}
            onClick={handleRestoreClient}
            className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
            <span>Restaurar cliente</span>
          </button>
        </div>
      )}

      <div className="space-y-4">
        <Link
          href="/app/clientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a clientes</span>
        </Link>

        <div className="space-y-3">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
                {client.client_type === "company" ? (
                  <Building2 className="h-6 w-6" aria-hidden="true" />
                ) : (
                  <User className="h-6 w-6" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)] break-words">
                    {client.full_name}
                  </h1>
                  <ClientStatusBadge status={client.status} />
                  {client.status === "potential" && (
                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={handlePromotePotential}
                      className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90"
                    >
                      <UserCheck className="h-3 w-3" />
                      <span>Pasar a cliente activo</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-secondary)]">
                  <span>{CLIENT_TYPE_LABELS[client.client_type]}</span>
                  {client.tax_id && (
                    <span className="font-mono tabular-nums">
                      · {client.tax_id}
                    </span>
                  )}
                  <span className="tabular-nums">
                    · Alta {formatShortDate(client.created_at)}
                  </span>
                  {client.rgpd_consent ? (
                    <span className="inline-flex items-center gap-1 text-[var(--dd-success)]">
                      · <ShieldCheck className="h-3.5 w-3.5" /> RGPD firmado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--dd-danger)]">
                      · <ShieldX className="h-3.5 w-3.5" /> RGPD pendiente
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
              <button
                type="button"
                onClick={() => setNewMatterOpen(true)}
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Abrir expediente</span>
              </button>

              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" />
                <span>Editar</span>
              </button>

              {!isTrashed && (
                <button
                  type="button"
                  onClick={() => setTrashConfirmOpen(true)}
                  aria-label="Enviar cliente a la papelera"
                  className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-2 text-[var(--dd-text-muted)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[42px] min-w-[42px]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {client.phone && (
              <a
                href={`https://wa.me/${toWhatsAppDigits(client.phone)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90 min-h-[40px]"
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                <span>WhatsApp</span>
              </a>
            )}

            <button
              type="button"
              onClick={handleSaveVCard}
              title="Descargar tarjeta de contacto (.vcf) compatible con Google Contactos y móvil"
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              <Contact2 className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
              <span>Guardar contacto</span>
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span>Subir archivo</span>
            </button>
          </div>
        </div>
      </div>

      {/* Distribución tipo Despachator: Izquierda (Expedientes, Mensajes, Documentos) / Derecha (Datos, Etiquetas, Portal, Conflicto) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna izquierda principal */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* 1. Expedientes */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Expedientes ({matters.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setNewMatterOpen(true)}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                + Abrir expediente
              </button>
            </div>

            {matters.length === 0 ? (
              <p className="px-4 py-8 sm:px-5 text-center text-sm text-[var(--dd-text-muted)]">
                Este cliente aún no tiene expedientes vinculados.
              </p>
            ) : (
              <div className="divide-y divide-[var(--dd-border-subtle)]">
                {matters.map((matter) => (
                  <Link
                    key={matter.id}
                    href={`/app/expedientes/${matter.id}`}
                    className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums shrink-0">
                          {matter.reference_number}
                        </span>
                        <span className="text-sm font-semibold text-[var(--dd-text-primary)] break-words">
                          {matter.title}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--dd-text-muted)] break-words">
                        {JURISDICTION_LABELS[matter.jurisdiction]}
                        {matter.court ? ` · ${matter.court}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <MatterStatusBadge status={matter.status} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* 2. Historial de mensajes y Conversación del portal */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dd-border-subtle)] px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Mensajes ({messages.length})
                </h2>
              </div>

              <div className="inline-flex rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMessageFilter("all")}
                  className={`rounded-[var(--dd-radius-sm)] px-2.5 py-1 font-semibold transition-colors ${
                    messageFilter === "all"
                      ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setMessageFilter("portal")}
                  className={`rounded-[var(--dd-radius-sm)] px-2.5 py-1 font-semibold transition-colors ${
                    messageFilter === "portal"
                      ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  Solo Portal
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {visibleMessages.length === 0 ? (
                <p className="py-4 text-center text-sm text-[var(--dd-text-muted)]">
                  {messageFilter === "portal"
                    ? "Todavía no hay mensajes en el portal con este cliente."
                    : "Aún no hay mensajes registrados con este cliente. Escribe abajo para enviarle un mensaje a su portal o dejar constancia de un correo/WhatsApp."}
                </p>
              ) : (
                <ul className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
                  {visibleMessages.map((msg) => {
                    const fromClient = msg.sender_role === "client";
                    return (
                      <li
                        key={msg.id}
                        className={`rounded-[var(--dd-radius-md)] border p-3.5 text-sm space-y-1.5 ${
                          fromClient
                            ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50"
                            : "border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[var(--dd-text-primary)]">
                              {fromClient ? client.full_name : "Despacho"}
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
                      </li>
                    );
                  })}
                </ul>
              )}

              {messageError && (
                <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]">
                  {messageError}
                </p>
              )}

              <form
                onSubmit={handleSendMessage}
                className="space-y-2.5 border-t border-[var(--dd-border-subtle)] pt-4"
              >
                <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs sm:inline-flex sm:w-auto sm:py-1.5">
                    <span className="shrink-0 text-[var(--dd-text-muted)]">
                      Canal:
                    </span>
                    <select
                      value={messageChannel}
                      onChange={(e) =>
                        setMessageChannel(e.target.value as MessageChannel)
                      }
                      className="min-w-0 flex-1 bg-transparent font-medium text-[var(--dd-text-primary)] focus:outline-none"
                    >
                      <option value="portal">
                        Enviar al Portal del cliente
                      </option>
                      <option value="email">Registrar correo enviado</option>
                      <option value="whatsapp">Registrar WhatsApp</option>
                      <option value="nota">Nota de llamada</option>
                    </select>
                  </label>

                  {matters.length > 0 && (
                    <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs sm:inline-flex sm:w-auto sm:py-1.5">
                      <span className="shrink-0 text-[var(--dd-text-muted)]">
                        Asunto:
                      </span>
                      <select
                        value={messageMatterId}
                        onChange={(e) => setMessageMatterId(e.target.value)}
                        className="min-w-0 flex-1 sm:max-w-[220px] bg-transparent font-medium text-[var(--dd-text-primary)] focus:outline-none"
                      >
                        <option value="">General del cliente</option>
                        {matters.map((m) => (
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
                    value={messageBody}
                    onChange={(e) => setMessageBody(e.target.value)}
                    placeholder={
                      messageChannel === "portal"
                        ? "Responder por el portal del cliente (lo leerá al entrar en su área privada)..."
                        : "Anotar resumen del mensaje o comunicación mantenida con el cliente..."
                    }
                    className="flex-1 resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg || !messageBody.trim()}
                    aria-busy={sendingMsg}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
                  >
                    {sendingMsg ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {messageChannel === "portal" ? "Enviar al portal" : "Guardar"}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </section>

          {/* 3. Documentos */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Documentos ({documents.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(true)}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                + Subir documento
              </button>
            </div>

            {documents.length === 0 ? (
              <p className="px-4 py-8 sm:px-5 text-center text-sm text-[var(--dd-text-muted)]">
                Este cliente aún no tiene documentos archivados.
              </p>
            ) : (
              <div className="divide-y divide-[var(--dd-border-subtle)]">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3.5 hover:bg-[var(--dd-surface-hover)]/50"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="text-left text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] break-words"
                        >
                          {doc.name}
                        </button>
                        <DocumentCategoryBadge category={doc.category} />
                      </div>
                      <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        {formatShortDate(doc.created_at)} ·{" "}
                        {formatBytes(doc.size_bytes)}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-[var(--dd-border-subtle)] pt-3 sm:flex sm:items-center sm:justify-end sm:border-t-0 sm:pt-0 shrink-0">
                      <button
                        type="button"
                        disabled={togglingDocId === doc.id}
                        onClick={() => handleToggleDocShare(doc)}
                        title={
                          doc.shared_with_client
                            ? "Visible en el portal del cliente (clic para pasar a interno)"
                            : "Solo visible para el despacho (clic para compartir con el cliente)"
                        }
                        className={`inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border px-2.5 py-2 sm:py-1.5 text-xs font-medium whitespace-nowrap transition-colors min-h-[40px] sm:min-h-[34px] sm:min-w-[108px] ${
                          doc.shared_with_client
                            ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                            : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {doc.shared_with_client ? (
                          <>
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>Compartido</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>Interno</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 sm:py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px] sm:min-h-[34px]"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                        <span>Abrir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Columna derecha: Datos + Campos propios, Etiquetas, Portal del cliente y Conflicto de intereses */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          {/* 1. Tarjeta Datos */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Datos
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Editar
              </button>
            </div>

            <ul className="space-y-2.5 text-sm text-[var(--dd-text-secondary)]">
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
                <span className="tabular-nums">
                  {client.phone || "Sin teléfono"}
                </span>
              </li>
              <li className="flex items-center gap-2.5 min-w-0">
                <Mail className="h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
                <span className="break-all">
                  {client.email || "Sin correo"}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
                <span>
                  {[client.address, client.city].filter(Boolean).join(", ") ||
                    "Sin dirección"}
                </span>
              </li>
              {client.referral_source && (
                <li className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                  <span className="text-xs">
                    <strong className="text-[var(--dd-text-primary)]">
                      Cómo nos conoció:
                    </strong>{" "}
                    {client.referral_source}
                  </span>
                </li>
              )}
            </ul>

            {client.notes && (
              <div className="border-t border-[var(--dd-border-subtle)] pt-3.5 space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Notas internas
                </h3>
                <p className="whitespace-pre-wrap text-xs text-[var(--dd-text-secondary)] leading-relaxed">
                  {client.notes}
                </p>
              </div>
            )}

            {/* Campos propios del despacho */}
            <div className="border-t border-[var(--dd-border-subtle)] pt-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Campos propios
                </h3>
              </div>

              {customFieldDefs.length > 0 && (
                <dl className="space-y-1.5 text-xs">
                  {customFieldDefs.map((field) => {
                    const raw = client.custom_fields?.[field.field_key];
                    const display =
                      raw === undefined || raw === null || raw === ""
                        ? "—"
                        : typeof raw === "boolean"
                        ? raw
                          ? "Sí"
                          : "No"
                        : String(raw);
                    return (
                      <div
                        key={field.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <dt className="text-[var(--dd-text-muted)]">
                          {field.label}
                        </dt>
                        <dd className="font-medium text-[var(--dd-text-primary)] tabular-nums">
                          {display}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              <button
                type="button"
                onClick={() => setCustomFieldsOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Añadir o cambiar campos del despacho</span>
              </button>
            </div>
          </section>

          {/* 2. Tarjeta Etiquetas */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Etiquetas
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingTags((v) => !v)}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                {editingTags ? "Listo" : "Cambiar"}
              </button>
            </div>

            {tagsList.length === 0 ? (
              <p className="text-xs text-[var(--dd-text-muted)]">
                Sin etiquetas asignadas (ej.: VIP, Iguala, Moroso...).
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tagsList.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
                  >
                    <span>{t}</span>
                    {editingTags && (
                      <button
                        type="button"
                        disabled={tagsBusy}
                        onClick={() =>
                          void saveTags(tagsList.filter((item) => item !== t))
                        }
                        aria-label={`Quitar ${t}`}
                        className="ml-0.5 rounded-full p-0.5 hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {tagsError && (
              <p className="text-xs text-[var(--dd-danger)]">{tagsError}</p>
            )}

            {editingTags && (
              <input
                type="text"
                value={tagInput}
                disabled={tagsBusy}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTagKey}
                placeholder="Escribe etiqueta y pulsa Intro..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            )}
          </section>

          {/* 3. Tarjeta Portal del cliente */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Portal del cliente
                </h2>
              </div>

              {portalActivated && portalEnabled ? (
                <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dd-success)]">
                  Activo
                </span>
              ) : !portalEnabled && (portalActivated || hasInviteCode) ? (
                <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dd-danger)]">
                  Desactivado
                </span>
              ) : hasInviteCode ? (
                <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dd-warning)]">
                  Invitación pendiente
                </span>
              ) : (
                <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-muted)]">
                  Sin acceso
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
              En su portal solo ve lo que marques como compartido y puede
              escribirte directamente.{" "}
              <Link
                href={`/app/mensajes?cliente=${client.id}`}
                className="font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Conversación →
              </Link>
            </p>

            {/* Correo de acceso al portal (único por cliente del despacho) */}
            <div className="space-y-1">
              <label
                htmlFor="client-portal-email"
                className="block text-[11px] font-medium text-[var(--dd-text-muted)]"
              >
                Correo para el acceso al portal
              </label>
              <input
                id="client-portal-email"
                type="email"
                value={portalEmailInput}
                onChange={(e) => setPortalEmailInput(e.target.value)}
                placeholder="correo@cliente.com"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            {portalError && (
              <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2.5 py-2 text-xs text-[var(--dd-danger)]">
                {portalError}
              </p>
            )}

            {hasInviteCode && !portalActivated && client.portal_invite_code && (
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[var(--dd-text-secondary)]">
                    Código de invitación
                  </span>
                  {client.portal_invite_expires_at && (
                    <span className="text-[10px] text-[var(--dd-text-muted)] tabular-nums">
                      Caduca {formatShortDate(client.portal_invite_expires_at)}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <code className="font-mono text-sm font-semibold tracking-wider text-[var(--dd-primary-text-on-soft)] break-all">
                    {client.portal_invite_code}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                  >
                    {copiedCode ? (
                      <Check className="h-3 w-3 text-[var(--dd-success)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedCode ? "Copiado" : "Copiar enlace"}</span>
                  </button>
                </div>
              </div>
            )}

            {portalActivated && (
              <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs text-[var(--dd-success)]">
                <strong>
                  {client.portal_email || client.email || "Este cliente"}
                </strong>{" "}
                ya tiene acceso al portal
                {client.portal_activated_at
                  ? ` (desde el ${formatShortDate(client.portal_activated_at)})`
                  : ""}
                .
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={portalBusy}
                onClick={handleGenerateInvite}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors"
              >
                {portalBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : hasInviteCode || portalActivated ? (
                  <RefreshCw className="h-3.5 w-3.5" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5" />
                )}
                <span>
                  {portalActivated || hasInviteCode
                    ? "Generar nuevo enlace"
                    : "Crear acceso"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSigModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)]"
              >
                <FileSignature className="h-3.5 w-3.5" />
                <span>Pedir firma</span>
              </button>

              {hasInviteCode &&
                !portalActivated &&
                client.phone &&
                client.portal_invite_code && (
                  <a
                    href={`https://wa.me/${toWhatsAppDigits(
                      client.phone
                    )}?text=${encodeURIComponent(
                      `Hola ${client.full_name}, este es tu código de invitación para entrar a tu portal de cliente en Lexora: ${client.portal_invite_code}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Enviar WhatsApp</span>
                  </a>
                )}

              {(portalActivated || hasInviteCode) && (
                <button
                  type="button"
                  disabled={portalBusy}
                  onClick={() => handleTogglePortal(!portalEnabled)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                >
                  {portalEnabled ? "Desactivar acceso" : "Reactivar acceso"}
                </button>
              )}
            </div>
          </section>

          {/* 4. Tarjeta Conflicto de intereses (comprobación manual) */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Scale className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Conflicto de intereses
                </h2>
              </div>

              <button
                type="button"
                disabled={conflictLoading}
                onClick={handleCheckClientConflict}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)]"
              >
                {conflictLoading && (
                  <Loader2 className="h-3 w-3 animate-spin" />
                )}
                <span>Comprobar ahora</span>
              </button>
            </div>

            <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
              Comprueba manualmente si «{client.full_name}» figura como parte
              contraria en algún expediente o en el directorio de contactos.
            </p>

            {conflictError && (
              <p className="text-xs text-[var(--dd-danger)]">{conflictError}</p>
            )}

            {conflictResult && (
              <ConflictResultsGrid result={conflictResult} compact />
            )}
          </section>
        </div>
      </div>

      <ClientFormDrawer
        open={editOpen}
        client={client}
        customFieldDefs={customFieldDefs}
        onClose={() => setEditOpen(false)}
        onSaved={() => router.refresh()}
        onTrashed={() => router.push("/app/clientes")}
      />

      <ClientCustomFieldsModal
        open={customFieldsOpen}
        onClose={() => setCustomFieldsOpen(false)}
        fields={customFieldDefs}
      />

      <MatterFormDrawer
        open={newMatterOpen}
        clients={[{ id: client.id, full_name: client.full_name }]}
        defaultClientId={client.id}
        customFieldDefs={matterCustomFieldDefs}
        onClose={() => setNewMatterOpen(false)}
        onSaved={(matterId) => {
          if (matterId) {
            router.push(`/app/expedientes/${matterId}`);
          } else {
            router.refresh();
          }
        }}
      />

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => router.refresh()}
        clients={[{ id: client.id, full_name: client.full_name }]}
        matters={matters.map((m) => ({
          id: m.id,
          reference_number: m.reference_number,
          title: m.title,
          client_id: m.client_id,
        }))}
        defaultClientId={client.id}
      />

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />

      <RequestSignatureModal
        open={sigModalOpen}
        clientId={client.id}
        clientName={client.full_name}
        clientPhone={client.phone}
        defaultDocType="presupuesto"
        defaultTitle={`Presupuesto / Hoja de encargo — ${client.full_name}`}
        onClose={() => setSigModalOpen(false)}
      />

      <ConfirmDialog
        open={trashConfirmOpen}
        title={`¿Enviar a ${client.full_name} a la papelera?`}
        description="El cliente pasará a la Papelera durante 30 días y podrás restaurarlo en cualquier momento. Si simplemente ha terminado su asunto, marca su estado como Inactivo."
        confirmLabel="Enviar a papelera"
        loading={deleting}
        onConfirm={handleTrashClient}
        onCancel={() => setTrashConfirmOpen(false)}
      />
    </div>
  );
}
