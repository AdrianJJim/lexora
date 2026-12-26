import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  buildZipArchive,
  MAX_ZIP_BYTES,
  MAX_ZIP_FILES,
  type ZipEntryInput,
} from "@/lib/documents/zip";
import {
  collectDescendantFolderIds,
  getFolderPathString,
} from "@/lib/documents/search";
import type { DocumentFolder, DocumentRecord } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
        { ok: false, error: "Descarga masiva reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      matterId?: string;
      folderId?: string | null;
      documentIds?: string[];
      archiveName?: string;
    };

    const matterId = body.matterId?.trim() || "";
    const folderId = body.folderId?.trim() || null;
    const requestedDocIds = Array.isArray(body.documentIds)
      ? body.documentIds.filter((id) => typeof id === "string" && id.trim())
      : [];

    let docs: DocumentRecord[] = [];
    let folders: DocumentFolder[] = [];

    if (matterId) {
      const [docsRes, foldersRes] = await Promise.all([
        supabase
          .from("documents")
          .select("*")
          .eq("matter_id", matterId)
          .eq("user_id", user.id),
        supabase
          .from("document_folders")
          .select("*")
          .eq("matter_id", matterId)
          .eq("user_id", user.id),
      ]);

      const allMatterDocs = ((docsRes.data ?? []) as DocumentRecord[]).filter(
        (d) => !d.deleted_at
      );
      folders = foldersRes.error
        ? []
        : ((foldersRes.data ?? []) as DocumentFolder[]);

      if (requestedDocIds.length > 0) {
        const idSet = new Set(requestedDocIds);
        docs = allMatterDocs.filter((d) => idSet.has(d.id));
      } else if (folderId) {
        const allowedFolders = collectDescendantFolderIds(folderId, folders);
        docs = allMatterDocs.filter(
          (d) => d.folder_id && allowedFolders.has(d.folder_id)
        );
      } else {
        docs = allMatterDocs;
      }
    } else if (requestedDocIds.length > 0) {
      const { data } = await supabase
        .from("documents")
        .select("*")
        .in("id", requestedDocIds.slice(0, MAX_ZIP_FILES))
        .eq("user_id", user.id);

      docs = ((data ?? []) as DocumentRecord[]).filter((d) => !d.deleted_at);
    }

    if (docs.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No hay documentos disponibles para incluir en el ZIP." },
        { status: 400 }
      );
    }

    if (docs.length > MAX_ZIP_FILES) {
      return NextResponse.json(
        {
          ok: false,
          error: `Un ZIP admite un máximo de ${MAX_ZIP_FILES} archivos.`,
        },
        { status: 400 }
      );
    }

    const estimatedTotal = docs.reduce((acc, d) => acc + (d.size_bytes || 0), 0);
    if (estimatedTotal > MAX_ZIP_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: "La selección supera el límite de 200 MB por ZIP.",
        },
        { status: 400 }
      );
    }

    // Construir prefijo relativo si se descarga una subcarpeta concreta
    const basePrefix = folderId
      ? getFolderPathString(folderId, folders)
          .split(" / ")
          .filter(Boolean)
          .slice(0, -1)
          .join("/")
      : "";

    const entries: ZipEntryInput[] = [];
    let actualTotalBytes = 0;

    for (const doc of docs) {
      const { data: blob, error: dlErr } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);
      if (dlErr || !blob) continue;

      const buf = Buffer.from(await blob.arrayBuffer());
      actualTotalBytes += buf.length;
      if (actualTotalBytes > MAX_ZIP_BYTES) break;

      let folderPath = "";
      if (doc.folder_id && folders.length > 0) {
        folderPath = getFolderPathString(doc.folder_id, folders)
          .split(" / ")
          .filter(Boolean)
          .join("/");
      } else if (doc.folder && doc.folder !== "General") {
        folderPath = doc.folder;
      }

      if (basePrefix && folderPath.startsWith(`${basePrefix}/`)) {
        folderPath = folderPath.slice(basePrefix.length + 1);
      }

      const relPath = folderPath ? `${folderPath}/${doc.name}` : doc.name;
      entries.push({ path: relPath, data: buf });
    }

    if (entries.length === 0) {
      return NextResponse.json(
        { ok: false, error: "No se pudieron descargar los archivos desde Storage." },
        { status: 500 }
      );
    }

    const zipBuffer = buildZipArchive(entries);
    const safeName = (body.archiveName || "lexora-documentos")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    const filename = safeName.endsWith(".zip") ? safeName : `${safeName}.zip`;

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(zipBuffer.length),
      },
    });
  } catch (err) {
    console.error("[Lexora /api/documents/zip]", err);
    return NextResponse.json(
      { ok: false, error: "Error inesperado generando el archivo ZIP." },
      { status: 500 }
    );
  }
}
