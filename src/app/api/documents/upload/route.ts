import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  extractDocumentText,
  MAX_DOCUMENT_BYTES,
  sanitizeStorageFileName,
} from "@/lib/documents/extract-text";
import { documentCategorySchema } from "@/lib/validation/crm";

export const runtime = "nodejs";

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
        { ok: false, error: "El archivo supera el límite máximo de 25 MB." },
        { status: 400 }
      );
    }

    const mimeType = file.type || "application/octet-stream";
    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Formato no permitido. Sube PDF, DOCX, TXT o imágenes (PNG, JPG, WEBP).",
        },
        { status: 400 }
      );
    }

    const parsedCategory = documentCategorySchema.safeParse(rawCategory);
    const category = parsedCategory.success ? parsedCategory.data : "otro";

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

    const safeFileName = sanitizeStorageFileName(file.name);
    const storagePath = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeFileName}`;

    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, buffer, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se pudo guardar el archivo en Storage. Comprueba que el bucket 'documents' existe.",
        },
        { status: 500 }
      );
    }

    const extractedText = await extractDocumentText(buffer, mimeType, file.name);
    const displayName = customName || file.name;

    const { data: inserted, error: dbError } = await supabase
      .from("documents")
      .insert({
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
      })
      .select("*")
      .single();

    if (dbError || !inserted) {
      await supabase.storage.from("documents").remove([storagePath]);
      return NextResponse.json(
        { ok: false, error: "No se pudo registrar el documento en la base de datos." },
        { status: 500 }
      );
    }

    if (matterId) {
      await supabase
        .from("matters")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", matterId)
        .eq("user_id", user.id);
    }

    return NextResponse.json({
      ok: true,
      document: inserted,
      extractedCharacters: extractedText.length,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al subir el documento." },
      { status: 500 }
    );
  }
}
