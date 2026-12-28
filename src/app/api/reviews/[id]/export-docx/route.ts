import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  buildRevisedDocxFromText,
  patchDocxCopyWithCorrections,
  type DocxCorrectionPatch,
} from "@/lib/review/docx-patcher";
import { buildContentDisposition } from "@/lib/documents/preview-html";
import {
  computeSha256Hex,
  sanitizeStorageFileName,
} from "@/lib/documents/extract-text";
import type {
  DocumentRecord,
  DocumentReviewIssue,
  DocumentReviewRecord,
  Profile,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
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
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      patches?: DocxCorrectionPatch[];
      saveCopyToDocuments?: boolean;
    };

    const { data: reviewData, error: reviewErr } = await supabase
      .from("document_reviews")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (reviewErr || !reviewData) {
      return NextResponse.json(
        { ok: false, error: "Revisión no encontrada." },
        { status: 404 }
      );
    }

    const review = reviewData as DocumentReviewRecord;
    const issues: DocumentReviewIssue[] = Array.isArray(review.issues)
      ? review.issues
      : [];

    const patches: DocxCorrectionPatch[] =
      Array.isArray(body.patches) && body.patches.length > 0
        ? body.patches.filter(
            (p) =>
              p &&
              typeof p.originalExcerpt === "string" &&
              typeof p.replacementText === "string" &&
              p.originalExcerpt.trim().length > 0
          )
        : issues
            .filter(
              (i) =>
                typeof i.accepted_correction === "string" &&
                i.accepted_correction.trim().length > 0
            )
            .map((i) => ({
              issueId: i.id,
              originalExcerpt: i.excerpt,
              replacementText: i.accepted_correction!.trim(),
            }));

    if (patches.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Acepta al menos una propuesta de corrección antes de generar la copia revisada en DOCX.",
        },
        { status: 400 }
      );
    }

    const [{ data: docData }, { data: profileData }] = await Promise.all([
      supabase
        .from("documents")
        .select("*")
        .eq("id", review.document_id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select(
          "full_name, firm_name, bar_number, bar_association, firm_city, letterhead_config"
        )
        .eq("id", user.id)
        .maybeSingle(),
    ]);

    if (!docData) {
      return NextResponse.json(
        { ok: false, error: "Documento original no encontrado." },
        { status: 404 }
      );
    }

    const doc = docData as DocumentRecord;
    const isDocx =
      doc.mime_type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      doc.name.toLowerCase().endsWith(".docx");

    const baseTitle = doc.name.replace(/\.(docx|pdf)$/i, "");
    const revisedFileName = `${baseTitle} (revisado).docx`;

    let result;
    if (isDocx) {
      const { data: blob, error: dlErr } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);
      if (dlErr || !blob) {
        return NextResponse.json(
          {
            ok: false,
            error: "No se pudo leer el archivo .docx original para generar la copia.",
          },
          { status: 500 }
        );
      }
      const originalBuf = Buffer.from(await blob.arrayBuffer());
      result = patchDocxCopyWithCorrections(originalBuf, patches);
    } else {
      const baseText = (doc.extracted_text ?? "").trim();
      if (!baseText) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "No hay texto extraído disponible para generar una copia DOCX revisada.",
          },
          { status: 400 }
        );
      }
      result = await buildRevisedDocxFromText({
        title: revisedFileName,
        originalText: baseText,
        patches,
        firmProfile: (profileData as Partial<Profile> | null)
          ? {
              full_name: (profileData as Profile).full_name ?? "",
              firm_name: (profileData as Profile).firm_name ?? "",
              bar_number: (profileData as Profile).bar_number ?? "",
              bar_association: (profileData as Profile).bar_association ?? "",
              firm_city: (profileData as Profile).firm_city ?? "",
              letterhead_config:
                (profileData as Profile).letterhead_config ?? null,
            }
          : null,
      });
    }

    // Opción opcional: guardar también como documento NUEVO (nunca sobrescribe el original)
    if (body.saveCopyToDocuments) {
      const storagePath = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${sanitizeStorageFileName(revisedFileName)}`;
      const docxMime =
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const { error: uploadErr } = await supabase.storage
        .from("documents")
        .upload(storagePath, result.buffer, {
          contentType: docxMime,
          upsert: false,
        });

      if (!uploadErr) {
        await supabase.from("documents").insert({
          user_id: user.id,
          client_id: doc.client_id,
          matter_id: doc.matter_id,
          name: revisedFileName,
          category: doc.category || "escrito",
          storage_path: storagePath,
          mime_type: docxMime,
          size_bytes: result.buffer.byteLength,
          extracted_text: doc.extracted_text ?? "",
          folder: doc.folder || "General",
          folder_id: doc.folder_id ?? null,
          content_hash: computeSha256Hex(result.buffer),
          shared_with_client: false,
        });
      }
    }

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": buildContentDisposition(
          "attachment",
          revisedFileName
        ),
        "Content-Length": String(result.buffer.byteLength),
        "X-Lexora-Review-Export-Mode": result.mode,
        "X-Lexora-Review-Applied-Count": String(result.appliedCount),
        "X-Lexora-Review-Skipped-Count": String(result.skippedIssueIds.length),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error(
      "[Lexora /api/reviews/export-docx]",
      err instanceof Error ? err.message : "error"
    );
    return NextResponse.json(
      {
        ok: false,
        error: "No se pudo generar la copia revisada en formato DOCX.",
      },
      { status: 500 }
    );
  }
}
