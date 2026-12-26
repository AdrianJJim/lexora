import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PortalInvoicesView } from "@/components/portal/PortalInvoicesView";
import { buildPortalInvoicesAndProvisions } from "@/lib/portal/portal-tools";
import type { Matter, MatterFinanceEntry } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Facturas y provisiones · Portal",
};

export default async function PortalFacturasPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login?tipo=cliente");

  const [{ data: firmInfo }, { data: finData }, { data: mattersData }] =
    await Promise.all([
      supabase.rpc("get_client_portal_firm_info"),
      supabase
        .from("matter_finance_entries")
        .select("*")
        .order("entry_date", { ascending: false }),
      supabase
        .from("matters")
        .select("id, reference_number, title, fee_type, fee_amount"),
    ]);

  const info = (firmInfo ?? {}) as { firm_name?: string };
  const items = buildPortalInvoicesAndProvisions(
    (finData ?? []) as MatterFinanceEntry[],
    (mattersData ?? []) as Matter[]
  );

  return (
    <PortalInvoicesView
      items={items}
      firmName={info.firm_name || "Tu despacho jurídico"}
    />
  );
}
