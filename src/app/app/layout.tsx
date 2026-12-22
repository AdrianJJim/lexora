import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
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

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, firm_name")
    .eq("id", user.id)
    .maybeSingle();

  const userName =
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : user.email?.split("@")[0] ?? "Abogado/a");

  const firmName =
    profile?.firm_name ||
    (typeof user.user_metadata?.firm_name === "string"
      ? user.user_metadata.firm_name
      : "Despacho Jurídico");

  return (
    <AppShell
      userName={userName}
      firmName={firmName}
      userEmail={user.email ?? ""}
    >
      {children}
    </AppShell>
  );
}
