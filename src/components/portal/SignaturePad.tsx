"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eraser,
  FileSignature,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { formatCurrencyEur, formatDateTime } from "@/lib/crm/constants";
import { SIGNATURE_DOC_TYPE_LABELS } from "@/lib/portal/portal-tools";
import type { SignatureDocType } from "@/types/database";

export interface SignableDocumentData {
  id: string;
  title: string;
  docType: SignatureDocType;
  contentText: string;
  amountEur: number | null;
  status: "pendiente" | "firmado" | "cancelado";
  publicToken: string;
  firmName: string;
  lawyerName: string;
  clientName: string;
  clientTaxId?: string;
  clientEmail?: string;
  matterRef?: string;
  matterTitle?: string;
  signerName?: string;
  signerTaxId?: string;
  signatureDataUrl?: string;
  documentSha256?: string;
  signedAt?: string | null;
}

interface SignatureReviewAndSignProps {
  doc: SignableDocumentData;
  onSigned?: () => void;
}

export function SignatureReviewAndSign({
  doc,
  onSigned,
}: SignatureReviewAndSignProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const [hasStroke, setHasStroke] = useState(false);
  const [signerName, setSignerName] = useState(
    doc.signerName || doc.clientName || ""
  );
  const [signerTaxId, setSignerTaxId] = useState(
    doc.signerTaxId || doc.clientTaxId || ""
  );
  const [signerEmail, setSignerEmail] = useState(doc.clientEmail || "");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedResult, setSignedResult] = useState<{
    signedAt: string;
    sha256: string;
  } | null>(
    doc.status === "firmado" && doc.signedAt
      ? { signedAt: doc.signedAt, sha256: doc.documentSha256 || "" }
      : null
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#121211";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, [doc.id]);

  function getPoint(
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setHasStroke(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function handlePointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    canvasRef.current?.releasePointerCapture(e.pointerId);
  }

  function handleClearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (!hasStroke || !canvasRef.current) {
      setError("Dibuja tu firma manuscrita en el recuadro antes de firmar.");
      return;
    }
    if (!acceptedTerms) {
      setError("Confirma que has leído y aceptas el contenido del documento.");
      return;
    }

    const signatureDataUrl = canvasRef.current.toDataURL("image/png");
    setBusy(true);
    try {
      const res = await fetch("/api/portal/signatures/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: doc.publicToken,
          signerName,
          signerTaxId,
          signerEmail,
          signatureDataUrl,
          acceptedTerms,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        signedAt?: string;
        documentSha256?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "No se pudo completar la firma.");
        return;
      }
      setSignedResult({
        signedAt: data.signedAt ?? new Date().toISOString(),
        sha256: data.documentSha256 ?? "",
      });
      onSigned?.();
    } catch {
      setError("Error de conexión al registrar la firma.");
    } finally {
      setBusy(false);
    }
  }

  const isSigned = Boolean(signedResult);
  const canSubmit =
    signerName.trim().length > 0 && hasStroke && acceptedTerms;

  return (
    <div className="space-y-5">
      {/* Cabecera documento */}
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
            {SIGNATURE_DOC_TYPE_LABELS[doc.docType] ?? doc.docType} ·{" "}
            {doc.firmName}
          </span>
          {doc.amountEur !== null && (
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
              Importe: {formatCurrencyEur(doc.amountEur)}
            </span>
          )}
        </div>
        <h2 className="text-lg font-semibold text-[var(--dd-text-primary)]">
          {doc.title}
        </h2>
        <p className="text-xs text-[var(--dd-text-muted)]">
          Emitido por {doc.lawyerName}
          {doc.matterRef
            ? ` · Asunto ${doc.matterRef}${
                doc.matterTitle ? ` (${doc.matterTitle})` : ""
              }`
            : ""}
        </p>
      </div>

      {/* Cuerpo legible del documento */}
      <div
        data-no-translate="true"
        className="max-h-[320px] overflow-y-auto rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5"
      >
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--dd-text-primary)]">
          {doc.contentText}
        </pre>
      </div>

      {doc.status === "cancelado" ? (
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-4 text-sm text-[var(--dd-danger)]">
          Esta solicitud de firma fue cancelada por el despacho.
        </div>
      ) : isSigned && signedResult ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--dd-success)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--dd-success)]">
                Documento firmado electrónicamente (art. 26 eIDAS)
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Firmado por <strong>{signerName || doc.signerName}</strong> el{" "}
                <span className="tabular-nums">
                  {formatDateTime(signedResult.signedAt)}
                </span>
                .
              </p>
              {signedResult.sha256 && (
                <p className="break-all font-mono text-[11px] text-[var(--dd-text-muted)]">
                  SHA-256: {signedResult.sha256}
                </p>
              )}
            </div>
          </div>

          {doc.signatureDataUrl && (
            <div className="inline-block rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-white p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={doc.signatureDataUrl}
                alt="Firma manuscrita registrada"
                className="h-20 w-auto"
              />
            </div>
          )}

          <div>
            <a
              href={`/api/portal/signatures/${encodeURIComponent(
                doc.publicToken
              )}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Download className="h-4 w-4" />
              <span>Descargar justificante PDF</span>
            </a>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="sig-name"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Nombre y apellidos del firmante *
              </label>
              <input
                id="sig-name"
                type="text"
                required
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sig-tax"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                DNI / NIE / CIF
              </label>
              <input
                id="sig-tax"
                type="text"
                value={signerTaxId}
                onChange={(e) => setSignerTaxId(e.target.value.toUpperCase())}
                placeholder="Ej.: 12345678Z"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 font-mono text-sm uppercase text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="sig-email"
              className="block text-xs font-medium text-[var(--dd-text-primary)]"
            >
              Correo electrónico (para constancia en el justificante)
            </label>
            <input
              id="sig-email"
              type="email"
              value={signerEmail}
              onChange={(e) => setSignerEmail(e.target.value)}
              placeholder="tu@correo.com"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--dd-text-primary)]">
                Dibuja tu firma manuscrita *
              </span>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Borrar trazo</span>
              </button>
            </div>
            <div className="overflow-hidden rounded-[var(--dd-radius-md)] border border-[var(--dd-border-strong)] bg-white">
              <canvas
                ref={canvasRef}
                width={560}
                height={150}
                aria-label="Recuadro para dibujar tu firma manuscrita"
                aria-required="true"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="h-[150px] w-full touch-none cursor-crosshair block"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              required
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
            />
            <span>
              He leído íntegramente el documento y confirmo mi firma electrónica
              avanzada (art. 26 del Reglamento eIDAS), guardando huella SHA-256,
              dirección IP, navegador y sello de tiempo. *
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--dd-border-subtle)] pt-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--dd-text-muted)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--dd-success)]" />
              <span>Evidencia técnica SHA-256 + sello de tiempo</span>
            </span>
            <button
              type="submit"
              disabled={busy || !canSubmit}
              aria-busy={busy}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSignature className="h-4 w-4" />
              )}
              <span>Confirmar y firmar documento</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
