import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DocumentsManager,
  type DocumentListItem,
} from "@/components/documents/DocumentsManager";
import type { DocumentRecord } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentos",
};

export default async function DocumentosPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: docsData }, { data: clientsData }, { data: mattersData }] =
    await Promise.all([
      supabase
        .from("documents")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("clients").select("id, full_name").order("full_name"),
      supabase
        .from("matters")
        .select("id, reference_number, title, client_id")
        .order("created_at", { ascending: false }),
    ]);

  const clientMap = new Map(
    (clientsData ?? []).map((c) => [c.id, c.full_name])
  );
  const matterMap = new Map(
    (mattersData ?? []).map((m) => [
      m.id,
      { ref: m.reference_number, title: m.title },
    ])
  );

  const documents: DocumentListItem[] = ((docsData ?? []) as DocumentRecord[]).map(
    (doc) => ({
      ...doc,
      client_name: doc.client_id ? clientMap.get(doc.client_id) : undefined,
      matter_ref: doc.matter_id ? matterMap.get(doc.matter_id)?.ref : undefined,
      matter_title: doc.matter_id
        ? matterMap.get(doc.matter_id)?.title
        : undefined,
    })
  );

  return (
    <DocumentsManager
      documents={documents}
      clients={clientsData ?? []}
      matters={mattersData ?? []}
    />
  );
}
