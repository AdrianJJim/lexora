import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import {
  ProfileSettings,
  type ProfileSettingsTab,
} from "@/components/profile/ProfileSettings";
import type {
  ClientCustomFieldDefinition,
  DeadlineReminderConfig,
  FirmHoliday,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mi perfil y personalización",
};

export default async function PerfilPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [resolvedSearch, user, supabase] = await Promise.all([
    searchParams,
    getCurrentUser(),
    createServerSupabaseClient(),
  ]);

  if (!user) {
    redirect("/login");
  }

  const [profile, customFieldsRes, holidaysRes] = await Promise.all([
    getCurrentProfile(),
    supabase
      .from("client_custom_fields")
      .select("*")
      .eq("user_id", user.id)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("firm_holidays")
      .select("*")
      .order("holiday_date", { ascending: true }),
  ]);

  const clientCustomFields: ClientCustomFieldDefinition[] = customFieldsRes.error
    ? []
    : ((customFieldsRes.data ?? []) as ClientCustomFieldDefinition[]);

  const firmHolidays: FirmHoliday[] = holidaysRes.error
    ? []
    : ((holidaysRes.data ?? []) as FirmHoliday[]);

  const reminderConfig: DeadlineReminderConfig = {
    morning_digest_enabled:
      profile?.deadline_reminder_config?.morning_digest_enabled ?? true,
    morning_digest_time:
      profile?.deadline_reminder_config?.morning_digest_time ?? "08:30",
    seven_day_alert_enabled:
      profile?.deadline_reminder_config?.seven_day_alert_enabled ?? true,
    overdue_alert_enabled:
      profile?.deadline_reminder_config?.overdue_alert_enabled ?? true,
  };

  const initialTab: ProfileSettingsTab =
    resolvedSearch.tab === "membrete"
      ? "membrete"
      : resolvedSearch.tab === "campos-propios" ||
          resolvedSearch.tab === "campos"
        ? "campos-propios"
        : resolvedSearch.tab === "festivos" ||
            resolvedSearch.tab === "recordatorios"
          ? "festivos"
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
          Gestiona tu foto, datos profesionales, membrete del despacho, campos
          propios, festivos procesales y recordatorios.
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
        initialAutonomousCommunity={profile?.autonomous_community ?? ""}
        initialFirmHolidays={firmHolidays}
        initialReminderConfig={reminderConfig}
        initialAvatarUrl={avatarUrl}
        initialLetterheadConfig={profile?.letterhead_config ?? null}
        initialClientCustomFields={clientCustomFields}
        initialTab={initialTab}
      />
    </div>
  );
}
