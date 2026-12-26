import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/auth-cache";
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
  const [supabase, profile] = await Promise.all([
    createServerSupabaseClient(),
    getCurrentProfile(),
  ]);

  const [{ data: docsData }, { data: clientsData }, { data: mattersData }] =
    await Promise.all([
      supabase
        .from("documents")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("clients").select("*").order("full_name"),
      supabase
        .from("matters")
        .select("*")
        .order("created_at", { ascending: false }),
    ]);

  const allClients = (clientsData ?? []) as Array<{
    id: string;
    full_name: string;
    deleted_at?: string | null;
  }>;
  const allMatters = (mattersData ?? []) as Array<{
    id: string;
    reference_number: string;
    title: string;
    client_id: string;
    deleted_at?: string | null;
  }>;

  const clientMap = new Map(allClients.map((c) => [c.id, c.full_name]));
  const matterMap = new Map(
    allMatters.map((m) => [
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
      clients={allClients
        .filter((c) => !c.deleted_at)
        .map((c) => ({ id: c.id, full_name: c.full_name }))}
      matters={allMatters
        .filter((m) => !m.deleted_at)
        .map((m) => ({
          id: m.id,
          reference_number: m.reference_number,
          title: m.title,
          client_id: m.client_id,
        }))}
      firmProfile={
        profile
          ? {
              full_name: profile.full_name,
              firm_name: profile.firm_name,
              bar_number: profile.bar_number,
              bar_association: profile.bar_association,
              firm_city: profile.firm_city,
              letterhead_config: profile.letterhead_config,
            }
          : null
      }
      defaultSort={profile?.default_doc_sort ?? "date_desc"}
    />
  );
}
