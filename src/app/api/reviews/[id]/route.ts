import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  computeReviewStats,
  deriveOverallReviewStatus,
  patchReviewIssueSchema,
} from "@/lib/review/schema";
import {
  extractDocumentPages,
  splitTextIntoPages,
  type ExtractedDocumentPage,
} from "@/lib/review/extract-pages";
import { canUserAccessMatterContext } from "@/lib/review/context-loader";
import type {
  DocumentRecord,
  DocumentReviewIssue,
  DocumentReviewRecord,
  Matter,
  Profile,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function verifyReviewOwnershipAndAccess(
  reviewId: string,
  userId: string,
  userEmail: string
) {
  const supabase = await createServerSupabaseClient();

  const { data: reviewData, error: reviewErr } = await supabase
    .from("document_reviews")
    .select("*")
    .eq("id", reviewId)
    .eq("user_id", userId)
    .maybeSingle();

  if (reviewErr || !reviewData) {
    return {
      ok: false as const,
      status: 404,
      error: "Revisión no encontrada o sin acceso autorizado.",
      supabase,
    };
  }

  const review = reviewData as DocumentReviewRecord;

  // Comprobar permisos del expediente reservado al recuperar la revisión
  if (review.matter_id) {
    const [matterRes, profileRes] = await Promise.all([
      supabase
        .from("matters")
        .select("id, user_id, access_level, authorized_members")
        .eq("id", review.matter_id)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("full_name")
        .eq("id", userId)
        .maybeSingle(),
    ]);

    if (matterRes.data) {
      const access = canUserAccessMatterContext({
        matter: matterRes.data as Pick<
          Matter,
          "user_id" | "access_level" | "authorized_members"
        >,
        actorUserId: userId,
        actorName: (profileRes.data as Partial<Profile> | null)?.full_name ?? "",
        actorEmail: userEmail,
      });
      if (!access.allowed) {
        return {
          ok: false as const,
          status: 403,
          error:
            access.reason ??
            "No tienes autorización para consultar este expediente reservado.",
          supabase,
        };
      }
    }
  }

  return { ok: true as const, review, supabase };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
      { ok: false, error: "Revisor documental reservado al despacho." },
      { status: 403 }
    );
  }

  const check = await verifyReviewOwnershipAndAccess(
    id,
    user.id,
    user.email ?? ""
  );
  if (!check.ok) {
    return NextResponse.json(
      { ok: false, error: check.error },
      { status: check.status }
    );
  }

  const { review } = check;

  const [docRes, relatedRes] = await Promise.all([
    supabase
      .from("documents")
      .select("id, name, mime_type, size_bytes, storage_path, extracted_text, matter_id, created_at, category")
      .eq("id", review.document_id)
      .eq("user_id", user.id)
      .maybeSingle(),
    review.matter_id
      ? supabase
          .from("document_reviews")
          .select("*")
          .eq("user_id", user.id)
          .eq("matter_id", review.matter_id)
          .order("created_at", { ascending: false })
          .limit(20)
      : supabase
          .from("document_reviews")
          .select("*")
          .eq("user_id", user.id)
          .eq("document_id", review.document_id)
          .order("created_at", { ascending: false })
          .limit(20),
  ]);

  const doc = (docRes.data as Partial<DocumentRecord> | null) ?? null;

  // Extraer páginas para permitir resaltado interactivo sincronizado en el visor
  let pages: ExtractedDocumentPage[] = [];
  if (doc?.storage_path && doc.mime_type && doc.name) {
    try {
      const { data: blob } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);
      if (blob) {
        const extracted = await extractDocumentPages({
          buffer: Buffer.from(await blob.arrayBuffer()),
          mimeType: doc.mime_type,
          fileName: doc.name,
          cachedExtractedText: doc.extracted_text ?? "",
        });
        pages = extracted.pages;
      }
    } catch {
      if (doc.extracted_text) {
        pages = splitTextIntoPages(doc.extracted_text);
      }
    }
  } else if (doc?.extracted_text) {
    pages = splitTextIntoPages(doc.extracted_text);
  }

  return NextResponse.json({
    ok: true,
    review,
    document: doc
      ? {
          id: doc.id,
          name: doc.name,
          mime_type: doc.mime_type,
          size_bytes: doc.size_bytes,
          matter_id: doc.matter_id,
          category: doc.category,
          created_at: doc.created_at,
        }
      : null,
    pages,
    relatedReviews: (relatedRes.data ?? []) as DocumentReviewRecord[],
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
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

  const check = await verifyReviewOwnershipAndAccess(
    id,
    user.id,
    user.email ?? ""
  );
  if (!check.ok) {
    return NextResponse.json(
      { ok: false, error: check.error },
      { status: check.status }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = patchReviewIssueSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Datos de actualización de incidencia no válidos." },
      { status: 400 }
    );
  }

  const { issueId, status, proposed_correction, accepted_correction } =
    parsed.data;
  const currentIssues: DocumentReviewIssue[] = Array.isArray(check.review.issues)
    ? check.review.issues
    : [];

  let found = false;
  const updatedIssues = currentIssues.map((item) => {
    if (item.id !== issueId) return item;
    found = true;
    return {
      ...item,
      ...(status !== undefined ? { status } : {}),
      ...(proposed_correction !== undefined ? { proposed_correction } : {}),
      ...(accepted_correction !== undefined ? { accepted_correction } : {}),
    };
  });

  if (!found) {
    return NextResponse.json(
      { ok: false, error: "Incidencia no encontrada en esta revisión." },
      { status: 404 }
    );
  }

  const stats = computeReviewStats(updatedIssues);
  const overallStatus = deriveOverallReviewStatus(updatedIssues);

  const { data: updated, error: updateErr } = await supabase
    .from("document_reviews")
    .update({
      issues: updatedIssues,
      stats,
      overall_status: overallStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { ok: false, error: "No se pudo guardar el estado de la incidencia." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    review: updated as DocumentReviewRecord,
  });
}
