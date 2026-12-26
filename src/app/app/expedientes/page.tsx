import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/auth-cache";
import {
  MattersManager,
  type MatterListItem,
} from "@/components/matters/MattersManager";
import type { Matter, MatterCustomFieldDefinition } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Expedientes",
};

export default async function ExpedientesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [resolvedParams, supabase, profile] = await Promise.all([
    searchParams,
    createServerSupabaseClient(),
    getCurrentProfile(),
  ]);

  const [
    mattersRes,
    clientsRes,
    customFieldsRes,
    instancesRes,
    docsRes,
    activitiesRes,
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
    supabase.from("documents").select("matter_id"),
    supabase.from("matter_activities").select("matter_id"),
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

  const docsCountByMatter = new Map<string, number>();
  for (const row of docsRes.data ?? []) {
    if (row.matter_id) {
      docsCountByMatter.set(
        row.matter_id,
        (docsCountByMatter.get(row.matter_id) ?? 0) + 1
      );
    }
  }

  const actsCountByMatter = new Map<string, number>();
  for (const row of activitiesRes.data ?? []) {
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

  const matters: MatterListItem[] = ((mattersRes.data ?? []) as Matter[]).map(
    (m) => ({
      ...m,
      client_name: clientMap.get(m.client_id) ?? "Cliente",
      documents_count: docsCountByMatter.get(m.id) ?? 0,
      activities_count: actsCountByMatter.get(m.id) ?? 0,
      archived_cases_search: archivedCasesByMatter.get(m.id) ?? "",
    })
  );

  const customFieldDefs = customFieldsRes.error
    ? []
    : ((customFieldsRes.data ?? []) as MatterCustomFieldDefinition[]);

  return (
    <MattersManager
      matters={matters}
      clients={selectableClients}
      customFieldDefs={customFieldDefs}
      defaultResponsibleName={profile?.full_name || ""}
      initialQuery={resolvedParams.q ?? ""}
    />
  );
}
