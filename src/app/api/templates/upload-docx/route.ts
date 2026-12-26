import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  MAX_TEMPLATE_DOCX_BYTES,
  validateAndInspectDocx,
} from "@/lib/templates/docx";
import {
  buildAvailableVariables,
  findUnknownTemplateVariables,
} from "@/lib/templates/variables";
import { sanitizeStorageFileName } from "@/lib/documents/extract-text";
import { TEMPLATE_TYPES } from "@/lib/crm/constants";
import type {
  ClientCustomFieldDefinition,
  DocumentTemplate,
  MatterCustomFieldDefinition,
  TemplateType,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Solo el despacho puede subir plantillas Word." },
        { status: 403 }
      );
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error: "Verifica tu correo electrónico antes de subir plantillas.",
        },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const templateId = String(formData.get("templateId") ?? "").trim();
    const rawName = String(formData.get("name") ?? "").trim();
    const rawType = String(formData.get("templateType") ?? "escrito_tramite").trim();
    const jurisdiction = String(formData.get("jurisdiction") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim().slice(0, 500);

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { ok: false, error: "Selecciona un archivo Word (.docx) válido." },
        { status: 400 }
      );
    }

    if (file.size > MAX_TEMPLATE_DOCX_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: "El archivo supera el máximo permitido de 3,5 MB para plantillas Word.",
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const inspection = validateAndInspectDocx(buffer, file.name);
    if (!inspection.ok) {
      return NextResponse.json(
        { ok: false, error: inspection.error ?? "Archivo .docx no válido." },
        { status: 400 }
      );
    }

    const extractedText = inspection.extractedText ?? "";
    const variables = inspection.variables ?? [];

    // Cargar campos personalizados para avisar solo de variables realmente inexistentes
    const [clientFieldsRes, matterFieldsRes] = await Promise.all([
      supabase
        .from("client_custom_fields")
        .select("field_key, label")
        .eq("user_id", user.id),
      supabase
        .from("matter_custom_fields")
        .select("field_key, label")
        .eq("user_id", user.id),
    ]);
    const availableVars = buildAvailableVariables(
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
    const unknownVariables = findUnknownTemplateVariables(
      extractedText,
      availableVars
    );

    const safeFileName = sanitizeStorageFileName(file.name);
    const storagePath = `${user.id}/templates/${Date.now()}-${crypto
      .randomUUID()
      .slice(0, 8)}-${safeFileName}`;

    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, buffer, {
        contentType: DOCX_MIME,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se pudo guardar el archivo Word en Storage. Verifica que el bucket 'documents' existe.",
        },
        { status: 500 }
      );
    }

    // Modo «Sustituir el Word» sobre una plantilla Word existente
    if (templateId) {
      const { data: existing } = await supabase
        .from("document_templates")
        .select("*")
        .eq("id", templateId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (!existing) {
        await supabase.storage.from("documents").remove([storagePath]);
        return NextResponse.json(
          { ok: false, error: "Plantilla no encontrada." },
          { status: 404 }
        );
      }

      const oldPath = (existing as DocumentTemplate).storage_path;
      const { data: updated, error: updErr } = await supabase
        .from("document_templates")
        .update({
          source_kind: "docx",
          content: extractedText,
          storage_path: storagePath,
          original_filename: file.name,
          size_bytes: buffer.length,
          variables,
        })
        .eq("id", templateId)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (updErr || !updated) {
        await supabase.storage.from("documents").remove([storagePath]);
        return NextResponse.json(
          {
            ok: false,
            error: "No se pudo actualizar el archivo Word de la plantilla.",
          },
          { status: 500 }
        );
      }

      if (oldPath && oldPath !== storagePath) {
        await supabase.storage.from("documents").remove([oldPath]);
      }

      return NextResponse.json({
        ok: true,
        template: updated as DocumentTemplate,
        variables,
        unknownVariables,
      });
    }

    // Modo creación de nueva plantilla Word
    const templateType: TemplateType = TEMPLATE_TYPES.includes(
      rawType as TemplateType
    )
      ? (rawType as TemplateType)
      : "escrito_tramite";
    const displayName =
      rawName || file.name.replace(/\.docx$/i, "").trim() || "Plantilla Word";

    const { data: inserted, error: insErr } = await supabase
      .from("document_templates")
      .insert({
        user_id: user.id,
        name: displayName.slice(0, 160),
        template_type: templateType,
        jurisdiction,
        description,
        source_kind: "docx",
        content: extractedText,
        storage_path: storagePath,
        original_filename: file.name,
        size_bytes: buffer.length,
        variables,
      })
      .select("*")
      .single();

    if (insErr || !inserted) {
      await supabase.storage.from("documents").remove([storagePath]);
      const msg = (insErr?.message ?? "").toLowerCase();
      return NextResponse.json(
        {
          ok: false,
          error:
            insErr?.code === "42P01" ||
            insErr?.code === "PGRST205" ||
            msg.includes("document_templates")
              ? "Falta aplicar la migración 009_templates_and_letterhead.sql en Supabase."
              : "No se pudo registrar la plantilla Word en la base de datos.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      template: inserted as DocumentTemplate,
      variables,
      unknownVariables,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al procesar el archivo Word." },
      { status: 500 }
    );
  }
}
