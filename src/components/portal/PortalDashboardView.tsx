"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  ShieldCheck,
  ShieldX,
} from "lucide-react";
import type { Client, Deadline, DocumentRecord, Matter } from "@/types/database";
import {
  formatBytes,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import {
  formatInviteCodeDisplay,
  mapInviteReasonMessage,
} from "@/lib/validation/portal";
import { daysUntilDate } from "@/lib/legal/deadlines";
import {
  Badge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import {
  acceptClientRgpdFromPortalAction,
  redeemClientInviteAction,
} from "@/app/actions/portal";

interface PortalDashboardViewProps {
  client: Client | null;
  firmName: string;
  lawyerName: string;
  matters: Matter[];
  documents: DocumentRecord[];
  deadlines: Deadline[];
  initialInviteError?: string | null;
}

export function PortalDashboardView({
  client,
  firmName,
  lawyerName,
  matters,
  documents,
  deadlines,
  initialInviteError = null,
}: PortalDashboardViewProps) {
  const router = useRouter();
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [rgpdBusy, setRgpdBusy] = useState(false);
  const [rgpdError, setRgpdError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(
    initialInviteError ? mapInviteReasonMessage(initialInviteError) : null
  );

  async function handleRedeemInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError(null);
    if (inviteCode.trim().length < 6) {
      setInviteError(mapInviteReasonMessage("missing"));
      return;
    }
    setInviteBusy(true);
    try {
      const res = await redeemClientInviteAction(inviteCode);
      if (!res.ok) {
        setInviteError(
          res.error ?? "No se pudo validar el código de invitación."
        );
        return;
      }
      router.replace("/portal");
      router.refresh();
    } finally {
      setInviteBusy(false);
    }
  }

  if (!client || !client.portal_enabled) {
    return (
      <div className="mx-auto max-w-[540px] rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-[var(--dd-text-primary)]">
              Introduce tu código de invitación
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
              Para acceder a tus expedientes y documentos en Lexora necesitas
              vincular tu cuenta con el código facilitado por tu abogado.
            </p>
          </div>
        </div>

        {inviteError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{inviteError}</span>
          </div>
        )}

        <form onSubmit={handleRedeemInvite} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="portal-claim-code"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Código de invitación *
            </label>
            <input
              id="portal-claim-code"
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              onBlur={() => {
                if (inviteCode.trim()) {
                  setInviteCode(formatInviteCodeDisplay(inviteCode));
                }
              }}
              placeholder="Ej.: LX-4K9M-2P7Q"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 font-mono text-sm uppercase tracking-wider text-[var(--dd-text-primary)] placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={inviteBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {inviteBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Validando invitación...</span>
              </>
            ) : (
              <>
                <span>Activar acceso con mi código</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <p className="border-t border-[var(--dd-border-subtle)] pt-3 text-xs text-[var(--dd-text-muted)] leading-relaxed">
          ¿Ya activaste anteriormente tu acceso y no puedes verlo? Puede que el
          despacho haya desactivado temporalmente tu portal; contacta con{" "}
          <strong>{firmName}</strong>.
        </p>
      </div>
    );
  }

  async function handleAcceptRgpd() {
    setRgpdBusy(true);
    setRgpdError(null);
    try {
      const res = await acceptClientRgpdFromPortalAction();
      if (!res.ok) {
        setRgpdError(res.error ?? "No se pudo confirmar el consentimiento.");
        return;
      }
      router.refresh();
    } finally {
      setRgpdBusy(false);
    }
  }

  const activeMatters = matters.filter((m) =>
    ["abierto", "en_tramite", "suspendido"].includes(m.status)
  );
  const pendingDeadlines = deadlines.filter((d) => d.status === "pendiente");
  const matterRefMap = new Map(
    matters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])
  );

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
            {firmName} · Letrado: {lawyerName}
          </p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Hola, {client.full_name}
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Consulta el estado actualizado de tus expedientes, fechas señaladas y
            documentación compartida por tu despacho.
          </p>
        </div>

        <div className="shrink-0">
          {client.rgpd_consent ? (
            <span className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-1 text-xs font-semibold text-[var(--dd-success)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>RGPD firmado</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-1 text-xs font-semibold text-[var(--dd-danger)]">
              <ShieldX className="h-3.5 w-3.5" aria-hidden="true" />
              <span>RGPD pendiente</span>
            </span>
          )}
        </div>
      </div>

      {/* Aviso de firma RGPD si está pendiente */}
      {!client.rgpd_consent && (
        <section
          role="region"
          aria-label="Consentimiento de protección de datos"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Autorización de protección de datos (RGPD) pendiente
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
              Confirma tu consentimiento para el tratamiento confidencial de tus
              datos y documentos por parte de <strong>{firmName}</strong> en la
              tramitación de tus asuntos.
            </p>
            {rgpdError && (
              <p className="text-xs font-medium text-[var(--dd-danger)]">
                {rgpdError}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={rgpdBusy}
            onClick={handleAcceptRgpd}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            {rgpdBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>Aceptar y firmar RGPD</span>
          </button>
        </section>
      )}

      {/* Métricas */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dd-text-muted)]">
            <span>Expedientes en curso</span>
            <Briefcase className="h-4 w-4 text-[var(--dd-primary)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {activeMatters.length}
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)] tabular-nums">
            {matters.length} {matters.length === 1 ? "asunto total" : "asuntos totales"}
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dd-text-muted)]">
            <span>Documentos compartidos</span>
            <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {documents.length}
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Disponibles para consulta segura
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dd-text-muted)]">
            <span>Próximos hitos / citas</span>
            <CalendarClock className="h-4 w-4 text-[var(--dd-primary)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {pendingDeadlines.length}
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Fechas compartidas por el despacho
          </p>
        </div>
      </div>

      {/* Expedientes */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
          <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Mis expedientes
          </h2>
        </div>

        {matters.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[var(--dd-text-muted)]">
            Todavía no hay expedientes publicados en tu portal.
          </div>
        ) : (
          <div className="divide-y divide-[var(--dd-border-subtle)]">
            {matters.map((matter) => (
              <Link
                key={matter.id}
                href={`/portal/expedientes/${matter.id}`}
                className="flex flex-col gap-2.5 px-5 py-4 transition-colors hover:bg-[var(--dd-surface-hover)]/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                      {matter.reference_number}
                    </span>
                    <MatterStatusBadge status={matter.status} />
                    <span className="text-xs text-[var(--dd-text-muted)]">
                      {JURISDICTION_LABELS[matter.jurisdiction]}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    {matter.title}
                  </p>
                  <p className="text-xs text-[var(--dd-text-muted)]">
                    {matter.court || "Despacho / Trámite extrajudicial"}
                    {matter.case_number ? ` · Autos ${matter.case_number}` : ""}
                    {matter.procedural_phase
                      ? ` · Fase: ${matter.procedural_phase}`
                      : ""}
                  </p>
                </div>

                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--dd-primary)]">
                  <span>Ver seguimiento</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Próximos plazos y citas */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          <div className="border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Próximas citas y fechas clave
            </h2>
          </div>

          {pendingDeadlines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[var(--dd-text-muted)]">
              No hay citas ni plazos publicados como pendientes.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {pendingDeadlines.slice(0, 6).map((item) => {
                const delta = daysUntilDate(item.due_date);
                return (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-medium text-[var(--dd-text-primary)]">
                        {item.title}
                      </p>
                      <p className="truncate text-xs text-[var(--dd-text-muted)]">
                        {item.matter_id
                          ? matterRefMap.get(item.matter_id) ?? "Expediente"
                          : "General"}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      <p className="text-xs font-semibold text-[var(--dd-text-primary)] tabular-nums">
                        {formatShortDate(item.due_date)}
                      </p>
                      {delta < 0 ? (
                        <Badge tone="danger">Cumplido / vencido</Badge>
                      ) : delta === 0 ? (
                        <Badge tone="warning">Hoy</Badge>
                      ) : delta <= 7 ? (
                        <Badge tone="warning">En {delta} d</Badge>
                      ) : (
                        <Badge tone="info">En {delta} d</Badge>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Documentos compartidos recientes */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Documentos recientes
            </h2>
            <Link
              href="/portal/documentos"
              className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
            >
              Ver todos
            </Link>
          </div>

          {documents.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[var(--dd-text-muted)]">
              Tu abogado aún no ha compartido archivos en tu portal.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {documents.slice(0, 6).map((doc) => (
                <li
                  key={doc.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="truncate text-left text-sm font-medium text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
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
                  <button
                    type="button"
                    onClick={() => setViewingDoc(doc)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                  >
                    <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>Abrir</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        allowAiAnalysis={false}
      />
    </div>
  );
}
