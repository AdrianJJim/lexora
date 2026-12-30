import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import { ProfileSettings } from "@/components/profile/ProfileSettings";
import { PortalDeleteAccessCard } from "@/components/portal/PortalDeleteAccessCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi perfil · Portal",
};

export default async function PortalPerfilPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?tipo=cliente");
  }

  const [profile, supabase] = await Promise.all([
    getCurrentProfile(),
    createServerSupabaseClient(),
  ]);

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

  let firmName =
    profile?.firm_name ||
    (typeof user.user_metadata?.firm_name === "string"
      ? user.user_metadata.firm_name
      : "Despacho Jurídico");

  try {
    const { data: firmInfo } = await supabase.rpc(
      "get_client_portal_firm_info"
    );
    if (firmInfo && typeof firmInfo === "object") {
      const info = firmInfo as { firm_name?: string };
      if (typeof info.firm_name === "string" && info.firm_name.trim()) {
        firmName = info.firm_name.trim();
      }
    }
  } catch {
    // Fallback silencioso
  }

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
          Actualiza tu foto de perfil, tus datos personales, tu contraseña o
          gestiona tu acceso al portal.
        </p>
      </div>

      <ProfileSettings
        userId={user.id}
        email={user.email ?? ""}
        hasPasswordAuth={hasPasswordAuth}
        initialFirstName={firstName}
        initialLastName={lastName}
        initialFirmName={firmName}
        initialBarNumber=""
        initialAvatarUrl={avatarUrl}
        portalMode={true}
      />

      <PortalDeleteAccessCard firmName={firmName} />
    </div>
  );
}
