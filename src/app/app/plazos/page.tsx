import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DeadlinesManager,
  type DeadlineListItem,
} from "@/components/deadlines/DeadlinesManager";
import type { Deadline, Jurisdiction } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plazos y tareas",
};

export default async function PlazosPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: deadlinesData }, { data: mattersData }, { data: clientsData }] =
    await Promise.all([
      supabase
        .from("deadlines")
        .select("*")
        .order("due_date", { ascending: true }),
      supabase
        .from("matters")
        .select("id, reference_number, title, client_id, jurisdiction")
        .order("updated_at", { ascending: false }),
      supabase
        .from("clients")
        .select("id, full_name")
        .order("full_name", { ascending: true }),
    ]);

  const clientMap = new Map(
    (clientsData ?? []).map((c) => [c.id as string, c.full_name as string])
  );

  const matterMap = new Map(
    (mattersData ?? []).map((m) => [
      m.id as string,
      {
        ref: m.reference_number as string,
        title: m.title as string,
        clientId: m.client_id as string,
        clientName: m.client_id ? clientMap.get(m.client_id as string) : undefined,
        jurisdiction: m.jurisdiction as Jurisdiction,
      },
    ])
  );

  const deadlines: DeadlineListItem[] = ((deadlinesData ?? []) as Deadline[]).map(
    (item) => {
      const m = item.matter_id ? matterMap.get(item.matter_id) : undefined;
      return {
        ...item,
        matter_ref: m?.ref,
        matter_title: m?.title,
        matter_jurisdiction: m?.jurisdiction,
        client_id: m?.clientId,
        client_name: m?.clientName,
      };
    }
  );

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <DeadlinesManager
      deadlines={deadlines}
      matters={mattersData ?? []}
      clients={clientsData ?? []}
      todayIso={todayIso}
    />
  );
}
