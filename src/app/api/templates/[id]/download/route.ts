import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import type { DocumentTemplate } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No autorizado." },
      { status: 401 }
    );
  }

  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return NextResponse.json(
      { ok: false, error: "Acceso reservado al despacho." },
      { status: 403 }
    );
  }

  const { data } = await supabase
    .from("document_templates")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const tpl = data as DocumentTemplate | null;
  if (!tpl || tpl.source_kind !== "docx" || !tpl.storage_path) {
    return NextResponse.json(
      { ok: false, error: "Archivo Word de plantilla no encontrado." },
      { status: 404 }
    );
  }

  const { data: signed, error } = await supabase.storage
    .from("documents")
    .createSignedUrl(tpl.storage_path, 300, {
      download: tpl.original_filename || `${tpl.name}.docx`,
    });

  if (error || !signed?.signedUrl) {
    return NextResponse.json(
      { ok: false, error: "No se pudo generar el enlace de descarga." },
      { status: 500 }
    );
  }

  return NextResponse.redirect(signed.signedUrl);
}
