"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  X,
} from "lucide-react";
import type { SignatureRequest } from "@/types/database";
import {
  formatCurrencyEur,
  formatDateTime,
  formatShortDate,
} from "@/lib/crm/constants";
import { SIGNATURE_DOC_TYPE_LABELS } from "@/lib/portal/portal-tools";
import { Badge } from "@/components/ui/StatusBadge";
import {
  SignatureReviewAndSign,
  type SignableDocumentData,
} from "@/components/portal/SignaturePad";

export interface PortalSignatureItem extends SignatureRequest {
  matter_ref?: string;
  matter_title?: string;
}

interface PortalSignaturesViewProps {
  requests: PortalSignatureItem[];
  firmName: string;
  lawyerName: string;
  clientName: string;
  clientTaxId: string;
  clientEmail: string;
  initialOpenId?: string | null;
}

export function PortalSignaturesView({
  requests,
  firmName,
  lawyerName,
  clientName,
  clientTaxId,
  clientEmail,
  initialOpenId = null,
}: PortalSignaturesViewProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<PortalSignatureItem | null>(
    () => requests.find((r) => r.id === initialOpenId) ?? null
  );

  const pending = requests.filter((r) => r.status === "pendiente");
  const signed = requests.filter((r) => r.status === "firmado");

  function toSignable(item: PortalSignatureItem): SignableDocumentData {
    return {
      id: item.id,
      title: item.title,
      docType: item.doc_type,
      contentText: item.content_text,
      amountEur: item.amount_eur,
      status: item.status,
      publicToken: item.public_token,
      firmName,
      lawyerName,
      clientName,
      clientTaxId,
      clientEmail,
      matterRef: item.matter_ref,
      matterTitle: item.matter_title,
      signerName: item.signer_name,
      signerTaxId: item.signer_tax_id,
      signatureDataUrl: item.signature_data_url,
      documentSha256: item.document_sha256,
      signedAt: item.signed_at,
    };
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Documentos para firmar
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Revisa y firma electrónicamente los presupuestos, hojas de encargo o
          autorizaciones que te envíe <strong>{firmName}</strong>.
        </p>
      </div>

      {/* Pendientes */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[var(--dd-warning)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Pendientes de tu firma ({pending.length})
            </h2>
          </div>
        </div>

        {pending.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-[var(--dd-text-muted)]">
            No tienes ningún documento pendiente de firma en este momento.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {pending.map((req) => (
              <li
                key={req.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--dd-surface-hover)]/40"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                      {req.title}
                    </p>
                    <Badge tone="warning">Pendiente</Badge>
                    <Badge tone="neutral">
                      {SIGNATURE_DOC_TYPE_LABELS[req.doc_type] ?? req.doc_type}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)] tabular-nums">
                    <span>Enviado el {formatShortDate(req.created_at)}</span>
                    {req.matter_ref && (
                      <span>
                        Asunto {req.matter_ref}
                        {req.matter_title ? ` · ${req.matter_title}` : ""}
                      </span>
                    )}
                    {req.amount_eur !== null && (
                      <span className="font-semibold text-[var(--dd-text-primary)]">
                        {formatCurrencyEur(req.amount_eur)}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelected(req)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  <span>Revisar y firmar</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Firmados */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Firmados ({signed.length})
            </h2>
          </div>
        </div>

        {signed.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[var(--dd-text-muted)]">
            Aquí aparecerán tus documentos firmados con su justificante PDF.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {signed.map((req) => (
              <li
                key={req.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                      {req.title}
                    </p>
                    <Badge tone="success">Firmado</Badge>
                    <Badge tone="neutral">
                      {SIGNATURE_DOC_TYPE_LABELS[req.doc_type] ?? req.doc_type}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                    Firmado el{" "}
                    {req.signed_at ? formatDateTime(req.signed_at) : "—"}
                    {req.matter_ref ? ` · Asunto ${req.matter_ref}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelected(req)}
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                  >
                    <span>Ver detalle</span>
                  </button>
                  <a
                    href={`/api/portal/signatures/${encodeURIComponent(
                      req.public_token
                    )}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Modal Revisar y firmar / Ver documento firmado */}
      {selected && (
        <div
          className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            selected.status === "firmado"
              ? "Documento firmado"
              : "Revisar y firmar documento"
          }
        >
          <div
            className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90dvh] w-full max-w-[740px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 sm:p-6 shadow-[var(--dd-shadow-modal)]">
            <div className="mb-4 flex items-center justify-between border-b border-[var(--dd-border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-[var(--dd-primary)]" />
                <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  {selected.status === "firmado"
                    ? "Documento firmado"
                    : "Revisar y firmar documento"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Cerrar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <SignatureReviewAndSign
              doc={toSignable(selected)}
              onSigned={() => {
                router.refresh();
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
