import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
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

  const { data: doc, error } = await supabase
    .from("documents")
    .select("id, name, storage_path, mime_type, extracted_text")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error || !doc) {
    return NextResponse.json(
      { ok: false, error: "Documento no encontrado." },
      { status: 404 }
    );
  }

  const { data: signed, error: signError } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.storage_path, 300, {
      download: download ? doc.name : undefined,
    });

  if (signError || !signed?.signedUrl) {
    return NextResponse.json(
      { ok: false, error: "No se pudo generar el enlace seguro del documento." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    url: signed.signedUrl,
    name: doc.name,
    mimeType: doc.mime_type,
    extractedText: doc.extracted_text ?? "",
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
