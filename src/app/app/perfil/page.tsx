import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  ProfileSettings,
  type ProfileSettingsTab,
} from "@/components/profile/ProfileSettings";
import type { ClientCustomFieldDefinition } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi perfil y personalización",
};

export default async function PerfilPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [resolvedSearch, user] = await Promise.all([
    searchParams,
    getCurrentUser(),
  ]);

  if (!user) {
    redirect("/login");
  }

  const [profile, supabase] = await Promise.all([
    getCurrentProfile(),
    createServerSupabaseClient(),
  ]);

  const customFieldsRes = await supabase
    .from("client_custom_fields")
    .select("*")
    .eq("user_id", user.id)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const clientCustomFields: ClientCustomFieldDefinition[] = customFieldsRes.error
    ? []
    : ((customFieldsRes.data ?? []) as ClientCustomFieldDefinition[]);

  const initialTab: ProfileSettingsTab =
    resolvedSearch.tab === "membrete"
      ? "membrete"
      : resolvedSearch.tab === "campos-propios" ||
          resolvedSearch.tab === "campos"
        ? "campos-propios"
        : "perfil";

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
          Mi perfil y personalización
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Gestiona tu foto, tus datos profesionales, el membrete del despacho,
          los campos propios de clientes y la seguridad de tu cuenta.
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
        initialBarAssociation={profile?.bar_association ?? ""}
        initialFirmCity={profile?.firm_city ?? ""}
        initialAvatarUrl={avatarUrl}
        initialLetterheadConfig={profile?.letterhead_config ?? null}
        initialClientCustomFields={clientCustomFields}
        initialTab={initialTab}
      />
    </div>
  );
}
