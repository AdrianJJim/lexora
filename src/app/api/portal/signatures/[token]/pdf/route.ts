import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatCurrencyEur, formatDateTime } from "@/lib/crm/constants";
import {
  generateSimplePdfBuffer,
  SIGNATURE_DOC_TYPE_LABELS,
} from "@/lib/portal/portal-tools";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import type { SignatureDocType } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit("portal-sign-pdf", ip, {
    windowMs: 10 * 60 * 1000,
    maxRequests: 30,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas peticiones seguidas." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const { token } = await context.params;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase.rpc("get_public_signature_request", {
    p_token: token,
  });

  if (error || !data || !(data as { found?: boolean }).found) {
    return NextResponse.json(
      { ok: false, error: "Documento no encontrado." },
      { status: 404 }
    );
  }

  const doc = data as {
    title: string;
    doc_type: SignatureDocType;
    content_text: string;
    amount_eur: number | null;
    status: string;
    signer_name: string;
    signer_tax_id: string;
    document_sha256: string;
    signed_at: string | null;
    firm_name: string;
    lawyer_name: string;
    client_name: string;
    matter_ref: string;
    matter_title: string;
  };

  const lines: string[] = [
    `Despacho emisor: ${doc.firm_name} (${doc.lawyer_name})`,
    `Cliente: ${doc.client_name}`,
    ...(doc.matter_ref
      ? [`Expediente: ${doc.matter_ref} - ${doc.matter_title}`]
      : []),
    `Tipo de documento: ${SIGNATURE_DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type}`,
    ...(doc.amount_eur !== null
      ? [`Importe: ${formatCurrencyEur(doc.amount_eur)}`]
      : []),
    `Estado: ${doc.status === "firmado" ? "FIRMADO ELECTRONICAMENTE" : "PENDIENTE DE FIRMA"}`,
    "",
    "## CONTENIDO DEL DOCUMENTO",
    ...doc.content_text.split(/\r?\n/),
    "",
  ];

  if (doc.status === "firmado") {
    lines.push("## CERTIFICADO DE FIRMA ELECTRONICA AVANZADA (Art. 26 eIDAS)");
    lines.push(`Firmante: ${doc.signer_name}${doc.signer_tax_id ? ` (${doc.signer_tax_id})` : ""}`);
    lines.push(`Sello de tiempo: ${doc.signed_at ? formatDateTime(doc.signed_at) : "Registrado"}`);
    lines.push(`Huella criptografica SHA-256: ${doc.document_sha256}`);
    lines.push("Evidencia almacenada con direccion IP, navegador y firma manuscrita vinculada.");
  }

  const pdfBuffer = generateSimplePdfBuffer({
    title: doc.title,
    subtitle: `${doc.firm_name} · Justificante de documento`,
    lines,
    footer: `Lexora · Certificado eIDAS art. 26 · ${doc.firm_name}`,
  });

  const safeSlug = doc.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeSlug || "documento-firmado"}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
