import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/supabase/auth-cache";
import {
  DocumentReviewerWorkspace,
  type ReviewableDocumentOption,
  type ReviewableMatterOption,
} from "@/components/review/DocumentReviewerWorkspace";
import type {
  Client,
  DocumentRecord,
  DocumentReviewRecord,
  Matter,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Revisor inteligente de escritos",
};

export default async function RevisorEscritosPage({
  searchParams,
}: {
  searchParams: Promise<{
    documentId?: string;
    matterId?: string;
    reviewId?: string;
  }>;
}) {
  const [resolvedParams, supabase, user] = await Promise.all([
    searchParams,
    createServerSupabaseClient(),
    getCurrentUser(),
  ]);

  if (!user) {
    return null;
  }

  const [docsRes, mattersRes, clientsRes, reviewsRes] = await Promise.all([
    supabase
      .from("documents")
      .select(
        "id, name, category, mime_type, size_bytes, matter_id, client_id, folder, created_at, content_hash, extracted_text, deleted_at"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("matters")
      .select(
        "id, reference_number, title, client_id, jurisdiction, court, case_number, procedural_phase, opposing_party, ai_facts, ai_strategy, ai_instructions, deleted_at"
      )
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(150),
    supabase
      .from("clients")
      .select("id, full_name, deleted_at")
      .eq("user_id", user.id)
      .limit(250),
    supabase
      .from("document_reviews")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const clientMap = new Map<string, string>();
  for (const c of (clientsRes.data ?? []) as Array<
    Pick<Client, "id" | "full_name" | "deleted_at">
  >) {
    if (!c.deleted_at) clientMap.set(c.id, c.full_name);
  }

  const documents: ReviewableDocumentOption[] = (
    (docsRes.data ?? []) as Array<
      Pick<
        DocumentRecord,
        | "id"
        | "name"
        | "category"
        | "mime_type"
        | "size_bytes"
        | "matter_id"
        | "client_id"
        | "folder"
        | "created_at"
        | "content_hash"
        | "extracted_text"
        | "deleted_at"
      >
    >
  )
    .filter((d) => !d.deleted_at)
    .map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      mime_type: d.mime_type,
      size_bytes: d.size_bytes,
      matter_id: d.matter_id,
      client_id: d.client_id,
      folder: d.folder,
      created_at: d.created_at,
      content_hash: d.content_hash,
      extracted_text_length: (d.extracted_text ?? "").length,
    }));

  const matters: ReviewableMatterOption[] = (
    (mattersRes.data ?? []) as Array<
      Pick<
        Matter,
        | "id"
        | "reference_number"
        | "title"
        | "client_id"
        | "jurisdiction"
        | "court"
        | "case_number"
        | "procedural_phase"
        | "opposing_party"
        | "ai_facts"
        | "ai_strategy"
        | "ai_instructions"
        | "deleted_at"
      >
    >
  )
    .filter((m) => !m.deleted_at)
    .map((m) => ({
      id: m.id,
      reference_number: m.reference_number,
      title: m.title,
      client_id: m.client_id,
      client_name: clientMap.get(m.client_id) ?? "Cliente",
      jurisdiction: m.jurisdiction,
      court: m.court ?? "",
      case_number: m.case_number ?? "",
      procedural_phase: m.procedural_phase ?? "",
      opposing_party: m.opposing_party ?? "",
      has_memory: Boolean(
        (m.ai_facts ?? "").trim() ||
          (m.ai_strategy ?? "").trim() ||
          (m.ai_instructions ?? "").trim()
      ),
    }));

  const migrationPending = Boolean(
    reviewsRes.error &&
      (reviewsRes.error.code === "42P01" ||
        reviewsRes.error.code === "PGRST205" ||
        (reviewsRes.error.message ?? "")
          .toLowerCase()
          .includes("document_reviews"))
  );

  const initialReviews: DocumentReviewRecord[] = reviewsRes.error
    ? []
    : ((reviewsRes.data ?? []) as DocumentReviewRecord[]);

  return (
    <DocumentReviewerWorkspace
      documents={documents}
      matters={matters}
      initialReviews={initialReviews}
      initialDocumentId={resolvedParams.documentId ?? null}
      initialMatterId={resolvedParams.matterId ?? null}
      initialReviewId={resolvedParams.reviewId ?? null}
      migrationPending={migrationPending}
    />
  );
}
