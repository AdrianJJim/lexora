import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Client,
  ClientCustomFieldDefinition,
  DocumentCategory,
  DocumentFolder,
  DocumentRecord,
  DocumentTemplate,
  Matter,
  MatterCustomFieldDefinition,
  Profile,
  TemplateType,
} from "@/types/database";
import { getCommonTemplateById } from "@/lib/templates/common-templates";
import {
  renderTemplateText,
  type TemplateRenderContext,
} from "@/lib/templates/variables";
import { buildDocxFromText, fillDocxTemplate } from "@/lib/templates/docx";
import {
  computeSha256Hex,
  sanitizeStorageFileName,
} from "@/lib/documents/extract-text";

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function mapTemplateTypeToDocCategory(type: TemplateType): DocumentCategory {
  switch (type) {
    case "hoja_encargo":
      return "hoja_encargo";
    case "contrato":
      return "contrato";
    default:
      return "escrito";
  }
}

export async function loadMatterTemplateContext(
  supabase: SupabaseClient,
  userId: string,
  matterId: string,
  extraText = ""
): Promise<
  | { ok: true; ctx: TemplateRenderContext; fullProfile: Profile | null }
  | { ok: false; error: string }
> {
  const [matterRes, profileRes, clientFieldsRes, matterFieldsRes] =
    await Promise.all([
      supabase
        .from("matters")
        .select("*")
        .eq("id", matterId)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase
        .from("client_custom_fields")
        .select("field_key, label")
        .eq("user_id", userId),
      supabase
        .from("matter_custom_fields")
        .select("field_key, label")
        .eq("user_id", userId),
    ]);

  const matter = matterRes.data as Matter | null;
  if (!matter) {
    return { ok: false, error: "Expediente no encontrado." };
  }

  const { data: clientData } = await supabase
    .from("clients")
    .select("*")
    .eq("id", matter.client_id)
    .maybeSingle();

  const fullProfile = (profileRes.data as Profile | null) ?? null;

  return {
    ok: true,
    fullProfile,
    ctx: {
      matter,
      client: (clientData as Client | null) ?? null,
      profile: fullProfile,
      clientCustomFields: clientFieldsRes.error
        ? []
        : ((clientFieldsRes.data ?? []) as Pick<
            ClientCustomFieldDefinition,
            "field_key" | "label"
          >[]),
      matterCustomFields: matterFieldsRes.error
        ? []
        : ((matterFieldsRes.data ?? []) as Pick<
            MatterCustomFieldDefinition,
            "field_key" | "label"
          >[]),
      extraText,
    },
  };
}

export async function resolveTemplateSource(
  supabase: SupabaseClient,
  userId: string,
  templateId: string
): Promise<
  | {
      ok: true;
      template: {
        id: string;
        name: string;
        template_type: TemplateType;
        source_kind: "text" | "docx";
        content: string;
        storage_path: string;
      };
    }
  | { ok: false; error: string }
> {
  if (templateId.startsWith("common:")) {
    const common = getCommonTemplateById(templateId);
    if (!common) {
      return { ok: false, error: "Plantilla común no encontrada." };
    }
    return {
      ok: true,
      template: {
        id: common.id,
        name: common.name,
        template_type: common.template_type,
        source_kind: "text",
        content: common.content,
        storage_path: "",
      },
    };
  }

  const { data, error } = await supabase
    .from("document_templates")
    .select("*")
    .eq("id", templateId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "Plantilla no encontrada." };
  }

  const tpl = data as DocumentTemplate;
  return {
    ok: true,
    template: {
      id: tpl.id,
      name: tpl.name,
      template_type: tpl.template_type,
      source_kind: tpl.source_kind,
      content: tpl.content,
      storage_path: tpl.storage_path,
    },
  };
}

export interface PreviewTemplateResult {
  ok: boolean;
  error?: string;
  templateName?: string;
  sourceKind?: "text" | "docx";
  renderedText?: string;
  missingTokens?: string[];
  missingCount?: number;
  unknownVariables?: string[];
}

export async function previewTemplateForMatter(params: {
  supabase: SupabaseClient;
  userId: string;
  templateId: string;
  matterId: string;
  extraText?: string;
}): Promise<PreviewTemplateResult> {
  const [tplRes, ctxRes] = await Promise.all([
    resolveTemplateSource(params.supabase, params.userId, params.templateId),
    loadMatterTemplateContext(
      params.supabase,
      params.userId,
      params.matterId,
      params.extraText ?? ""
    ),
  ]);

  if (!tplRes.ok) return { ok: false, error: tplRes.error };
  if (!ctxRes.ok) return { ok: false, error: ctxRes.error };

  const { template } = tplRes;
  const { ctx } = ctxRes;

  if (template.source_kind === "docx" && template.storage_path) {
    const { data: blob, error: dlErr } = await params.supabase.storage
      .from("documents")
      .download(template.storage_path);
    if (!dlErr && blob) {
      const buf = Buffer.from(await blob.arrayBuffer());
      const filled = fillDocxTemplate(buf, ctx);
      return {
        ok: true,
        templateName: template.name,
        sourceKind: "docx",
        renderedText: filled.extractedText,
        missingTokens: filled.missingTokens,
        missingCount: filled.missingCount,
        unknownVariables: [],
      };
    }
  }

  const rendered = renderTemplateText(template.content, ctx);
  return {
    ok: true,
    templateName: template.name,
    sourceKind: template.source_kind,
    renderedText: rendered.renderedText,
    missingTokens: rendered.missingTokens,
    missingCount: rendered.missingCount,
    unknownVariables: rendered.unknownVariables,
  };
}

export interface GenerateDocumentResult {
  ok: boolean;
  error?: string;
  document?: DocumentRecord;
  renderedText?: string;
  missingTokens?: string[];
  missingCount?: number;
  templateName?: string;
  sourceKind?: "text" | "docx";
}

/**
 * Genera un escrito real en Word (.docx) en un expediente (desde plantilla de texto,
 * plantilla Word .docx o texto redactado por IA), lo guarda en Documentos como «Interno»
 * y anota automáticamente la generación en la bitácora del expediente.
 */
export async function generateAndSaveMatterDocument(params: {
  supabase: SupabaseClient;
  userId: string;
  matterId: string;
  templateId?: string;
  customTitle?: string;
  rawContent?: string;
  extraText?: string;
  templateTypeOverride?: TemplateType;
  createdByAi?: boolean;
}): Promise<GenerateDocumentResult> {
  const ctxRes = await loadMatterTemplateContext(
    params.supabase,
    params.userId,
    params.matterId,
    params.extraText ?? ""
  );
  if (!ctxRes.ok) return { ok: false, error: ctxRes.error };

  const { ctx, fullProfile } = ctxRes;
  const { matter } = ctx;

  let docTitle = params.customTitle?.trim() || "";
  let templateType: TemplateType =
    params.templateTypeOverride ?? "escrito_tramite";
  let sourceKind: "text" | "docx" = "text";
  let docxBuffer: Buffer;
  let renderedText = "";
  let missingTokens: string[] = [];
  let missingCount = 0;
  let templateNameUsed = "";

  if (params.templateId) {
    const tplRes = await resolveTemplateSource(
      params.supabase,
      params.userId,
      params.templateId
    );
    if (!tplRes.ok) return { ok: false, error: tplRes.error };
    const { template } = tplRes;
    templateNameUsed = template.name;
    templateType = template.template_type;
    sourceKind = template.source_kind;
    if (!docTitle) {
      docTitle = `${template.name} — ${matter.reference_number}`;
    }

    if (template.source_kind === "docx" && template.storage_path) {
      const { data: blob, error: dlErr } = await params.supabase.storage
        .from("documents")
        .download(template.storage_path);

      if (dlErr || !blob) {
        return {
          ok: false,
          error:
            "No se pudo descargar el archivo Word original de esta plantilla.",
        };
      }

      const rawBuf = Buffer.from(await blob.arrayBuffer());
      const filled = fillDocxTemplate(rawBuf, ctx);
      docxBuffer = filled.buffer;
      renderedText = filled.extractedText;
      missingTokens = filled.missingTokens;
      missingCount = filled.missingCount;
    } else {
      const rendered = renderTemplateText(template.content, ctx);
      renderedText = rendered.renderedText;
      missingTokens = rendered.missingTokens;
      missingCount = rendered.missingCount;
      docxBuffer = await buildDocxFromText({
        title: docTitle,
        bodyText: renderedText,
        firmProfile: fullProfile,
      });
    }
  } else if (params.rawContent && params.rawContent.trim().length > 0) {
    renderedText = params.rawContent.trim();
    if (!docTitle) {
      docTitle = `Escrito borrador — ${matter.reference_number}`;
    }
    const matches = renderedText.match(/\[COMPLETAR(?::[^\]]*)?\]/g) ?? [];
    missingTokens = matches;
    missingCount = matches.length;
    docxBuffer = await buildDocxFromText({
      title: docTitle,
      bodyText: renderedText,
      firmProfile: fullProfile,
    });
  } else {
    return {
      ok: false,
      error: "Debes seleccionar una plantilla o proporcionar el texto del escrito.",
    };
  }

  const displayName = docTitle.toLowerCase().endsWith(".docx")
    ? docTitle
    : `${docTitle}.docx`;
  const safeFile = sanitizeStorageFileName(displayName);
  const storagePath = `${params.userId}/generated/${Date.now()}-${crypto
    .randomUUID()
    .slice(0, 8)}-${safeFile}`;

  const { error: uploadError } = await params.supabase.storage
    .from("documents")
    .upload(storagePath, docxBuffer, {
      contentType: DOCX_MIME,
      upsert: false,
    });

  if (uploadError) {
    return {
      ok: false,
      error:
        "No se pudo guardar el borrador en Storage. Verifica el bucket 'documents'.",
    };
  }

  // Localizar carpeta "Escritos" dentro del expediente si el usuario tiene carpetas creadas
  let folderName = "Escritos";
  let folderId: string | null = null;
  const { data: foldersData } = await params.supabase
    .from("document_folders")
    .select("*")
    .eq("matter_id", matter.id)
    .eq("user_id", params.userId);

  if (foldersData && foldersData.length > 0) {
    const folders = foldersData as DocumentFolder[];
    const escritosFolder = folders.find((f) =>
      f.name.toLowerCase().includes("escrito")
    );
    if (escritosFolder) {
      folderId = escritosFolder.id;
      folderName = escritosFolder.name;
    }
  }

  const contentHash = computeSha256Hex(docxBuffer);
  const category = mapTemplateTypeToDocCategory(templateType);

  const baseInsert = {
    user_id: params.userId,
    client_id: matter.client_id,
    matter_id: matter.id,
    name: displayName,
    category,
    storage_path: storagePath,
    mime_type: DOCX_MIME,
    size_bytes: docxBuffer.length,
    extracted_text: renderedText.slice(0, 120_000),
    shared_with_client: false, // Siempre se guarda como «Interno»
  };

  let { data: insertedDoc, error: dbErr } = await params.supabase
    .from("documents")
    .insert({
      ...baseInsert,
      folder: folderName,
      folder_id: folderId,
      content_hash: contentHash,
      is_duplicate: false,
    })
    .select("*")
    .single();

  if (
    dbErr &&
    (dbErr.code === "42703" ||
      dbErr.code === "PGRST204" ||
      (dbErr.message ?? "").toLowerCase().includes("column"))
  ) {
    const retry = await params.supabase
      .from("documents")
      .insert(baseInsert)
      .select("*")
      .single();
    insertedDoc = retry.data;
    dbErr = retry.error;
  }

  if (dbErr || !insertedDoc) {
    await params.supabase.storage.from("documents").remove([storagePath]);
    return {
      ok: false,
      error: "No se pudo registrar el escrito generado en Documentos.",
    };
  }

  // Anotar automáticamente en la bitácora del expediente (interna)
  const activityBody = [
    templateNameUsed
      ? `Generado borrador en Word (.docx) desde la plantilla «${templateNameUsed}» (${
          sourceKind === "docx" ? "Word del despacho" : "con membrete del despacho"
        }).`
      : "Generado borrador en Word (.docx) con el membrete del despacho.",
    `Guardado en Documentos como «Interno»: ${displayName}.`,
    missingCount > 0
      ? `Pendiente de revisar: ${missingCount} dato(s) marcado(s) como [COMPLETAR: …].`
      : "Todos los campos de la plantilla se han completado con los datos del expediente.",
  ].join("\n");

  const actBase = {
    user_id: params.userId,
    matter_id: matter.id,
    activity_type: "escrito",
    title: `Borrador generado: ${docTitle.replace(/\.docx$/i, "")}`,
    body: activityBody,
    created_by_ai: Boolean(params.createdByAi),
    occurred_at: new Date().toISOString(),
  };

  const actRes = await params.supabase.from("matter_activities").insert({
    ...actBase,
    visible_to_client: false,
  });
  if (actRes.error) {
    await params.supabase.from("matter_activities").insert(actBase);
  }

  await params.supabase
    .from("matters")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", matter.id)
    .eq("user_id", params.userId);

  return {
    ok: true,
    document: insertedDoc as DocumentRecord,
    renderedText,
    missingTokens,
    missingCount,
    templateName: templateNameUsed || docTitle,
    sourceKind,
  };
}
