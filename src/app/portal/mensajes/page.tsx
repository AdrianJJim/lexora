import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { PortalMessagesView } from "@/components/portal/PortalMessagesView";
import type { Client, ClientMessage, Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hablar con mi abogado · Portal",
};

export default async function PortalMessagesPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?tipo=cliente");
  }

  const [{ data: clientData }, { data: firmInfo }] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("portal_user_id", user.id)
      .eq("portal_enabled", true)
      .maybeSingle(),
    supabase.rpc("get_client_portal_firm_info"),
  ]);

  if (!clientData) {
    redirect("/portal");
  }

  const client = clientData as Client;
  const info = (firmInfo ?? {}) as { firm_name?: string; lawyer_name?: string };

  // Marcar respuestas del abogado como leídas al abrir la conversación
  await supabase.rpc("mark_portal_messages_read_by_client");

  const [mattersRes, messagesRes] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .eq("client_id", client.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("client_messages")
      .select("*")
      .eq("client_id", client.id)
      .eq("channel", "portal")
      .order("created_at", { ascending: true }),
  ]);

  return (
    <PortalMessagesView
      clientName={client.full_name}
      firmName={info.firm_name ?? "Tu despacho jurídico"}
      lawyerName={info.lawyer_name ?? "Tu abogado"}
      matters={(mattersRes.data ?? []) as Matter[]}
      messages={(messagesRes.data ?? []) as ClientMessage[]}
    />
  );
}
