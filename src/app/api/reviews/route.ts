import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { computeSha256Hex } from "@/lib/documents/extract-text";
import {
  computeReviewStats,
  createReviewRequestSchema,
  deriveOverallReviewStatus,
} from "@/lib/review/schema";
import {
  extractDocumentPages,
  isSupportedReviewDocument,
} from "@/lib/review/extract-pages";
import {
  loadAuthorizedReviewContext,
  type AuthorizedMatterContext,
} from "@/lib/review/context-loader";
import { runDeterministicChecks } from "@/lib/review/deterministic-checks";
import { runStructuredAiReview } from "@/lib/review/ai-review";
import { getRequestLocale } from "@/lib/i18n/locale";
import type { DocumentRecord, DocumentReviewRecord } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isMissingTableError(err: { code?: string; message?: string } | null) {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    (err.message ?? "").toLowerCase().includes("document_reviews")
  );
}

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Sesión no válida." },
      { status: 401 }
    );
  }

  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return NextResponse.json(
      { ok: false, error: "Revisor documental reservado al despacho." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const matterId = searchParams.get("matterId")?.trim() || null;
  const documentId = searchParams.get("documentId")?.trim() || null;
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 30)));

  let query = supabase
    .from("document_reviews")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (matterId) {
    query = query.eq("matter_id", matterId);
  }
  if (documentId) {
    query = query.eq("document_id", documentId);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({
        ok: true,
        reviews: [],
        migrationPending: true,
      });
    }
    return NextResponse.json(
      { ok: false, error: "No se pudo cargar el historial de revisiones." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    reviews: (data ?? []) as DocumentReviewRecord[],
  });
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Revisor documental reservado al despacho." },
        { status: 403 }
      );
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Verifica tu correo electrónico antes de iniciar una revisión inteligente.",
        },
        { status: 403 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsedReq = createReviewRequestSchema.safeParse(rawBody);
    if (!parsedReq.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            parsedReq.error.issues[0]?.message ??
            "Configuración de revisión no válida.",
        },
        { status: 400 }
      );
    }

    const {
      documentId,
      matterId: requestedMatterId,
      reviewType,
      sourceDocumentIds,
      anonymize,
      locale: bodyLocale,
    } = parsedReq.data;
    const locale = getRequestLocale(request, bodyLocale);

    // 1. Verificar propiedad estricta del documento objetivo (user_id + no eliminado)
    const { data: docData, error: docErr } = await supabase
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (docErr || !docData || (docData as DocumentRecord).deleted_at) {
      return NextResponse.json(
        { ok: false, error: "Documento no encontrado o sin acceso autorizado." },
        { status: 404 }
      );
    }

    const doc = docData as DocumentRecord;

    if (!isSupportedReviewDocument(doc.mime_type, doc.name)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Formato no compatible para revisión. Selecciona un archivo PDF o Word (.docx).",
        },
        { status: 400 }
      );
    }

    // 2. Obtener el contexto autorizado del expediente si existe vinculación
    const effectiveMatterId = doc.matter_id || requestedMatterId || null;
    let authorizedContext: AuthorizedMatterContext | null = null;

    if (effectiveMatterId) {
      const ctxRes = await loadAuthorizedReviewContext({
        supabase,
        userId: user.id,
        actorEmail: user.email ?? "",
        matterId: effectiveMatterId,
        targetDocumentId: doc.id,
        selectedSourceDocumentIds: sourceDocumentIds,
      });
      if (!ctxRes.ok || !ctxRes.context) {
        return NextResponse.json(
          {
            ok: false,
            error:
              ctxRes.error ??
              "No tienes acceso autorizado al contexto de este expediente.",
          },
          { status: ctxRes.statusCode ?? 403 }
        );
      }
      authorizedContext = ctxRes.context;
    }

    // 3. Descargar archivo original desde Storage privado y extraer páginas
    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from("documents")
      .download(doc.storage_path);

    if (dlErr || !fileBlob) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se pudo leer el archivo original desde el almacenamiento privado.",
        },
        { status: 500 }
      );
    }

    const buffer = Buffer.from(await fileBlob.arrayBuffer());
    const versionHash = doc.content_hash || computeSha256Hex(buffer);

    let extracted;
    try {
      extracted = await extractDocumentPages({
        buffer,
        mimeType: doc.mime_type,
        fileName: doc.name,
        cachedExtractedText: doc.extracted_text || "",
      });
    } catch (extractErr) {
      return NextResponse.json(
        {
          ok: false,
          error:
            extractErr instanceof Error
              ? extractErr.message
              : "No se pudo extraer el contenido del documento.",
        },
        { status: 422 }
      );
    }

    // Si el OCR recuperó texto y el documento no tenía texto indexado, aprovechar para actualizarlo
    if (extracted.ocrUsed && (!doc.extracted_text || doc.extracted_text.length < 30)) {
      await supabase
        .from("documents")
        .update({ extracted_text: extracted.fullText.slice(0, 120_000) })
        .eq("id", doc.id)
        .eq("user_id", user.id);
    }

    // 4. Comprobaciones deterministas
    const deterministicIssues = runDeterministicChecks({
      pages: extracted.pages,
      fullText: extracted.fullText,
      reviewType,
      context: authorizedContext,
    });

    // 5. Análisis estructurado con IA + validación estricta de evidencias
    let aiResult;
    try {
      aiResult = await runStructuredAiReview({
        documentName: doc.name,
        pages: extracted.pages,
        reviewType,
        context: authorizedContext,
        deterministicIssues,
        anonymize,
        locale,
      });
    } catch (aiErr) {
      // Nunca devolver una revisión parcial como si estuviera terminada
      const msg =
        aiErr instanceof Error
          ? aiErr.message
          : "La revisión con IA no pudo completarse.";
      console.error("[Lexora /api/reviews] AI review failed:", msg);
      return NextResponse.json(
        {
          ok: false,
          error: `No se pudo completar la revisión del escrito: ${msg}`,
        },
        { status: 502 }
      );
    }

    const stats = computeReviewStats(aiResult.issues);
    const overallStatus = deriveOverallReviewStatus(aiResult.issues);

    const { data: profileData } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();

    const createdByName =
      (profileData as { full_name?: string } | null)?.full_name?.trim() ||
      user.email?.split("@")[0] ||
      "Despacho";

    const usedSourceIds = authorizedContext
      ? authorizedContext.sourceDocuments.map((d) => d.id)
      : [];

    const reviewPayload = {
      user_id: user.id,
      document_id: doc.id,
      matter_id: authorizedContext?.matterId ?? null,
      document_name: doc.name,
      document_version_hash: versionHash,
      review_type: reviewType,
      status: "completed" as const,
      overall_status: overallStatus,
      context_used: Boolean(authorizedContext),
      source_document_ids: usedSourceIds,
      page_count: extracted.pageCount,
      ocr_used: extracted.ocrUsed,
      privacy_mode: aiResult.privacyReport.mode,
      privacy_summary: aiResult.privacyReport.summary,
      model_used: aiResult.modelUsed,
      summary: aiResult.summary,
      stats,
      issues: aiResult.issues,
      error_message: "",
      created_by_name: createdByName,
    };

    const { data: inserted, error: insertErr } = await supabase
      .from("document_reviews")
      .insert(reviewPayload)
      .select("*")
      .single();

    if (insertErr || !inserted) {
      if (isMissingTableError(insertErr)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "Falta aplicar la migración 011_document_reviews.sql en Supabase para guardar el historial de revisiones.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          ok: false,
          error: "No se pudo guardar el informe de revisión en la base de datos.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      review: inserted as DocumentReviewRecord,
      pages: extracted.pages,
      contextSummary: authorizedContext
        ? {
            matterId: authorizedContext.matterId,
            referenceNumber: authorizedContext.referenceNumber,
            title: authorizedContext.title,
            clientName: authorizedContext.client?.fullName ?? null,
            court: authorizedContext.court,
            caseNumber: authorizedContext.caseNumber,
            sourceDocumentCount: authorizedContext.sourceDocuments.length,
          }
        : null,
    });
  } catch (err) {
    console.error(
      "[Lexora /api/reviews POST]",
      err instanceof Error ? err.message : "unexpected error"
    );
    return NextResponse.json(
      {
        ok: false,
        error: "Error inesperado al iniciar la revisión inteligente del escrito.",
      },
      { status: 500 }
    );
  }
}
