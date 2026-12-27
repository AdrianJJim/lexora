import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/auth-cache";
import { ACTIVE_MATTER_STATUSES } from "@/lib/crm/constants";
import {
  DeadlinesManager,
  type DeadlineListItem,
} from "@/components/deadlines/DeadlinesManager";
import type {
  Deadline,
  DeadlineReminderConfig,
  FirmHoliday,
  Jurisdiction,
  MatterStatus,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plazos y tareas",
};

export default async function PlazosPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const [resolvedSearch, supabase, profile] = await Promise.all([
    searchParams,
    createServerSupabaseClient(),
    getCurrentProfile(),
  ]);

  const [
    { data: deadlinesData },
    mattersRes,
    { data: clientsData },
    holidaysRes,
  ] = await Promise.all([
    supabase
      .from("deadlines")
      .select("*")
      .order("due_date", { ascending: true }),
    supabase
      .from("matters")
      .select(
        "id, reference_number, title, client_id, jurisdiction, status, responsible_name, deleted_at"
      )
      .order("updated_at", { ascending: false }),
    supabase
      .from("clients")
      .select("id, full_name")
      .order("full_name", { ascending: true }),
    supabase
      .from("firm_holidays")
      .select("*")
      .order("holiday_date", { ascending: true }),
  ]);

  // Fallback seguro si alguna columna nueva de matters no existiera aún
  const mattersRaw = mattersRes.error
    ? (
        (
          await supabase
            .from("matters")
            .select("id, reference_number, title, client_id, jurisdiction, status")
            .order("updated_at", { ascending: false })
        ).data ?? []
      )
    : (mattersRes.data ?? []);

  const clientMap = new Map(
    (clientsData ?? []).map((c) => [c.id as string, c.full_name as string])
  );

  const defaultResponsible = profile?.full_name?.trim() || "Despacho";

  const matterMap = new Map(
    mattersRaw.map((m) => {
      const row = m as {
        id: string;
        reference_number: string;
        title: string;
        client_id: string;
        jurisdiction: Jurisdiction;
        status: MatterStatus;
        responsible_name?: string;
        deleted_at?: string | null;
      };
      return [
        row.id,
        {
          ref: row.reference_number,
          title: row.title,
          clientId: row.client_id,
          clientName: row.client_id ? clientMap.get(row.client_id) : undefined,
          jurisdiction: row.jurisdiction,
          status: row.status,
          responsibleName: row.responsible_name?.trim() || defaultResponsible,
          deletedAt: row.deleted_at ?? null,
        },
      ];
    })
  );

  // Solo expedientes abiertos, en trámite y suspendidos (y no en papelera) para elegir al guardar un plazo
  const activeMatters = mattersRaw
    .filter((m) => {
      const row = m as { status: MatterStatus; deleted_at?: string | null };
      return !row.deleted_at && ACTIVE_MATTER_STATUSES.includes(row.status);
    })
    .map((m) => {
      const row = m as {
        id: string;
        reference_number: string;
        title: string;
        client_id: string;
        jurisdiction: Jurisdiction;
      };
      return {
        id: row.id,
        reference_number: row.reference_number,
        title: row.title,
        client_id: row.client_id,
        jurisdiction: row.jurisdiction,
      };
    });

  const allMattersOptions = mattersRaw
    .filter((m) => !(m as { deleted_at?: string | null }).deleted_at)
    .map((m) => {
      const row = m as {
        id: string;
        reference_number: string;
        title: string;
        client_id: string;
      };
      return {
        id: row.id,
        reference_number: row.reference_number,
        title: row.title,
        client_id: row.client_id,
      };
    });

  const deadlines: DeadlineListItem[] = ((deadlinesData ?? []) as Deadline[]).map(
    (item) => {
      const m = item.matter_id ? matterMap.get(item.matter_id) : undefined;
      return {
        ...item,
        matter_ref: m?.ref,
        matter_title: m?.title,
        matter_jurisdiction: m?.jurisdiction,
        client_id: m?.clientId,
        client_name: m?.clientName,
        responsible_name: m?.responsibleName || defaultResponsible,
      };
    }
  );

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

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <DeadlinesManager
      deadlines={deadlines}
      matters={allMattersOptions}
      activeMatters={activeMatters}
      clients={clientsData ?? []}
      autonomousCommunity={profile?.autonomous_community ?? ""}
      firmHolidays={firmHolidays}
      reminderConfig={reminderConfig}
      initialTab={resolvedSearch.tab}
      todayIso={todayIso}
    />
  );
}
