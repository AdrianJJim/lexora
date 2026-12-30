"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  Eye,
  FileSignature,
  FileText,
  History,
  Loader2,
  MessageSquare,
  Receipt,
  Send,
} from "lucide-react";
import type {
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  SignatureRequest,
} from "@/types/database";
import {
  formatBytes,
  formatCurrencyEur,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import { daysUntilDate } from "@/lib/legal/deadlines";
import {
  SIGNATURE_DOC_TYPE_LABELS,
  type PortalInvoiceGroup,
} from "@/lib/portal/portal-tools";
import {
  ActivityTypeBadge,
  Badge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import { sendPortalClientMessageAction } from "@/app/actions/messages";

interface PortalMatterDetailViewProps {
  matter: Matter;
  firmName: string;
  lawyerName: string;
  activities: MatterActivity[];
  documents: DocumentRecord[];
  deadlines: Deadline[];
  invoices?: PortalInvoiceGroup[];
  signatures?: SignatureRequest[];
}

export function PortalMatterDetailView({
  matter,
  firmName,
  lawyerName,
  activities,
  documents,
  deadlines,
  invoices = [],
  signatures = [],
}: PortalMatterDetailViewProps) {
  const router = useRouter();
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [msgBody, setMsgBody] = useState("");
  const [msgBusy, setMsgBusy] = useState(false);
  const [msgSent, setMsgSent] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);

  async function handleSendMatterMessage(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!msgBody.trim()) return;
    setMsgBusy(true);
    setMsgError(null);
    setMsgSent(false);
    try {
      const res = await sendPortalClientMessageAction({
        body: msgBody,
        matterId: matter.id,
      });
      if (!res.ok) {
        setMsgError(res.error ?? "No se pudo enviar el mensaje.");
        return;
      }
      setMsgBody("");
      setMsgSent(true);
      router.refresh();
    } finally {
      setMsgBusy(false);
    }
  }

  const totalEmitted = invoices.reduce((acc, g) => acc + g.totalEur, 0);
  const totalPaid = invoices
    .filter((g) => g.status === "cobrada")
    .reduce((acc, g) => acc + g.totalEur, 0);
  const totalPending = Math.round((totalEmitted - totalPaid) * 100) / 100;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/portal"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a mis asuntos</span>
        </Link>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
              {matter.reference_number}
            </span>
            <MatterStatusBadge status={matter.status} />
            <span className="text-xs text-[var(--dd-text-muted)]">
              {JURISDICTION_LABELS[matter.jurisdiction]}
            </span>
          </div>

          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            {matter.title}
          </h1>
        </div>
      </div>

      {/* Datos principales del asunto */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Órgano judicial
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
              {matter.court || "En tramitación / Extrajudicial"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Número de autos
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
              {matter.case_number || "Pendiente de asignar"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Fase actual
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
              {matter.procedural_phase || "En seguimiento"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Responsable del asunto
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
              {matter.responsible_name?.trim() || lawyerName}
            </dd>
          </div>
        </dl>

        {matter.description && (
          <div className="mt-4 border-t border-[var(--dd-border-subtle)] pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
              Resumen del asunto
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)] leading-relaxed">
              {matter.description}
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna izquierda: Novedades + Economía + Escribir a mi abogado */}
        <div className="space-y-6 lg:col-span-7">
          {/* Novedades de tu asunto */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <History className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Novedades de tu asunto ({activities.length})
              </h2>
            </div>

            {activities.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--dd-text-muted)]">
                Tu despacho aún no ha publicado novedades visibles en este
                asunto.
              </p>
            ) : (
              <ol className="divide-y divide-[var(--dd-border-subtle)]">
                {activities.map((item) => (
                  <li
                    key={item.id}
                    className="py-3.5 first:pt-0 last:pb-0 space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <ActivityTypeBadge type={item.activity_type} />
                      <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        {formatDateTime(item.occurred_at)}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                      {item.title}
                    </p>
                    {item.body && (
                      <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)]">
                        {item.body}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* Economía del asunto */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="h-4 w-4 text-[var(--dd-primary)]" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Economía del asunto
                </h2>
              </div>
              <Link
                href="/portal/facturas"
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Ver todas las facturas
              </Link>
            </div>

            {invoices.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--dd-text-muted)]">
                No hay facturas emitidas ni provisiones de fondos publicadas en
                este asunto.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                    <p className="text-[var(--dd-text-muted)]">Total emitido</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--dd-text-primary)] tabular-nums">
                      {formatCurrencyEur(totalEmitted)}
                    </p>
                  </div>
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                    <p className="text-[var(--dd-text-muted)]">Abonado</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--dd-success)] tabular-nums">
                      {formatCurrencyEur(totalPaid)}
                    </p>
                  </div>
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                    <p className="text-[var(--dd-text-muted)]">Pendiente</p>
                    <p className="mt-1 text-sm font-semibold text-[var(--dd-warning)] tabular-nums">
                      {formatCurrencyEur(totalPending)}
                    </p>
                  </div>
                </div>

                <ul className="divide-y divide-[var(--dd-border-subtle)]">
                  {invoices.map((inv) => (
                    <li
                      key={inv.key}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[var(--dd-text-primary)]">
                            {inv.reference}
                          </span>
                          <Badge
                            tone={
                              inv.kind === "provision" ? "info" : "neutral"
                            }
                          >
                            {inv.kind === "provision" ? "Provisión" : "Factura"}
                          </Badge>
                          <Badge
                            tone={
                              inv.status === "cobrada" ? "success" : "warning"
                            }
                          >
                            {inv.status === "cobrada" ? "Cobrada" : "Emitida"}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                          {formatShortDate(inv.date)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-semibold text-[var(--dd-text-primary)] tabular-nums">
                          {formatCurrencyEur(inv.totalEur)}
                        </span>
                        <a
                          href={`/api/portal/invoices/${encodeURIComponent(
                            inv.reference
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                        >
                          <Download className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                          <span>PDF</span>
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {/* Escribir a mi abogado desde la ficha del asunto */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--dd-primary)]" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Escribir a mi abogado
                </h2>
              </div>
              <Link
                href="/portal/mensajes"
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Ver conversación
              </Link>
            </div>

            {msgSent && (
              <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-success)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  Mensaje enviado a {lawyerName} ({firmName}).
                </span>
              </div>
            )}

            {msgError && (
              <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]">
                {msgError}
              </p>
            )}

            <form onSubmit={handleSendMatterMessage} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="portal-matter-msg"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Tu mensaje *
                </label>
                <textarea
                  id="portal-matter-msg"
                  rows={3}
                  required
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder={`Escribe tu consulta sobre el asunto ${matter.reference_number}...`}
                  className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={msgBusy || !msgBody.trim()}
                  aria-busy={msgBusy}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
                >
                  {msgBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Enviar</span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Columna derecha: Citas + Firmas + Documentos */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <CalendarClock className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Citas y señalamientos ({deadlines.length})
              </h2>
            </div>

            {deadlines.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--dd-text-muted)]">
                No hay citas o fechas señaladas compartidas aún.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--dd-border-subtle)]">
                {deadlines.map((dl) => {
                  const isDone = dl.status === "completado";
                  const delta = daysUntilDate(dl.due_date);
                  return (
                    <li
                      key={dl.id}
                      className="flex items-start justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            isDone
                              ? "bg-[var(--dd-success)] text-white"
                              : "border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                          }`}
                        >
                          {isDone && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              isDone
                                ? "line-through text-[var(--dd-text-muted)]"
                                : "text-[var(--dd-text-primary)]"
                            }`}
                          >
                            {dl.title}
                          </p>
                          <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                            Fecha: {formatShortDate(dl.due_date)}
                          </p>
                        </div>
                      </div>

                      {isDone ? (
                        <Badge tone="success">Completado</Badge>
                      ) : (
                        <Badge
                          tone={
                            delta <= 0
                              ? "warning"
                              : delta <= 7
                              ? "warning"
                              : "info"
                          }
                        >
                          {delta < 0
                            ? "Pasado"
                            : delta === 0
                            ? "Hoy"
                            : `En ${delta} d`}
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {signatures.length > 0 && (
            <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
                <div className="flex items-center gap-2">
                  <FileSignature className="h-4 w-4 text-[var(--dd-primary)]" />
                  <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                    Documentos para firmar ({signatures.length})
                  </h2>
                </div>
                <Link
                  href="/portal/firmas"
                  className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                >
                  Ir a firmas
                </Link>
              </div>
              <ul className="divide-y divide-[var(--dd-border-subtle)]">
                {signatures.map((sig) => (
                  <li
                    key={sig.id}
                    className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-medium text-[var(--dd-text-primary)]">
                        {sig.title}
                      </p>
                      <div className="flex items-center gap-2 text-xs text-[var(--dd-text-muted)]">
                        <span>{SIGNATURE_DOC_TYPE_LABELS[sig.doc_type]}</span>
                        <Badge
                          tone={sig.status === "firmado" ? "success" : "warning"}
                        >
                          {sig.status === "firmado" ? "Firmado" : "Pendiente"}
                        </Badge>
                      </div>
                    </div>
                    <Link
                      href={`/portal/firmas?abrir=${sig.id}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                    >
                      <span>
                        {sig.status === "firmado"
                          ? "Ver"
                          : "Revisar y firmar"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Documentos compartidos ({documents.length})
              </h2>
            </div>

            {documents.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--dd-text-muted)]">
                No hay documentos compartidos en este asunto.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--dd-border-subtle)]">
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="block truncate text-left text-sm font-medium text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] max-w-full"
                      >
                        {doc.name}
                      </button>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--dd-text-muted)] tabular-nums">
                        <DocumentCategoryBadge category={doc.category} />
                        <span>{formatBytes(doc.size_bytes)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingDoc(doc)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                      <span>Ver</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        allowAiAnalysis={false}
      />
    </div>
  );
}
