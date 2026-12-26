import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  checkConflictOfInterest,
  type ConflictSourceClient,
  type ConflictSourceContact,
  type ConflictSourceMatter,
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

    const body = (await request.json()) as {
      query?: string;
      taxId?: string;
      excludeClientId?: string;
    };

    const [clientsRes, mattersRes, contactsRes] = await Promise.all([
      supabase
        .from("clients")
        .select("*")
        .eq("user_id", user.id)
        .limit(400),
      supabase
        .from("matters")
        .select("*")
        .eq("user_id", user.id)
        .limit(400),
      supabase
        .from("contacts")
        .select("id, full_name, contact_type, organization, tax_id, deleted_at")
        .eq("user_id", user.id)
        .limit(400),
    ]);

    const activeMatters = (
      (mattersRes.data ?? []) as Array<
        ConflictSourceMatter & { deleted_at?: string | null }
      >
    ).filter((m) => !m.deleted_at);

    const result = checkConflictOfInterest(
      body,
      (clientsRes.data ?? []) as ConflictSourceClient[],
      activeMatters,
      (contactsRes.data ?? []) as ConflictSourceContact[]
    );

    return NextResponse.json({
      ok: true,
      result,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo comprobar el conflicto de intereses." },
      { status: 500 }
    );
  }
}
