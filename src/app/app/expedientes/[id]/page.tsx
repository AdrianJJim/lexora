import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MatterDetailView } from "@/components/matters/MatterDetailView";
import type {
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ficha de expediente",
};

export default async function ExpedienteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();

  const { data: matterData } = await supabase
    .from("matters")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!matterData) {
    notFound();
  }

  const matter = matterData as Matter;

  const [
    { data: clientData },
    { data: clientsData },
    { data: activitiesData },
    { data: documentsData },
    { data: deadlinesData },
  ] = await Promise.all([
    supabase.from("clients").select("*").eq("id", matter.client_id).maybeSingle(),
    supabase.from("clients").select("id, full_name").order("full_name"),
    supabase
      .from("matter_activities")
      .select("*")
      .eq("matter_id", matter.id)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("*")
      .eq("matter_id", matter.id)
      .order("due_date", { ascending: true }),
  ]);

  return (
    <MatterDetailView
      matter={matter}
      client={(clientData as Client | null) ?? null}
      clients={clientsData ?? []}
      activities={(activitiesData ?? []) as MatterActivity[]}
      documents={(documentsData ?? []) as DocumentRecord[]}
      deadlines={(deadlinesData ?? []) as Deadline[]}
    />
  );
}
