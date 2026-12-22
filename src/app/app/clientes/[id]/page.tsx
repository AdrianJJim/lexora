import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ClientDetailView } from "@/components/clients/ClientDetailView";
import type { Client, DocumentRecord, Matter } from "@/types/database";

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

  const [{ data: mattersData }, { data: docsData }] = await Promise.all([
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
  ]);

  return (
    <ClientDetailView
      client={client}
      matters={(mattersData ?? []) as Matter[]}
      documents={(docsData ?? []) as DocumentRecord[]}
    />
  );
}
