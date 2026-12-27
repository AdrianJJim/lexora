import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getCurrentProfile,
  getCurrentUser,
  getUserRole,
} from "@/lib/supabase/auth-cache";
import { getClientUnreadChatsCount } from "@/lib/messages/unread-server";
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
  let lawyerName = "Tu abogado";
  let portalActive = false;

  try {
    const [{ data: firmInfo }, { data: activeClient }] = await Promise.all([
      supabase.rpc("get_client_portal_firm_info"),
      supabase
        .from("clients")
        .select("id")
        .eq("portal_user_id", user.id)
        .eq("portal_enabled", true)
        .maybeSingle(),
    ]);
    if (firmInfo && typeof firmInfo === "object") {
      const info = firmInfo as { firm_name?: string; lawyer_name?: string };
      if (typeof info.firm_name === "string" && info.firm_name) {
        firmName = info.firm_name;
      }
      if (typeof info.lawyer_name === "string" && info.lawyer_name) {
        lawyerName = info.lawyer_name;
      }
    }
    portalActive = Boolean(activeClient);
  } catch {
    // Fallback silencioso
  }

  // Contadores ligeros para badges en la barra lateral (chats sin leer y firmas pendientes)
  let unreadMessagesCount = 0;
  let pendingSignaturesCount = 0;
  try {
    const [unreadChats, pendingSigRes] = await Promise.all([
      getClientUnreadChatsCount(supabase),
      supabase
        .from("signature_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "pendiente"),
    ]);
    unreadMessagesCount = unreadChats;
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
      lawyerName={lawyerName}
      portalActive={portalActive}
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
