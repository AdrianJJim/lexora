import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ClientsManager,
  type ClientWithCounts,
} from "@/components/clients/ClientsManager";
import type {
  Client,
  ClientCustomFieldDefinition,
  ClientSavedFilter,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Clientes",
};

export default async function ClientesPage() {
  const supabase = await createServerSupabaseClient();

  const [
    clientsRes,
    mattersRes,
    customFieldsRes,
    savedFiltersRes,
    unreadMessagesRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("matters").select("*"),
    supabase
      .from("client_custom_fields")
      .select("*")
      .order("position", { ascending: true }),
    supabase
      .from("client_saved_filters")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("client_messages")
      .select("client_id")
      .eq("read_by_lawyer", false),
  ]);

  const countsByClient = new Map<string, number>();
  for (const row of (mattersRes.data ?? []) as Array<{
    client_id: string;
    deleted_at?: string | null;
  }>) {
    if (row.deleted_at) continue;
    countsByClient.set(
      row.client_id,
      (countsByClient.get(row.client_id) ?? 0) + 1
    );
  }

  const unreadByClient = new Map<string, number>();
  for (const msg of unreadMessagesRes.data ?? []) {
    unreadByClient.set(
      msg.client_id,
      (unreadByClient.get(msg.client_id) ?? 0) + 1
    );
  }

  const clients: ClientWithCounts[] = ((clientsRes.data ?? []) as Client[]).map(
    (client) => ({
      ...client,
      matters_count: countsByClient.get(client.id) ?? 0,
      unread_messages_count: unreadByClient.get(client.id) ?? 0,
    })
  );

  return (
    <ClientsManager
      clients={clients}
      customFieldDefs={
        (customFieldsRes.data ?? []) as ClientCustomFieldDefinition[]
      }
      savedFilters={(savedFiltersRes.data ?? []) as ClientSavedFilter[]}
    />
  );
}
