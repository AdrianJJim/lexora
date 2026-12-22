import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ProfileSettings } from "@/components/profile/ProfileSettings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi perfil",
};

export default async function PerfilPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("first_name, last_name, full_name, firm_name, bar_number, avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  const fallbackFull =
    profile?.full_name ||
    (typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : user.email?.split("@")[0] ?? "");

  const parts = fallbackFull.trim().split(/\s+/);
  const firstName =
    profile?.first_name ||
    (typeof user.user_metadata?.first_name === "string"
      ? user.user_metadata.first_name
      : parts[0] ?? "");
  const lastName =
    profile?.last_name ||
    (typeof user.user_metadata?.last_name === "string"
      ? user.user_metadata.last_name
      : parts.slice(1).join(" "));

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

  const providers = Array.isArray(user.app_metadata?.providers)
    ? (user.app_metadata.providers as string[])
    : [user.app_metadata?.provider].filter(Boolean);
  const hasPasswordAuth =
    providers.length === 0 || providers.includes("email");

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Mi perfil
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Gestiona tu foto, tu información profesional y la seguridad de tu cuenta.
        </p>
      </div>

      <ProfileSettings
        userId={user.id}
        email={user.email ?? ""}
        hasPasswordAuth={hasPasswordAuth}
        initialFirstName={firstName}
        initialLastName={lastName}
        initialFirmName={firmName}
        initialBarNumber={profile?.bar_number ?? ""}
        initialAvatarUrl={avatarUrl}
      />
    </div>
  );
}
