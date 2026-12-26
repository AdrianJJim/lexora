import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PortalConnectorView } from "@/components/portal/PortalConnectorView";
import type { Client } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Conector Claude/ChatGPT · Portal",
};

export default async function PortalConectorPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login?tipo=cliente");

  const [{ data: clientData }, { data: firmInfo }] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("portal_user_id", user.id)
      .eq("portal_enabled", true)
      .maybeSingle(),
    supabase.rpc("get_client_portal_firm_info"),
  ]);

  if (!clientData) redirect("/portal");

  const client = clientData as Client;
  const info = (firmInfo ?? {}) as { firm_name?: string };

  return (
    <PortalConnectorView
      initialToken={client.portal_connector_token ?? null}
      createdAt={client.portal_connector_created_at ?? null}
      firmName={info.firm_name || "Tu despacho jurídico"}
    />
  );
}
