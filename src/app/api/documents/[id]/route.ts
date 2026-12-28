import { NextResponse } from "next/server";
import mammoth from "mammoth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  buildContentDisposition,
  buildDocumentPreviewHtml,
  sanitizeDownloadFilename,
} from "@/lib/documents/preview-html";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PREVIEW_HTML_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const PREVIEW_BINARY_CSP =
  "default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");
  const embed = searchParams.get("embed") === "1";
  const download = searchParams.get("download") === "1";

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

  const role = await getUserRole(supabase, user.id);

  // RLS permite leer el documento al abogado propietario o al cliente del portal
  // si el documento está marcado como shared_with_client = true.
  let docQuery = supabase
    .from("documents")
    .select("*")
    .eq("id", id);

  if (role === "lawyer") {
    docQuery = docQuery.eq("user_id", user.id);
  }

  const { data: doc, error } = await docQuery.maybeSingle();

  if (error || !doc) {
    return NextResponse.json(
      { ok: false, error: "Documento no encontrado." },
      { status: 404 }
    );
  }

  if (role === "client" && !(doc as { shared_with_client?: boolean }).shared_with_client) {
    return NextResponse.json(
      { ok: false, error: "Este documento no está compartido con el portal." },
      { status: 403 }
    );
  }

  const docName = (doc.name as string) || "documento";
  const docMime = (doc.mime_type as string) || "application/octet-stream";
  const extractedText = ((doc.extracted_text as string) || "").trim();

  // Modo descarga directa: devuelve el binario con Content-Disposition seguro (sin popups)
  if (mode === "download") {
    const { data: fileBlob, error: dlError } = await supabase.storage
      .from("documents")
      .download(doc.storage_path);

    if (dlError || !fileBlob) {
      return NextResponse.json(
        { ok: false, error: "No se pudo descargar el archivo desde almacenamiento." },
        { status: 500 }
      );
    }

    const buffer = Buffer.from(await fileBlob.arrayBuffer());
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": docMime,
        "Content-Disposition": buildContentDisposition("attachment", docName),
        "Content-Length": String(buffer.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  // Modo vista previa en pestaña nueva o embebida: NUNCA dispara descarga
  if (mode === "preview") {
    const lowerName = docName.toLowerCase();
    const isPdf = docMime === "application/pdf" || lowerName.endsWith(".pdf");
    const isImage = docMime.startsWith("image/");
    const isDocx =
      docMime ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lowerName.endsWith(".docx");
    const downloadUrl = `/api/documents/${encodeURIComponent(id)}?mode=download`;

    // PDF e imágenes: stream inline nativo del navegador
    if (isPdf || isImage) {
      const { data: fileBlob, error: dlError } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);

      if (dlError || !fileBlob) {
        return new NextResponse(
          buildDocumentPreviewHtml({
            title: docName,
            plainText: extractedText,
            downloadUrl,
            embed,
            notice: "No se pudo cargar el archivo original para vista previa.",
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Security-Policy": PREVIEW_HTML_CSP,
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "no-store",
            },
          }
        );
      }

      const buffer = Buffer.from(await fileBlob.arrayBuffer());
      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": isPdf ? "application/pdf" : docMime,
          "Content-Disposition": buildContentDisposition("inline", docName),
          "Content-Length": String(buffer.byteLength),
          "Content-Security-Policy": PREVIEW_BINARY_CSP,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    // Word .docx: renderizar HTML formateado con mammoth (o texto extraído como respaldo)
    if (isDocx) {
      let bodyHtml = "";
      try {
        const { data: fileBlob } = await supabase.storage
          .from("documents")
          .download(doc.storage_path);
        if (fileBlob) {
          const buffer = Buffer.from(await fileBlob.arrayBuffer());
          const converted = await mammoth.convertToHtml({ buffer });
          if (converted.value && converted.value.trim()) {
            bodyHtml = converted.value;
          }
        }
      } catch {
        // Fallback al texto extraído si mammoth no puede convertirlo
      }

      const html = buildDocumentPreviewHtml({
        title: docName,
        bodyHtml: bodyHtml || undefined,
        plainText: bodyHtml ? undefined : extractedText,
        downloadUrl,
        embed,
        notice: bodyHtml
          ? undefined
          : "Vista previa basada en el texto extraído del documento Word.",
      });

      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": PREVIEW_HTML_CSP,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        },
      });
    }

    // Texto plano, correos .eml, .doc u otros con texto extraído
    const html = buildDocumentPreviewHtml({
      title: docName,
      plainText: extractedText || undefined,
      downloadUrl,
      embed,
    });

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": PREVIEW_HTML_CSP,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  }

  const safeDownloadName = sanitizeDownloadFilename(docName).ascii;
  const { data: signed, error: signError } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.storage_path, 300, {
      download: download ? safeDownloadName : undefined,
    });

  if (signError || !signed?.signedUrl) {
    return NextResponse.json(
      {
        ok: false,
        error:
          role === "client"
            ? "No se pudo generar el enlace seguro del documento. Verifica que la migración 004 esté aplicada en Storage."
            : "No se pudo generar el enlace seguro del documento.",
      },
      { status: 500 }
    );
  }

  let firmProfile: {
    full_name: string;
    firm_name: string;
    bar_number: string;
    bar_association: string;
    firm_city: string;
    letterhead_config: Record<string, unknown> | null;
  } | null = null;

  if (role === "lawyer") {
    const { data: profileData } = await supabase
      .from("profiles")
      .select(
        "full_name, firm_name, bar_number, bar_association, firm_city, letterhead_config"
      )
      .eq("id", user.id)
      .maybeSingle();

    if (profileData) {
      firmProfile = {
        full_name: (profileData as { full_name?: string }).full_name ?? "",
        firm_name: (profileData as { firm_name?: string }).firm_name ?? "",
        bar_number: (profileData as { bar_number?: string }).bar_number ?? "",
        bar_association:
          (profileData as { bar_association?: string }).bar_association ?? "",
        firm_city: (profileData as { firm_city?: string }).firm_city ?? "",
        letterhead_config:
          (profileData as { letterhead_config?: Record<string, unknown> | null })
            .letterhead_config ?? null,
      };
    }
  }

  return NextResponse.json({
    ok: true,
    url: signed.signedUrl,
    name: doc.name,
    mimeType: doc.mime_type,
    extractedText: doc.extracted_text ?? "",
    firmProfile,
  });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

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
      { ok: false, error: "Solo el despacho puede eliminar documentos." },
      { status: 403 }
    );
  }

  const { data: doc, error: fetchError } = await supabase
    .from("documents")
    .select("id, storage_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !doc) {
    return NextResponse.json(
      { ok: false, error: "Documento no encontrado." },
      { status: 404 }
    );
  }

  await supabase.storage.from("documents").remove([doc.storage_path]);

  const { error: deleteError } = await supabase
    .from("documents")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (deleteError) {
    return NextResponse.json(
      { ok: false, error: "No se pudo eliminar el documento." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
