import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  MattersManager,
  type MatterListItem,
} from "@/components/matters/MattersManager";
import type { Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Expedientes",
};

export default async function ExpedientesPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: mattersData }, { data: clientsData }] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase.from("clients").select("id, full_name").order("full_name"),
  ]);

  const clientMap = new Map(
    (clientsData ?? []).map((c) => [c.id, c.full_name])
  );

  const matters: MatterListItem[] = ((mattersData ?? []) as Matter[]).map(
    (m) => ({
      ...m,
      client_name: clientMap.get(m.client_id) ?? "Cliente",
    })
  );

  return <MattersManager matters={matters} clients={clientsData ?? []} />;
}
