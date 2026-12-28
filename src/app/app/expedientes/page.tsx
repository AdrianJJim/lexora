import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import {
  MattersManager,
  type MatterListItem,
} from "@/components/matters/MattersManager";
import {
  evaluatePortfolioHealth,
  type HealthActivityInput,
  type HealthDeadlineInput,
  type HealthDocumentInput,
  type HealthMessageInput,
  type HealthSignatureRequestInput,
  type MatterHealthStatus,
} from "@/lib/legal/matter-health";
import type {
  FirmHoliday,
  Matter,
  MatterCustomFieldDefinition,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Expedientes",
};

export default async function ExpedientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; salud?: string }>;
}) {
  const [resolvedParams, supabase, user, profile] = await Promise.all([
    searchParams,
    createServerSupabaseClient(),
    getCurrentUser(),
    getCurrentProfile(),
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    mattersRes,
    clientsRes,
    customFieldsRes,
    instancesRes,
    docsRes,
    activitiesRes,
    deadlinesRes,
    signaturesRes,
    messagesRes,
    holidaysRes,
  ] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase.from("clients").select("*").order("full_name"),
    supabase
      .from("matter_custom_fields")
      .select("*")
      .order("position", { ascending: true }),
    supabase.from("matter_instances").select("matter_id, court, case_number"),
    supabase
      .from("documents")
      .select("id, user_id, matter_id, name, category, created_at, deleted_at"),
    supabase
      .from("matter_activities")
      .select("id, user_id, matter_id, activity_type, title, occurred_at, created_at")
      .order("occurred_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("*")
      .order("due_date", { ascending: true }),
    supabase
      .from("signature_requests")
      .select("id, user_id, matter_id, title, doc_type, status, created_at, signed_at"),
    supabase
      .from("client_messages")
      .select("id, user_id, matter_id, sender_role, created_at")
      .not("matter_id", "is", null),
    supabase
      .from("firm_holidays")
      .select("id, holiday_date, name, scope")
      .order("holiday_date", { ascending: true }),
  ]);

  const allClients = (clientsRes.data ?? []) as Array<{
    id: string;
    full_name: string;
    deleted_at?: string | null;
  }>;

  const clientMap = new Map(allClients.map((c) => [c.id, c.full_name]));
  const selectableClients = allClients
    .filter((c) => !c.deleted_at)
    .map((c) => ({ id: c.id, full_name: c.full_name }));

  const allDocs = (
    docsRes.error ? [] : ((docsRes.data ?? []) as HealthDocumentInput[])
  ).filter((d) => !d.deleted_at);

  const docsCountByMatter = new Map<string, number>();
  for (const row of allDocs) {
    if (row.matter_id) {
      docsCountByMatter.set(
        row.matter_id,
        (docsCountByMatter.get(row.matter_id) ?? 0) + 1
      );
    }
  }

  const allActivities = activitiesRes.error
    ? []
    : ((activitiesRes.data ?? []) as HealthActivityInput[]);

  const actsCountByMatter = new Map<string, number>();
  for (const row of allActivities) {
    if (row.matter_id) {
      actsCountByMatter.set(
        row.matter_id,
        (actsCountByMatter.get(row.matter_id) ?? 0) + 1
      );
    }
  }

  const archivedCasesByMatter = new Map<string, string>();
  if (!instancesRes.error && instancesRes.data) {
    for (const inst of instancesRes.data as Array<{
      matter_id: string;
      court: string;
      case_number: string;
    }>) {
      archivedCasesByMatter.set(
        inst.matter_id,
        `${archivedCasesByMatter.get(inst.matter_id) ?? ""} ${inst.court} ${
          inst.case_number
        }`
      );
    }
  }

  const rawMatters = (mattersRes.data ?? []) as Matter[];

  const portfolioHealth = evaluatePortfolioHealth({
    ownerUserId: user?.id ?? "",
    matters: rawMatters.filter((m) => !m.deleted_at),
    clientsById: clientMap,
    deadlines: (
      deadlinesRes.error ? [] : ((deadlinesRes.data ?? []) as HealthDeadlineInput[])
    ).filter((d) => !d.deleted_at),
    activities: allActivities,
    documents: allDocs,
    signatureRequests: signaturesRes.error
      ? []
      : ((signaturesRes.data ?? []) as HealthSignatureRequestInput[]),
    messages: messagesRes.error
      ? []
      : ((messagesRes.data ?? []) as HealthMessageInput[]),
    options: {
      todayIso,
      autonomousCommunity: profile?.autonomous_community ?? "",
      firmHolidays: holidaysRes.error
        ? []
        : ((holidaysRes.data ?? []) as Array<
            Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
          >),
    },
  });

  const healthByMatterId = new Map(
    portfolioHealth.items.map((item) => [item.matterId, item])
  );

  const matters: MatterListItem[] = rawMatters.map((m) => {
    const diag = healthByMatterId.get(m.id);
    return {
      ...m,
      client_name: clientMap.get(m.client_id) ?? "Cliente",
      documents_count: docsCountByMatter.get(m.id) ?? 0,
      activities_count: actsCountByMatter.get(m.id) ?? 0,
      archived_cases_search: archivedCasesByMatter.get(m.id) ?? "",
      health_status: diag?.status ?? "neutral",
      health_primary_reason: diag?.primaryReason ?? "",
    };
  });

  const customFieldDefs = customFieldsRes.error
    ? []
    : ((customFieldsRes.data ?? []) as MatterCustomFieldDefinition[]);

  const rawSalud = (resolvedParams.salud ?? "").trim().toLowerCase();
  const initialHealthFilter: "all" | MatterHealthStatus =
    rawSalud === "red" ||
    rawSalud === "yellow" ||
    rawSalud === "green" ||
    rawSalud === "neutral"
      ? rawSalud
      : "all";

  return (
    <MattersManager
      matters={matters}
      clients={selectableClients}
      customFieldDefs={customFieldDefs}
      defaultResponsibleName={profile?.full_name || ""}
      initialQuery={resolvedParams.q ?? ""}
      initialHealthFilter={initialHealthFilter}
    />
  );
}
