import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import { PortalDashboardView } from "@/components/portal/PortalDashboardView";
import type { Client, Deadline, DocumentRecord, Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi portal",
};

export default async function ClientPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ invite_error?: string }>;
}) {
  const resolvedParams = await searchParams;
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?tipo=cliente");
  }

  const profile = await getCurrentProfile();
  const supabase = await createServerSupabaseClient();

  let firmName = profile?.firm_name || "Despacho Jurídico";
  let lawyerName = "Tu abogado";

  try {
    const { data: info } = await supabase.rpc("get_client_portal_firm_info");
    if (info && typeof info === "object") {
      const obj = info as { firm_name?: string; lawyer_name?: string };
      if (obj.firm_name) firmName = obj.firm_name;
      if (obj.lawyer_name) lawyerName = obj.lawyer_name;
    }
  } catch {
    // fallback silencioso
  }

  const [clientRes, mattersRes, docsRes, deadlinesRes] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("portal_user_id", user.id)
      .maybeSingle(),
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("id, user_id, matter_id, title, item_type, due_date, grace_date, jurisdiction, calculation_basis, priority, status, completed_at, notes, created_by_ai, visible_to_client, created_at, updated_at")
      .order("due_date", { ascending: true }),
  ]);

  return (
    <PortalDashboardView
      client={(clientRes.data as Client | null) ?? null}
      firmName={firmName}
      lawyerName={lawyerName}
      matters={(mattersRes.data ?? []) as Matter[]}
      documents={(docsRes.data ?? []) as DocumentRecord[]}
      deadlines={(deadlinesRes.data ?? []) as Deadline[]}
      initialInviteError={resolvedParams.invite_error ?? null}
    />
  );
}
