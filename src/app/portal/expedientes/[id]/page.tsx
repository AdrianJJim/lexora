import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PortalMatterDetailView } from "@/components/portal/PortalMatterDetailView";
import { buildPortalInvoicesAndProvisions } from "@/lib/portal/portal-tools";
import type {
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  MatterFinanceEntry,
  SignatureRequest,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Detalle del asunto · Portal",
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

  const matter = matterData as Matter;

  let lawyerName = "Tu abogado";
  let firmName = "Tu despacho";
  try {
    const { data: firmInfo } = await supabase.rpc("get_client_portal_firm_info");
    if (firmInfo && typeof firmInfo === "object") {
      const obj = firmInfo as { firm_name?: string; lawyer_name?: string };
      if (obj.firm_name) firmName = obj.firm_name;
      if (obj.lawyer_name) lawyerName = obj.lawyer_name;
    }
  } catch {
    // fallback silencioso
  }

  const [activitiesRes, docsRes, deadlinesRes, finRes, sigRes] =
    await Promise.all([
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
        .select(
          "id, user_id, matter_id, title, item_type, due_date, grace_date, jurisdiction, calculation_basis, priority, status, completed_at, notes, created_by_ai, visible_to_client, created_at, updated_at"
        )
        .eq("matter_id", id)
        .order("due_date", { ascending: true }),
      supabase
        .from("matter_finance_entries")
        .select("*")
        .eq("matter_id", id)
        .order("entry_date", { ascending: false }),
      supabase
        .from("signature_requests")
        .select("*")
        .eq("matter_id", id)
        .order("created_at", { ascending: false }),
    ]);

  const invoices = buildPortalInvoicesAndProvisions(
    (finRes.data ?? []) as MatterFinanceEntry[],
    [matter]
  );

  return (
    <PortalMatterDetailView
      matter={matter}
      firmName={firmName}
      lawyerName={lawyerName}
      activities={(activitiesRes.data ?? []) as MatterActivity[]}
      documents={((docsRes.data ?? []) as DocumentRecord[]).filter(
        (d) => !d.deleted_at
      )}
      deadlines={(deadlinesRes.data ?? []) as Deadline[]}
      invoices={invoices}
      signatures={(sigRes.data ?? []) as SignatureRequest[]}
    />
  );
}
