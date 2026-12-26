import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import { PortalDashboardView } from "@/components/portal/PortalDashboardView";
import { buildPortalInvoicesAndProvisions } from "@/lib/portal/portal-tools";
import type {
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterFinanceEntry,
  SignatureRequest,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mis asuntos · Portal del cliente",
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

  const [clientRes, mattersRes, docsRes, deadlinesRes, sigRes, finRes] =
    await Promise.all([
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
        .select(
          "id, user_id, matter_id, title, item_type, due_date, grace_date, jurisdiction, calculation_basis, priority, status, completed_at, notes, created_by_ai, visible_to_client, created_at, updated_at"
        )
        .order("due_date", { ascending: true }),
      supabase
        .from("signature_requests")
        .select("*")
        .eq("status", "pendiente")
        .order("created_at", { ascending: false }),
      supabase
        .from("matter_finance_entries")
        .select("*")
        .order("entry_date", { ascending: false }),
    ]);

  const matters = ((mattersRes.data ?? []) as Matter[]).filter(
    (m) => !m.deleted_at
  );
  const documents = ((docsRes.data ?? []) as DocumentRecord[]).filter(
    (d) => !d.deleted_at
  );
  const pendingSignatures = (sigRes.data ?? []) as SignatureRequest[];
  const invoices = buildPortalInvoicesAndProvisions(
    (finRes.data ?? []) as MatterFinanceEntry[],
    matters
  );
  const pendingInvoicesCount = invoices.filter(
    (inv) => inv.status === "emitida"
  ).length;

  return (
    <PortalDashboardView
      client={(clientRes.data as Client | null) ?? null}
      firmName={firmName}
      lawyerName={lawyerName}
      matters={matters}
      documents={documents}
      deadlines={(deadlinesRes.data ?? []) as Deadline[]}
      pendingSignatures={pendingSignatures}
      pendingInvoicesCount={pendingInvoicesCount}
      initialInviteError={resolvedParams.invite_error ?? null}
    />
  );
}
