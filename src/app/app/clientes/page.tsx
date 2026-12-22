import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ClientsManager,
  type ClientWithCounts,
} from "@/components/clients/ClientsManager";
import type { Client } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Clientes",
};

export default async function ClientesPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: clientsData }, { data: mattersData }] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase.from("matters").select("client_id"),
  ]);

  const countsByClient = new Map<string, number>();
  for (const row of mattersData ?? []) {
    countsByClient.set(
      row.client_id,
      (countsByClient.get(row.client_id) ?? 0) + 1
    );
  }

  const clients: ClientWithCounts[] = ((clientsData ?? []) as Client[]).map(
    (client) => ({
      ...client,
      matters_count: countsByClient.get(client.id) ?? 0,
    })
  );

  return <ClientsManager clients={clients} />;
}
