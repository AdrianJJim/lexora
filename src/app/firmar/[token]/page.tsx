import type { Metadata } from "next";
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import {
  SignatureReviewAndSign,
  type SignableDocumentData,
} from "@/components/portal/SignaturePad";
import type { SignatureDocType } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Firma electrónica de documento · Lexora",
};

export default async function PublicSignaturePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createServerSupabaseClient();

  const { data } = await supabase.rpc("get_public_signature_request", {
    p_token: token,
  });

  const payload = (data ?? {}) as {
    found?: boolean;
    id?: string;
    title?: string;
    doc_type?: SignatureDocType;
    content_text?: string;
    amount_eur?: number | null;
    status?: "pendiente" | "firmado" | "cancelado";
    public_token?: string;
    signer_name?: string;
    signer_tax_id?: string;
    signature_data_url?: string;
    document_sha256?: string;
    signed_at?: string | null;
    firm_name?: string;
    lawyer_name?: string;
    client_name?: string;
    client_tax_id?: string;
    matter_ref?: string;
    matter_title?: string;
  };

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-[780px] space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dd-border)] pb-4">
          <LexoraLogo />
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline whitespace-nowrap rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
              Firma electrónica segura
            </span>
            <LanguageToggle compact />
            <ThemeToggle compact />
          </div>
        </header>

        {!payload.found || !payload.id ? (
          <div className="rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-8 text-center space-y-3">
            <h1 className="text-xl font-semibold text-[var(--dd-text-primary)]">
              Enlace de firma no encontrado
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              El enlace puede haber caducado o no ser válido. Solicita uno nuevo
              a tu despacho.
            </p>
            <div className="pt-2">
              <Link
                href="/login?tipo=cliente"
                className="inline-flex items-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                Ir al acceso de clientes
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 sm:p-7 space-y-4">
            <p className="text-xs text-[var(--dd-text-muted)]">
              No necesitas crear cuenta ni iniciar sesión para firmar este
              documento enviado por{" "}
              <strong className="text-[var(--dd-text-primary)]">
                {payload.firm_name}
              </strong>
              .
            </p>

            <SignatureReviewAndSign
              doc={
                {
                  id: payload.id,
                  title: payload.title ?? "Documento para firmar",
                  docType: payload.doc_type ?? "hoja_encargo",
                  contentText: payload.content_text ?? "",
                  amountEur: payload.amount_eur ?? null,
                  status: payload.status ?? "pendiente",
                  publicToken: payload.public_token ?? token,
                  firmName: payload.firm_name ?? "Despacho Jurídico",
                  lawyerName: payload.lawyer_name ?? "Tu abogado",
                  clientName: payload.client_name ?? "",
                  clientTaxId: payload.client_tax_id ?? "",
                  matterRef: payload.matter_ref ?? "",
                  matterTitle: payload.matter_title ?? "",
                  signerName: payload.signer_name ?? "",
                  signerTaxId: payload.signer_tax_id ?? "",
                  signatureDataUrl: payload.signature_data_url ?? "",
                  documentSha256: payload.document_sha256 ?? "",
                  signedAt: payload.signed_at ?? null,
                } satisfies SignableDocumentData
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
