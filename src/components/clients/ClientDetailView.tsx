"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Check,
  Copy,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShieldX,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import type { Client, DocumentRecord, Matter } from "@/types/database";
import {
  CLIENT_TYPE_LABELS,
  formatBytes,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import {
  ClientStatusBadge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ClientFormDrawer } from "@/components/clients/ClientFormDrawer";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { DocumentUploadModal } from "@/components/documents/DocumentUploadModal";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { deleteClientAction } from "@/app/actions/clients";
import {
  generateClientInviteAction,
  toggleClientPortalEnabledAction,
  toggleDocumentShareAction,
} from "@/app/actions/portal";

interface ClientDetailViewProps {
  client: Client;
  matters: Matter[];
  documents: DocumentRecord[];
}

export function ClientDetailView({
  client,
  matters,
  documents,
}: ClientDetailViewProps) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [newMatterOpen, setNewMatterOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [togglingDocId, setTogglingDocId] = useState<string | null>(null);

  const portalActivated = Boolean(client.portal_user_id);
  const portalEnabled = Boolean(client.portal_enabled);
  const hasInviteCode = Boolean(client.portal_invite_code);

  async function handleGenerateInvite() {
    setPortalBusy(true);
    setPortalError(null);
    try {
      const res = await generateClientInviteAction(client.id);
      if (!res.ok) {
        setPortalError(res.error ?? "No se pudo generar la invitación.");
        return;
      }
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
    const portalUrl = `${window.location.origin}/login?tipo=cliente&codigo=${encodeURIComponent(client.portal_invite_code)}`;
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

  async function handleDeleteClient() {
    setDeleting(true);
    try {
      const result = await deleteClientAction(client.id);
      if (result.ok) {
        router.push("/app/clientes");
        router.refresh();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/app/clientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a clientes</span>
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              {client.client_type === "company" ? (
                <Building2 className="h-6 w-6" aria-hidden="true" />
              ) : (
                <User className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
                  {client.full_name}
                </h1>
                <ClientStatusBadge status={client.status} />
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
                    · <ShieldCheck className="h-3.5 w-3.5" /> RGPD
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--dd-danger)]">
                    · <ShieldX className="h-3.5 w-3.5" /> RGPD
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {client.phone && (
              <a
                href={`https://wa.me/${client.phone.replace(/[^\d]/g, "").length === 9 ? `34${client.phone.replace(/[^\d]/g, "")}` : client.phone.replace(/[^\d]/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90 min-h-[38px]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>WhatsApp</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setNewMatterOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuevo expediente</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir archivo</span>
            </button>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              aria-label="Eliminar cliente"
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-2 text-[var(--dd-text-muted)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[38px]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Datos de contacto y notas */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-4 space-y-5 h-fit">
          <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Datos de contacto
          </h2>

          <ul className="space-y-3 text-sm text-[var(--dd-text-secondary)]">
            <li className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
              <span className="tabular-nums">{client.phone || "Sin teléfono"}</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
              <span className="truncate">{client.email || "Sin correo"}</span>
            </li>
            <li className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
              <span>
                {[client.address, client.city].filter(Boolean).join(", ") ||
                  "Sin dirección"}
              </span>
            </li>
          </ul>

          {client.notes && (
            <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Notas internas
              </h3>
              <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)] leading-relaxed">
                {client.notes}
              </p>
            </div>
          )}

          {/* Portal del cliente */}
          <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Portal del cliente
                </h3>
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
                  Invitado
                </span>
              ) : (
                <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-muted)]">
                  Sin acceso
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
              Permite al cliente ver el estado de sus expedientes y únicamente los
              documentos, actuaciones y citas que marques como visibles.
            </p>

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
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-sm font-semibold tracking-wider text-[var(--dd-primary-text-on-soft)]">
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
                    <span>{copiedCode ? "Copiado" : "Copiar invitación"}</span>
                  </button>
                </div>
              </div>
            )}

            {portalActivated && client.portal_activated_at && (
              <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                Cuenta activada el {formatShortDate(client.portal_activated_at)}.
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
                    ? "Generar nuevo código"
                    : "Generar código de invitación"}
                </span>
              </button>

              {hasInviteCode &&
                !portalActivated &&
                client.phone &&
                client.portal_invite_code && (
                  <a
                    href={`https://wa.me/${client.phone.replace(/[^\d]/g, "").length === 9 ? `34${client.phone.replace(/[^\d]/g, "")}` : client.phone.replace(/[^\d]/g, "")}?text=${encodeURIComponent(`Hola ${client.full_name}, este es tu código de invitación para entrar al portal de cliente en Lexora: ${client.portal_invite_code}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Enviar código</span>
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
          </div>
        </section>

        {/* Expedientes y documentos vinculados */}
        <div className="space-y-6 lg:col-span-8">
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
              <div className="flex items-center gap-2">
                <Briefcase className="h-4 w-4 text-[var(--dd-primary)]" />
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
              <p className="px-5 py-8 text-center text-sm text-[var(--dd-text-muted)]">
                Este cliente aún no tiene expedientes vinculados.
              </p>
            ) : (
              <div className="divide-y divide-[var(--dd-border-subtle)]">
                {matters.map((matter) => (
                  <Link
                    key={matter.id}
                    href={`/app/expedientes/${matter.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                          {matter.reference_number}
                        </span>
                        <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
                          {matter.title}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--dd-text-muted)]">
                        {JURISDICTION_LABELS[matter.jurisdiction]}
                        {matter.court ? ` · ${matter.court}` : ""}
                      </p>
                    </div>
                    <MatterStatusBadge status={matter.status} />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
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
              <p className="px-5 py-8 text-center text-sm text-[var(--dd-text-muted)]">
                Este cliente aún no tiene documentos archivados.
              </p>
            ) : (
              <div className="divide-y divide-[var(--dd-border-subtle)]">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--dd-surface-hover)]/50"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] truncate"
                        >
                          {doc.name}
                        </button>
                        <DocumentCategoryBadge category={doc.category} />
                      </div>
                      <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        {formatShortDate(doc.created_at)} · {formatBytes(doc.size_bytes)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={togglingDocId === doc.id}
                        onClick={() => handleToggleDocShare(doc)}
                        title={
                          doc.shared_with_client
                            ? "Visible en el portal del cliente (clic para pasar a interno)"
                            : "Solo visible para el despacho (clic para compartir con el cliente)"
                        }
                        className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          doc.shared_with_client
                            ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                            : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {doc.shared_with_client ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>En portal</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            <span>Interno</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                        <span>Abrir</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <ClientFormDrawer
        open={editOpen}
        client={client}
        onClose={() => setEditOpen(false)}
        onSaved={() => router.refresh()}
      />

      <MatterFormDrawer
        open={newMatterOpen}
        clients={[{ id: client.id, full_name: client.full_name }]}
        defaultClientId={client.id}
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

      <ConfirmDialog
        open={deleteOpen}
        title={`¿Eliminar a ${client.full_name}?`}
        description="Se eliminarán también los expedientes asociados a este cliente. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleDeleteClient}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
