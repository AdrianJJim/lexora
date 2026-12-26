import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/supabase/auth-cache";
import { ClientMessagesInbox } from "@/components/messages/ClientMessagesInbox";
import type { Client, ClientMessage, Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mensajes de clientes",
};

export default async function LawyerMessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string }>;
}) {
  const resolved = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createServerSupabaseClient();
  const [clientsRes, mattersRes, messagesRes] = await Promise.all([
    supabase
      .from("clients")
      .select("id, full_name, email, portal_enabled, portal_user_id, deleted_at")
      .eq("user_id", user.id)
      .order("full_name", { ascending: true }),
    supabase
      .from("matters")
      .select("id, client_id, reference_number, title, deleted_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("client_messages")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
  ]);

  const clients = ((clientsRes.data ?? []) as Array<Client>).filter(
    (c) => !c.deleted_at
  );
  const matters = ((mattersRes.data ?? []) as Array<Matter>).filter(
    (m) => !m.deleted_at
  );

  return (
    <ClientMessagesInbox
      clients={clients}
      matters={matters}
      messages={(messagesRes.data ?? []) as ClientMessage[]}
      initialClientId={resolved.cliente ?? null}
    />
  );
}
