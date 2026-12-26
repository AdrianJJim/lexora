import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getCurrentProfile,
  getCurrentUser,
  getUserRole,
} from "@/lib/supabase/auth-cache";
import { PortalShell } from "@/components/portal/PortalShell";

export const dynamic = "force-dynamic";

export default async function ClientPortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    redirect("/login?tipo=cliente");
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?tipo=cliente");
  }

  const role = await getUserRole();
  if (role !== "client") {
    redirect("/app");
  }

  const profile = await getCurrentProfile();
  const supabase = await createServerSupabaseClient();

  let firmName =
    profile?.firm_name ||
    (typeof user.user_metadata?.firm_name === "string"
      ? user.user_metadata.firm_name
      : "Despacho Jurídico");

  try {
    const { data: firmInfo } = await supabase.rpc("get_client_portal_firm_info");
    if (
      firmInfo &&
      typeof (firmInfo as { firm_name?: string }).firm_name === "string"
    ) {
      firmName = (firmInfo as { firm_name: string }).firm_name;
    }
  } catch {
    // Fallback silencioso
  }

  // Contadores ligeros para badges en la barra lateral (mensajes sin leer y firmas pendientes)
  let unreadMessagesCount = 0;
  let pendingSignaturesCount = 0;
  try {
    const [unreadRes, pendingSigRes] = await Promise.all([
      supabase
        .from("client_messages")
        .select("id", { count: "exact", head: true })
        .eq("channel", "portal")
        .eq("sender_role", "lawyer")
        .eq("read_by_client", false),
      supabase
        .from("signature_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pendiente"),
    ]);
    unreadMessagesCount = unreadRes.count ?? 0;
    pendingSignaturesCount = pendingSigRes.count ?? 0;
  } catch {
    // Si 005 o 008 aún no están aplicadas, continuar con 0
  }

  const composedName = [profile?.first_name, profile?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();

  const clientName =
    composedName ||
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : user.email?.split("@")[0] ?? "Cliente");

  const avatarUrl =
    profile?.avatar_url ||
    (typeof user.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : "");

  return (
    <PortalShell
      clientName={clientName}
      firmName={firmName}
      userEmail={user.email ?? ""}
      avatarUrl={avatarUrl}
      emailVerified={Boolean(user.email_confirmed_at)}
      unreadMessagesCount={unreadMessagesCount}
      pendingSignaturesCount={pendingSignaturesCount}
    >
      {children}
    </PortalShell>
  );
}
