import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PortalDocumentsView,
  type PortalDocItem,
} from "@/components/portal/PortalDocumentsView";
import type { DocumentRecord, Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentos compartidos",
};

export default async function PortalDocumentosPage() {
  const supabase = await createServerSupabaseClient();

  const [docsRes, mattersRes] = await Promise.all([
    supabase
      .from("documents")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("matters")
      .select("id, reference_number, title")
      .order("updated_at", { ascending: false }),
  ]);

  const matters = (mattersRes.data ?? []) as Pick<
    Matter,
    "id" | "reference_number" | "title"
  >[];
  const matterMap = new Map(matters.map((m) => [m.id, m]));

  const items: PortalDocItem[] = ((docsRes.data ?? []) as DocumentRecord[])
    .filter((doc) => !doc.deleted_at)
    .map((doc) => {
      const m = doc.matter_id ? matterMap.get(doc.matter_id) : undefined;
      return {
        ...doc,
        matter_ref: m?.reference_number,
        matter_title: m?.title,
      };
    }
  );

  return <PortalDocumentsView documents={items} />;
}
