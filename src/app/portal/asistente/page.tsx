import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isAiConfigured } from "@/lib/ai/gemini";
import { PortalAssistantView } from "@/components/portal/PortalAssistantView";
import type { Client } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lexor · Portal",
};

export default async function PortalAsistentePage() {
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
  const info = (firmInfo ?? {}) as { firm_name?: string; lawyer_name?: string };

  return (
    <PortalAssistantView
      clientName={client.full_name}
      firmName={info.firm_name || "Tu despacho jurídico"}
      lawyerName={info.lawyer_name || "Tu abogado"}
      aiConfigured={isAiConfigured()}
    />
  );
}
