import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { COMMON_TEMPLATES } from "@/lib/templates/common-templates";
import { buildAvailableVariables } from "@/lib/templates/variables";
import { TemplatesManager } from "@/components/templates/TemplatesManager";
import type {
  ClientCustomFieldDefinition,
  DocumentTemplate,
  MatterCustomFieldDefinition,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Plantillas de escritos",
};

export default async function PlantillasPage() {
  const supabase = await createServerSupabaseClient();

  const [templatesRes, clientFieldsRes, matterFieldsRes] = await Promise.all([
    supabase
      .from("document_templates")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("client_custom_fields")
      .select("field_key, label")
      .order("position", { ascending: true }),
    supabase
      .from("matter_custom_fields")
      .select("field_key, label")
      .order("position", { ascending: true }),
  ]);

  const migrationPending = Boolean(
    templatesRes.error &&
      (templatesRes.error.code === "42P01" ||
        templatesRes.error.code === "PGRST205" ||
        (templatesRes.error.message ?? "")
          .toLowerCase()
          .includes("document_templates"))
  );

  const firmTemplates = templatesRes.error
    ? []
    : ((templatesRes.data ?? []) as DocumentTemplate[]);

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

  return (
    <TemplatesManager
      firmTemplates={firmTemplates}
      commonTemplates={COMMON_TEMPLATES}
      availableVariables={availableVariables}
      migrationPending={migrationPending}
    />
  );
}
