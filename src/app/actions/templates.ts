"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import type {
  DocumentTemplate,
  Jurisdiction,
  LetterheadConfig,
  TemplateType,
} from "@/types/database";
import { getCommonTemplateById } from "@/lib/templates/common-templates";
import { extractTemplateVariables } from "@/lib/templates/variables";
import {
  normalizeLetterheadConfig,
  TEMPLATE_TYPES,
} from "@/lib/crm/constants";

const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Pon un nombre a la plantilla (mínimo 2 caracteres).")
    .max(160, "El nombre de la plantilla es demasiado largo."),
  templateType: z.enum(TEMPLATE_TYPES as [TemplateType, ...TemplateType[]]),
  jurisdiction: z.string().trim().max(40).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
  content: z.string().max(150_000).optional().default(""),
});

export interface TemplateActionResult {
  ok: boolean;
  error?: string;
  id?: string;
  template?: DocumentTemplate;
  message?: string;
}

async function requireLawyerSession() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "Tu sesión ha expirado." };
  }

  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return {
      ok: false as const,
      error: "Solo los abogados del despacho pueden gestionar plantillas.",
    };
  }

  if (!user.email_confirmed_at) {
    return {
      ok: false as const,
      error: "Verifica tu correo electrónico para crear o modificar plantillas.",
    };
  }

  return { ok: true as const, supabase, user };
}

function mapTemplateDbError(err: { code?: string; message?: string } | null): string {
  if (!err) return "No se pudo completar la operación.";
  const msg = (err.message ?? "").toLowerCase();
  if (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    msg.includes("document_templates")
  ) {
    return "Falta aplicar la migración 009_templates_and_letterhead.sql en Supabase (SQL Editor).";
  }
  return "No se pudo guardar la plantilla en la base de datos.";
}

export async function createTextTemplateAction(input: {
  name: string;
  templateType: TemplateType;
  jurisdiction?: Jurisdiction | "";
  description?: string;
  content: string;
}): Promise<TemplateActionResult> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos de la plantilla.",
    };
  }

  if (parsed.data.content.trim().length < 10) {
    return {
      ok: false,
      error: "Escribe el texto de la plantilla (al menos 10 caracteres).",
    };
  }

  const variables = extractTemplateVariables(parsed.data.content);

  const { data, error } = await session.supabase
    .from("document_templates")
    .insert({
      user_id: session.user.id,
      name: parsed.data.name,
      template_type: parsed.data.templateType,
      jurisdiction: parsed.data.jurisdiction,
      description: parsed.data.description,
      source_kind: "text",
      content: parsed.data.content,
      variables,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, error: mapTemplateDbError(error) };
  }

  revalidatePath("/app/plantillas");
  return {
    ok: true,
    id: data.id,
    template: data as DocumentTemplate,
    message: "Plantilla creada como «Propia del despacho».",
  };
}

export async function updateTemplateAction(
  templateId: string,
  input: {
    name: string;
    templateType: TemplateType;
    jurisdiction?: Jurisdiction | "";
    description?: string;
    content?: string;
  }
): Promise<TemplateActionResult> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos de la plantilla.",
    };
  }

  const { data: existing } = await session.supabase
    .from("document_templates")
    .select("*")
    .eq("id", templateId)
    .eq("user_id", session.user.id)
    .maybeSingle();

  if (!existing) {
    return { ok: false, error: "Plantilla no encontrada." };
  }

  const current = existing as DocumentTemplate;
  const updatePayload: Record<string, unknown> = {
    name: parsed.data.name,
    template_type: parsed.data.templateType,
    jurisdiction: parsed.data.jurisdiction,
    description: parsed.data.description,
  };

  // En plantillas de texto también actualizamos contenido y variables; en Word solo metadatos
  if (current.source_kind === "text") {
    if (parsed.data.content.trim().length < 10) {
      return {
        ok: false,
        error: "El texto de la plantilla no puede quedar vacío.",
      };
    }
    updatePayload.content = parsed.data.content;
    updatePayload.variables = extractTemplateVariables(parsed.data.content);
  }

  const { data, error } = await session.supabase
    .from("document_templates")
    .update(updatePayload)
    .eq("id", templateId)
    .eq("user_id", session.user.id)
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, error: mapTemplateDbError(error) };
  }

  revalidatePath("/app/plantillas");
  revalidatePath(`/app/plantillas/${templateId}`);
  return {
    ok: true,
    id: data.id,
    template: data as DocumentTemplate,
    message: "Cambios guardados. Los escritos ya generados no se ven afectados.",
  };
}

export async function duplicateCommonTemplateAction(
  commonId: string
): Promise<TemplateActionResult> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const common = getCommonTemplateById(commonId);
  if (!common) {
    return { ok: false, error: "Modelo común no encontrado." };
  }

  const { data, error } = await session.supabase
    .from("document_templates")
    .insert({
      user_id: session.user.id,
      name: common.name,
      template_type: common.template_type,
      jurisdiction: common.jurisdiction,
      description: common.description,
      source_kind: "text",
      content: common.content,
      variables: common.variables,
      base_common_key: common.key,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { ok: false, error: mapTemplateDbError(error) };
  }

  revalidatePath("/app/plantillas");
  return {
    ok: true,
    id: data.id,
    template: data as DocumentTemplate,
    message:
      "Copia creada en «De tu despacho». A partir de ahora se usará la tuya en lugar de la común.",
  };
}

export async function archiveTemplateAction(
  templateId: string
): Promise<TemplateActionResult> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const { error } = await session.supabase
    .from("document_templates")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", templateId)
    .eq("user_id", session.user.id);

  if (error) {
    return { ok: false, error: mapTemplateDbError(error) };
  }

  revalidatePath("/app/plantillas");
  revalidatePath(`/app/plantillas/${templateId}`);
  return {
    ok: true,
    id: templateId,
    message: "Plantilla archivada. Puedes recuperarla en cualquier momento.",
  };
}

export async function restoreTemplateAction(
  templateId: string
): Promise<TemplateActionResult> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const { error } = await session.supabase
    .from("document_templates")
    .update({ archived_at: null })
    .eq("id", templateId)
    .eq("user_id", session.user.id);

  if (error) {
    return { ok: false, error: mapTemplateDbError(error) };
  }

  revalidatePath("/app/plantillas");
  revalidatePath(`/app/plantillas/${templateId}`);
  return {
    ok: true,
    id: templateId,
    message: "Plantilla recuperada en «De tu despacho».",
  };
}

export async function updateLetterheadConfigAction(input: {
  letterhead: Partial<LetterheadConfig>;
  barAssociation?: string;
  firmCity?: string;
}): Promise<{ ok: boolean; error?: string; message?: string }> {
  const session = await requireLawyerSession();
  if (!session.ok) return { ok: false, error: session.error };

  const normalized = normalizeLetterheadConfig(input.letterhead);
  const payload: Record<string, unknown> = {
    letterhead_config: normalized,
  };
  if (typeof input.barAssociation === "string") {
    payload.bar_association = input.barAssociation.trim().slice(0, 120);
  }
  if (typeof input.firmCity === "string") {
    payload.firm_city = input.firmCity.trim().slice(0, 80);
  }

  const { error } = await session.supabase
    .from("profiles")
    .update(payload)
    .eq("id", session.user.id);

  if (error) {
    const msg = (error.message ?? "").toLowerCase();
    if (error.code === "42703" || msg.includes("letterhead_config")) {
      return {
        ok: false,
        error:
          "Falta ejecutar la migración 009_templates_and_letterhead.sql en Supabase para guardar el membrete.",
      };
    }
    return { ok: false, error: "No se pudo guardar el membrete del despacho." };
  }

  revalidatePath("/app/perfil");
  revalidatePath("/app/plantillas");
  revalidatePath("/app/documentos");
  return {
    ok: true,
    message:
      "Membrete del despacho guardado. Se aplicará a todos los escritos que generes a partir de ahora.",
  };
}
