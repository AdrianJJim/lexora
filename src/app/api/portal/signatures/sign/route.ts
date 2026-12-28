import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const clientIp = extractClientIp(request);
    const limit = checkRateLimit("portal-sign", clientIp, {
      windowMs: 10 * 60 * 1000,
      maxRequests: 15,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Demasiados intentos de firma seguidos. Espera unos minutos antes de intentarlo de nuevo.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const body = (await request.json()) as {
      token?: string;
      signerName?: string;
      signerTaxId?: string;
      signerEmail?: string;
      signatureDataUrl?: string;
      acceptedTerms?: boolean;
    };

    const token = String(body.token ?? "").trim();
    const signerName = String(body.signerName ?? "").trim();
    const signerTaxId = String(body.signerTaxId ?? "").trim().toUpperCase();
    const signerEmail = String(body.signerEmail ?? "").trim();
    const signatureDataUrl = String(body.signatureDataUrl ?? "").trim();

    if (!token) {
      return NextResponse.json(
        { ok: false, error: "Falta el enlace o identificador de firma." },
        { status: 400 }
      );
    }
    if (signerName.length < 2) {
      return NextResponse.json(
        { ok: false, error: "Introduce tu nombre completo para firmar." },
        { status: 400 }
      );
    }
    if (!body.acceptedTerms) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Debes confirmar que has leído y aceptas el contenido del documento.",
        },
        { status: 400 }
      );
    }
    if (
      !signatureDataUrl.startsWith("data:image/png;base64,") ||
      signatureDataUrl.length < 200
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Dibuja tu firma manuscrita en el recuadro antes de confirmar.",
        },
        { status: 400 }
      );
    }
    if (signatureDataUrl.length > 350_000) {
      return NextResponse.json(
        { ok: false, error: "La imagen de firma supera el tamaño máximo permitido." },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data: reqData, error: fetchErr } = await supabase.rpc(
      "get_public_signature_request",
      { p_token: token }
    );

    if (fetchErr || !reqData || !(reqData as { found?: boolean }).found) {
      return NextResponse.json(
        { ok: false, error: "No se encontró el documento solicitado para firmar." },
        { status: 404 }
      );
    }

    const doc = reqData as {
      id: string;
      title: string;
      doc_type: string;
      content_text: string;
      amount_eur: number | null;
      status: string;
      firm_name: string;
    };

    if (doc.status !== "pendiente") {
      return NextResponse.json(
        {
          ok: false,
          error:
            doc.status === "firmado"
              ? "Este documento ya fue firmado."
              : "Esta solicitud de firma ya no está disponible.",
        },
        { status: 409 }
      );
    }

    // Evidencia técnica eIDAS art. 26: huella SHA-256 canónica + IP + User-Agent + timestamp
    const canonicalPayload = JSON.stringify({
      id: doc.id,
      title: doc.title,
      doc_type: doc.doc_type,
      amount_eur: doc.amount_eur,
      content_text: doc.content_text,
      firm_name: doc.firm_name,
    });
    const documentSha256 = createHash("sha256")
      .update(canonicalPayload, "utf8")
      .digest("hex");

    const signerIp =
      clientIp !== "anonymous" ? clientIp : "ip-no-disponible";
    const signerUserAgent = (
      request.headers.get("user-agent") || "navegador-desconocido"
    ).slice(0, 400);

    const { data: signRes, error: signErr } = await supabase.rpc(
      "sign_signature_request_by_token",
      {
        p_token: token,
        p_signer_name: signerName,
        p_signer_tax_id: signerTaxId,
        p_signer_email: signerEmail,
        p_signature_data_url: signatureDataUrl,
        p_document_sha256: documentSha256,
        p_signer_ip: signerIp,
        p_signer_user_agent: signerUserAgent,
      }
    );

    if (signErr) {
      return NextResponse.json(
        { ok: false, error: "No se pudo registrar la firma en este momento." },
        { status: 500 }
      );
    }

    const result = (signRes ?? {}) as {
      ok?: boolean;
      error?: string;
      signed_at?: string;
      document_sha256?: string;
    };
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? "No se pudo completar la firma." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      signedAt: result.signed_at,
      documentSha256: result.document_sha256,
    });
  } catch (err) {
    console.error("[Portal Sign]", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: "Error inesperado al registrar la firma." },
      { status: 500 }
    );
  }
}
