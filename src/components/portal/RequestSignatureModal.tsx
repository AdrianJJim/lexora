"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Copy,
  FileSignature,
  Loader2,
  MessageCircle,
  X,
} from "lucide-react";
import type { SignatureDocType } from "@/types/database";
import { SIGNATURE_DOC_TYPE_LABELS } from "@/lib/portal/portal-tools";
import { createSignatureRequestAction } from "@/app/actions/portal";

interface RequestSignatureModalProps {
  open: boolean;
  clientId: string;
  clientName: string;
  clientPhone?: string;
  matterId?: string | null;
  defaultTitle?: string;
  defaultDocType?: SignatureDocType;
  defaultContent?: string;
  defaultAmountEur?: number | null;
  onClose: () => void;
}

export function RequestSignatureModal({
  open,
  clientId,
  clientName,
  clientPhone = "",
  matterId = null,
  defaultTitle = "",
  defaultDocType = "hoja_encargo",
  defaultContent = "",
  defaultAmountEur = null,
  onClose,
}: RequestSignatureModalProps) {
  const router = useRouter();
  const [title, setTitle] = useState(defaultTitle);
  const [docType, setDocType] = useState<SignatureDocType>(defaultDocType);
  const [amount, setAmount] = useState(
    defaultAmountEur !== null && defaultAmountEur !== undefined
      ? String(defaultAmountEur)
      : ""
  );
  const [contentText, setContentText] = useState(defaultContent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(defaultTitle);
    setDocType(defaultDocType);
    setAmount(
      defaultAmountEur !== null && defaultAmountEur !== undefined
        ? String(defaultAmountEur)
        : ""
    );
    setContentText(defaultContent);
    setError(null);
    setCreatedToken(null);
    setCopied(false);
  }, [open, defaultTitle, defaultDocType, defaultContent, defaultAmountEur]);

  if (!open) return null;

  const publicUrl =
    createdToken && typeof window !== "undefined"
      ? `${window.location.origin}/firmar/${createdToken}`
      : "";

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const parsedAmount = amount.trim() ? Number(amount) : null;
      const res = await createSignatureRequestAction({
        clientId,
        matterId,
        title,
        docType,
        contentText,
        amountEur:
          parsedAmount !== null && Number.isFinite(parsedAmount)
            ? parsedAmount
            : null,
      });
      if (!res.ok || !res.data) {
        setError(res.error ?? "No se pudo crear la solicitud de firma.");
        return;
      }
      setCreatedToken(res.data.publicToken);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy() {
    if (!publicUrl) return;
    await navigator.clipboard.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const cleanPhone = clientPhone.replace(/[^\d]/g, "");
  const waPhone = cleanPhone.length === 9 ? `34${cleanPhone}` : cleanPhone;

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pedir firma electrónica al cliente"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-[660px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 sm:p-6 shadow-[var(--dd-shadow-modal)] space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-3">
          <div className="flex items-start gap-2 min-w-0">
            <FileSignature className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Pedir firma electrónica a {clientName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdToken ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-4 text-xs text-[var(--dd-success)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Solicitud de firma creada y publicada en «Documentos para firmar»
                </p>
                <p className="text-[var(--dd-text-secondary)]">
                  El cliente ya lo verá en su portal y también puede firmar sin
                  necesidad de cuenta desde este enlace directo:
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <code className="flex-1 truncate rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 font-mono text-xs text-[var(--dd-text-primary)]">
                {publicUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copied ? "Copiado" : "Copiar enlace"}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {waPhone ? (
                <a
                  href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                    `Hola ${clientName}, puedes revisar y firmar "${title}" desde este enlace seguro (no necesitas crear cuenta): ${publicUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-success)]"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Enviar enlace por WhatsApp</span>
                </a>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                Listo
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-[var(--dd-text-secondary)]">
              El documento aparecerá en <strong>«Documentos para firmar»</strong>{" "}
              del portal del cliente y además recibirás un enlace directo para
              que pueda firmar por WhatsApp o correo incluso sin tener portal.
            </p>

            {error && (
              <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]">
                {error}
              </p>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor="req-sig-type"
                  className="block text-xs font-medium text-[var(--dd-text-primary)]"
                >
                  Tipo de documento
                </label>
                <select
                  id="req-sig-type"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as SignatureDocType)}
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                >
                  {Object.entries(SIGNATURE_DOC_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="req-sig-amount"
                  className="block text-xs font-medium text-[var(--dd-text-primary)]"
                >
                  Importe (€, opcional)
                </label>
                <input
                  id="req-sig-amount"
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ej.: 1500.00"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="req-sig-title"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Título del documento *
              </label>
              <input
                id="req-sig-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej.: Hoja de encargo profesional · Exp. 2026/0011"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="req-sig-content"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Texto y condiciones que firmará el cliente *
              </label>
              <textarea
                id="req-sig-content"
                rows={8}
                required
                value={contentText}
                onChange={(e) => setContentText(e.target.value)}
                placeholder="Pega o revisa el texto de la hoja de encargo, presupuesto o autorización..."
                className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--dd-border-subtle)] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !title.trim() || !contentText.trim()}
                aria-busy={busy}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSignature className="h-3.5 w-3.5" />
                )}
                <span>Enviar para firmar</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
