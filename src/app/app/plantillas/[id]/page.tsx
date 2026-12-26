import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile } from "@/lib/supabase/auth-cache";
import { getCommonTemplateById } from "@/lib/templates/common-templates";
import { buildAvailableVariables } from "@/lib/templates/variables";
import {
  TemplateDetailView,
  type SimpleMatterOption,
} from "@/components/templates/TemplateDetailView";
import type {
  ClientCustomFieldDefinition,
  DocumentTemplate,
  MatterCustomFieldDefinition,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ficha de plantilla",
};

export default async function PlantillaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id: rawId }, supabase, profile] = await Promise.all([
    params,
    createServerSupabaseClient(),
    getCurrentProfile(),
  ]);

  const decodedId = decodeURIComponent(rawId);
  const isCommon = decodedId.startsWith("common:");

  const [mattersRes, clientsRes, clientFieldsRes, matterFieldsRes] =
    await Promise.all([
      supabase
        .from("matters")
        .select("id, reference_number, title, client_id, deleted_at")
        .order("updated_at", { ascending: false })
        .limit(150),
      supabase.from("clients").select("id, full_name"),
      supabase
        .from("client_custom_fields")
        .select("field_key, label")
        .order("position", { ascending: true }),
      supabase
        .from("matter_custom_fields")
        .select("field_key, label")
        .order("position", { ascending: true }),
    ]);

  const clientMap = new Map(
    ((clientsRes.data ?? []) as Array<{ id: string; full_name: string }>).map(
      (c) => [c.id, c.full_name]
    )
  );

  const matters: SimpleMatterOption[] = (
    (mattersRes.data ?? []) as Array<{
      id: string;
      reference_number: string;
      title: string;
      client_id: string;
      deleted_at?: string | null;
    }>
  )
    .filter((m) => !m.deleted_at)
    .map((m) => ({
      id: m.id,
      reference_number: m.reference_number,
      title: m.title,
      client_name: clientMap.get(m.client_id) ?? "Cliente",
    }));

  const availableVariables = buildAvailableVariables(
    clientFieldsRes.error
      ? []
      : ((clientFieldsRes.data ?? []) as Pick<
          ClientCustomFieldDefinition,
          "field_key" | "label"
        >[]),
    matterFieldsRes.error
      ? []
      : ((matterFieldsRes.data ?? []) as Pick<
          MatterCustomFieldDefinition,
          "field_key" | "label"
        >[])
  );

  const firmProfile = profile
    ? {
        full_name: profile.full_name,
        firm_name: profile.firm_name,
        bar_number: profile.bar_number,
        bar_association: profile.bar_association,
        firm_city: profile.firm_city,
        letterhead_config: profile.letterhead_config,
      }
    : null;

  if (isCommon) {
    const common = getCommonTemplateById(decodedId);
    if (!common) notFound();
    return (
      <TemplateDetailView
        mode="common"
        commonTemplate={common}
        matters={matters}
        availableVariables={availableVariables}
        firmProfile={firmProfile}
      />
    );
  }

  const { data: tplData } = await supabase
    .from("document_templates")
    .select("*")
    .eq("id", decodedId)
    .maybeSingle();

  if (!tplData) {
    notFound();
  }

  return (
    <TemplateDetailView
      mode="firm"
      firmTemplate={tplData as DocumentTemplate}
      matters={matters}
      availableVariables={availableVariables}
      firmProfile={firmProfile}
    />
  );
}
