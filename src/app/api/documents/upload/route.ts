import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  computeSha256Hex,
  extractDocumentText,
  MAX_DOCUMENT_BYTES,
  sanitizeStorageFileName,
} from "@/lib/documents/extract-text";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
} from "@/lib/ai/gemini";
import { documentCategorySchema } from "@/lib/validation/crm";
import { validateUploadedFileSignature } from "@/lib/security/magic-bytes";

export const runtime = "nodejs";
export const maxDuration = 45;

const MAX_OCR_BYTES = 8 * 1024 * 1024; // 8 MB para OCR automático al subir

async function extractTextWithGeminiOcr(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  if (!isAiConfigured() || buffer.length > MAX_OCR_BYTES) return "";
  if (mimeType !== "application/pdf" && !mimeType.startsWith("image/")) {
    return "";
  }
  try {
    const ai = getGeminiClient();
    const { response } = await generateContentWithFallback(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: "Extrae fielmente todo el texto visible de este documento o fotografía en español, sin añadir comentarios ni explicaciones. Devuelve únicamente el texto transcrito.",
            },
            {
              inlineData: {
                mimeType,
                data: buffer.toString("base64"),
              },
            },
          ],
        },
      ],
    });
    return (response.text ?? "").trim().slice(0, 60_000);
  } catch {
    return "";
  }
}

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
        { ok: false, error: "Solo el despacho puede subir documentos aquí." },
        { status: 403 }
      );
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás subir documentos.",
        },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const customName = String(formData.get("name") ?? "").trim();
    const rawCategory = String(formData.get("category") ?? "otro");
    const folderIdRaw = String(formData.get("folderId") ?? "").trim();
    const folder =
      String(formData.get("folder") ?? "General").trim().slice(0, 80) ||
      "General";
    const originalModifiedRaw = String(
      formData.get("originalModifiedAt") ?? ""
    ).trim();
    const sharedWithClient =
      String(formData.get("sharedWithClient") ?? "false") === "true";
    let clientId = String(formData.get("clientId") ?? "").trim() || null;
    const matterId = String(formData.get("matterId") ?? "").trim() || null;

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { ok: false, error: "Selecciona un archivo válido para subir." },
        { status: 400 }
      );
    }

    if (file.size > MAX_DOCUMENT_BYTES) {
      return NextResponse.json(
        { ok: false, error: "El archivo supera el límite máximo de 50 MB." },
        { status: 400 }
      );
    }

    const isEmlByExt = file.name.toLowerCase().endsWith(".eml");
    const mimeType = isEmlByExt
      ? "message/rfc822"
      : file.type || "application/octet-stream";

    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Formato no permitido. Sube PDF, Word (.doc/.docx), TXT, correos (.eml) o imágenes (PNG, JPG, WEBP).",
        },
        { status: 400 }
      );
    }

    const parsedCategory = documentCategorySchema.safeParse(rawCategory);
    const category = parsedCategory.success ? parsedCategory.data : "otro";

    // Las carpetas solo existen dentro de un expediente
    const folderId = matterId && folderIdRaw ? folderIdRaw : null;

    // Si está vinculado a un expediente y no se indicó cliente, heredar el cliente del expediente
    if (matterId && !clientId) {
      const { data: matterRow } = await supabase
        .from("matters")
        .select("client_id")
        .eq("id", matterId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (matterRow?.client_id) {
        clientId = matterRow.client_id;
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const signatureCheck = validateUploadedFileSignature(
      buffer,
      mimeType,
      file.name
    );
    if (!signatureCheck.ok) {
      return NextResponse.json(
        {
          ok: false,
          error:
            signatureCheck.error ??
            "El contenido del archivo no coincide con el formato declarado.",
        },
        { status: 400 }
      );
    }

    const contentHash = computeSha256Hex(buffer);

    // Detectar si ese mismo archivo ya estaba subido (hash SHA-256 idéntico)
    let isDuplicate = false;
    const { data: existingByHash } = await supabase
      .from("documents")
      .select("id, deleted_at")
      .eq("user_id", user.id)
      .eq("content_hash", contentHash)
      .limit(5);
    if (
      existingByHash &&
      existingByHash.some(
        (row) => !(row as { deleted_at?: string | null }).deleted_at
      )
    ) {
      isDuplicate = true;
    }

    const safeFileName = sanitizeStorageFileName(file.name);
    const storagePath = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeFileName}`;

    // En Storage usamos contentType seguro (fallback a text/plain para .eml si el bucket aún no aplicó 007)
    let { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError && mimeType === "message/rfc822") {
      const retryUpload = await supabase.storage
        .from("documents")
        .upload(storagePath, buffer, {
          contentType: "text/plain",
          upsert: false,
        });
      uploadError = retryUpload.error;
    }

    if (uploadError) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se pudo guardar el archivo en Storage. Comprueba que el bucket 'documents' existe y admite este tamaño.",
        },
        { status: 500 }
      );
    }

    let extractedText = await extractDocumentText(buffer, mimeType, file.name);
    let ocrUsed = false;

    // Si es escaneo o fotografía sin texto embebido, leer automáticamente con IA para indexarlo
    if (
      extractedText.length < 20 &&
      (mimeType === "application/pdf" || mimeType.startsWith("image/"))
    ) {
      const ocrText = await extractTextWithGeminiOcr(buffer, mimeType);
      if (ocrText.length > 0) {
        extractedText = ocrText;
        ocrUsed = true;
      }
    }

    const displayName = customName || file.name;
    const originalModifiedAt =
      originalModifiedRaw && !Number.isNaN(Date.parse(originalModifiedRaw))
        ? new Date(originalModifiedRaw).toISOString()
        : null;

    const baseDocInsert = {
      user_id: user.id,
      client_id: clientId,
      matter_id: matterId,
      name: displayName,
      category,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: file.size,
      extracted_text: extractedText,
      ...(sharedWithClient ? { shared_with_client: true } : {}),
    };

    let { data: inserted, error: dbError } = await supabase
      .from("documents")
      .insert({
        ...baseDocInsert,
        folder: matterId ? folder : "General",
        folder_id: folderId,
        content_hash: contentHash,
        is_duplicate: isDuplicate,
        original_modified_at: originalModifiedAt,
      })
      .select("*")
      .single();

    if (
      dbError &&
      (dbError.code === "42703" ||
        dbError.code === "PGRST204" ||
        (dbError.message ?? "").toLowerCase().includes("column"))
    ) {
      // Fallback escalonado si 007 o 006 aún no se han ejecutado
      const retry006 = await supabase
        .from("documents")
        .insert({ ...baseDocInsert, folder: matterId ? folder : "General" })
        .select("*")
        .single();
      if (retry006.error) {
        const retryBase = await supabase
          .from("documents")
          .insert(baseDocInsert)
          .select("*")
          .single();
        inserted = retryBase.data;
        dbError = retryBase.error;
      } else {
        inserted = retry006.data;
        dbError = retry006.error;
      }
    }

    if (dbError || !inserted) {
      await supabase.storage.from("documents").remove([storagePath]);
      return NextResponse.json(
        {
          ok: false,
          error: "No se pudo registrar el documento en la base de datos.",
        },
        { status: 500 }
      );
    }

    if (matterId) {
      await supabase
        .from("matters")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", matterId)
        .eq("user_id", user.id);
      revalidatePath(`/app/expedientes/${matterId}`);
    }
    revalidatePath("/app");
    revalidatePath("/app/expedientes");
    revalidatePath("/app/documentos");

    return NextResponse.json({
      ok: true,
      document: inserted,
      extractedCharacters: extractedText.length,
      ocrUsed,
      isDuplicate,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al subir el documento." },
      { status: 500 }
    );
  }
}
