import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DeadlinesManager,
  type DeadlineListItem,
} from "@/components/deadlines/DeadlinesManager";
import type { Deadline } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plazos y tareas",
};

export default async function PlazosPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: deadlinesData }, { data: mattersData }] = await Promise.all([
    supabase
      .from("deadlines")
      .select("*")
      .order("due_date", { ascending: true }),
    supabase
      .from("matters")
      .select("id, reference_number, title, client_id")
      .order("updated_at", { ascending: false }),
  ]);

  const matterMap = new Map(
    (mattersData ?? []).map((m) => [
      m.id,
      { ref: m.reference_number, title: m.title },
    ])
  );

  const deadlines: DeadlineListItem[] = ((deadlinesData ?? []) as Deadline[]).map(
    (item) => ({
      ...item,
      matter_ref: item.matter_id ? matterMap.get(item.matter_id)?.ref : undefined,
      matter_title: item.matter_id
        ? matterMap.get(item.matter_id)?.title
        : undefined,
    })
  );

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <DeadlinesManager
      deadlines={deadlines}
      matters={mattersData ?? []}
      todayIso={todayIso}
    />
  );
}
