import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PortalMatterDetailView } from "@/components/portal/PortalMatterDetailView";
import type {
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Detalle de expediente",
};

export default async function PortalMatterDetailPage({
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

  const [activitiesRes, docsRes, deadlinesRes] = await Promise.all([
    supabase
      .from("matter_activities")
      .select("*")
      .eq("matter_id", id)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .eq("matter_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("id, user_id, matter_id, title, item_type, due_date, grace_date, jurisdiction, calculation_basis, priority, status, completed_at, notes, created_by_ai, visible_to_client, created_at, updated_at")
      .eq("matter_id", id)
      .order("due_date", { ascending: true }),
  ]);

  return (
    <PortalMatterDetailView
      matter={matterData as Matter}
      activities={(activitiesRes.data ?? []) as MatterActivity[]}
      documents={(docsRes.data ?? []) as DocumentRecord[]}
      deadlines={(deadlinesRes.data ?? []) as Deadline[]}
    />
  );
}
