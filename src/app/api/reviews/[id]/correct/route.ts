import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { generateIssueCorrectionWithAi } from "@/lib/review/ai-review";
import { loadAuthorizedReviewContext } from "@/lib/review/context-loader";
import { getRequestLocale } from "@/lib/i18n/locale";
import type {
  DocumentRecord,
  DocumentReviewIssue,
  DocumentReviewRecord,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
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
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      issueId?: string;
      locale?: string;
    };
    const issueId = String(body.issueId ?? "").trim();
    if (!issueId) {
      return NextResponse.json(
        { ok: false, error: "Falta el identificador de la incidencia." },
        { status: 400 }
      );
    }

    const { data: reviewData, error: reviewErr } = await supabase
      .from("document_reviews")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (reviewErr || !reviewData) {
      return NextResponse.json(
        { ok: false, error: "Revisión no encontrada." },
        { status: 404 }
      );
    }

    const review = reviewData as DocumentReviewRecord;
    const issues: DocumentReviewIssue[] = Array.isArray(review.issues)
      ? review.issues
      : [];
    const targetIssue = issues.find((i) => i.id === issueId);

    if (!targetIssue) {
      return NextResponse.json(
        { ok: false, error: "Incidencia no encontrada en esta revisión." },
        { status: 404 }
      );
    }

    let matterContext = null;
    if (review.matter_id) {
      const ctxRes = await loadAuthorizedReviewContext({
        supabase,
        userId: user.id,
        actorEmail: user.email ?? "",
        matterId: review.matter_id,
        targetDocumentId: review.document_id,
        selectedSourceDocumentIds: review.source_document_ids ?? [],
      });
      if (!ctxRes.ok) {
        return NextResponse.json(
          { ok: false, error: ctxRes.error ?? "Sin acceso al expediente." },
          { status: ctxRes.statusCode ?? 403 }
        );
      }
      matterContext = ctxRes.context ?? null;
    }

    const { data: docData } = await supabase
      .from("documents")
      .select("extracted_text")
      .eq("id", review.document_id)
      .eq("user_id", user.id)
      .maybeSingle();

    const fullText = String(
      (docData as Partial<DocumentRecord> | null)?.extracted_text ?? ""
    );
    const excerptIdx = fullText
      .toLowerCase()
      .indexOf(targetIssue.excerpt.toLowerCase());
    const surroundingContext =
      excerptIdx >= 0
        ? fullText.slice(
            Math.max(0, excerptIdx - 650),
            Math.min(fullText.length, excerptIdx + targetIssue.excerpt.length + 650)
          )
        : targetIssue.excerpt;

    const locale = getRequestLocale(request, body.locale);
    const correction = await generateIssueCorrectionWithAi({
      issue: targetIssue,
      surroundingContext,
      matterContext,
      anonymize: review.privacy_mode !== "unprotected",
      locale,
    });

    // Guardar propuesta únicamente en el informe de revisión (nunca altera el documento original)
    const updatedIssues = issues.map((item) =>
      item.id === issueId
        ? { ...item, proposed_correction: correction.proposedText }
        : item
    );

    const { data: updatedReview } = await supabase
      .from("document_reviews")
      .update({
        issues: updatedIssues,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    return NextResponse.json({
      ok: true,
      issueId,
      originalExcerpt: targetIssue.excerpt,
      proposedText: correction.proposedText,
      rationale: correction.rationale,
      cautionNote: correction.cautionNote,
      review: (updatedReview as DocumentReviewRecord | null) ?? {
        ...review,
        issues: updatedIssues,
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "No se pudo generar la propuesta de corrección.",
      },
      { status: 500 }
    );
  }
}
