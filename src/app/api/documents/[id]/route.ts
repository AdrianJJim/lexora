import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";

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

  const { data: signed, error: signError } = await supabase.storage
    .from("documents")
    .createSignedUrl(doc.storage_path, 300, {
      download: download ? doc.name : undefined,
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
