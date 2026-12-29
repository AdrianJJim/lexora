import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ClientDetailView } from "@/components/clients/ClientDetailView";
import type {
  Client,
  ClientCustomFieldDefinition,
  ClientMessage,
  DocumentRecord,
  Matter,
  MatterCustomFieldDefinition,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ficha de cliente",
};

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const { data: clientData } = await supabase
    .from("clients")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!clientData) {
    notFound();
  }

  const client = clientData as Client;

  const [
    mattersRes,
    docsRes,
    messagesRes,
    customFieldsRes,
    matterCustomFieldsRes,
  ] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .eq("client_id", client.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .eq("client_id", client.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("client_messages")
      .select("*")
      .eq("client_id", client.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("client_custom_fields")
      .select("*")
      .order("position", { ascending: true }),
    supabase
      .from("matter_custom_fields")
      .select("*")
      .order("position", { ascending: true }),
  ]);

  return (
    <ClientDetailView
      client={client}
      matters={((mattersRes.data ?? []) as Matter[]).filter(
        (m) => !m.deleted_at
      )}
      documents={((docsRes.data ?? []) as DocumentRecord[]).filter(
        (d) => !d.deleted_at
      )}
      messages={(messagesRes.data ?? []) as ClientMessage[]}
      customFieldDefs={
        (customFieldsRes.data ?? []) as ClientCustomFieldDefinition[]
      }
      matterCustomFieldDefs={
        (matterCustomFieldsRes.data ?? []) as MatterCustomFieldDefinition[]
      }
    />
  );
}
