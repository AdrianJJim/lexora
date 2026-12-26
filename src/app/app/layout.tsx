import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getCurrentProfile,
  getCurrentUser,
  getUserRole,
} from "@/lib/supabase/auth-cache";
import { getLawyerUnreadChatsCount } from "@/lib/messages/unread-server";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const role = await getUserRole();
  if (role === "client") {
    redirect("/portal");
  }

  const [profile, supabase] = await Promise.all([
    getCurrentProfile(),
    createServerSupabaseClient(),
  ]);
  const unreadChatsCount = await getLawyerUnreadChatsCount(supabase, user.id);

  const composedName = [profile?.first_name, profile?.last_name]
    .filter(Boolean)
    .join(" ")
    .trim();

  const userName =
    composedName ||
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : user.email?.split("@")[0] ?? "Abogado/a");

  const firmName =
    profile?.firm_name ||
    (typeof user.user_metadata?.firm_name === "string"
      ? user.user_metadata.firm_name
      : "Despacho Jurídico");

  const avatarUrl =
    profile?.avatar_url ||
    (typeof user.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : "");

  const emailVerified = Boolean(user.email_confirmed_at);

  return (
    <AppShell
      userName={userName}
      firmName={firmName}
      userEmail={user.email ?? ""}
      avatarUrl={avatarUrl}
      emailVerified={emailVerified}
      unreadChatsCount={unreadChatsCount}
    >
      {children}
    </AppShell>
  );
}
