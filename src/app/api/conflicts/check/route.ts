import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  findConflicts,
  type ConflictCheckInput,
  type ConflictClientRow,
  type ConflictMatterRow,
} from "@/lib/legal/conflicts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as ConflictCheckInput;

    const [{ data: clientsData }, { data: mattersData }] = await Promise.all([
      supabase
        .from("clients")
        .select("id, full_name, tax_id, email, phone, status")
        .eq("user_id", user.id)
        .limit(300),
      supabase
        .from("matters")
        .select(
          "id, client_id, reference_number, title, status, opposing_party, opposing_counsel"
        )
        .eq("user_id", user.id)
        .limit(300),
    ]);

    const conflicts = findConflicts(
      body,
      (clientsData ?? []) as ConflictClientRow[],
      (mattersData ?? []) as ConflictMatterRow[]
    );

    return NextResponse.json({
      ok: true,
      conflicts,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo comprobar conflictos de intereses." },
      { status: 500 }
    );
  }
}
