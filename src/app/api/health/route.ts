import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";

export const dynamic = "force-dynamic";

const REQUIRED_TABLES = [
  "profiles",
  "clients",
  "matters",
  "matter_activities",
  "documents",
  "deadlines",
  "call_requests",
] as const;

export async function GET() {
  const timestamp = new Date().toISOString();
  const supabaseConfigured = isSupabaseConfigured();

  // Respuesta pública mínima: no expone detalles internos de esquema ni claves a anónimos
  if (!supabaseConfigured) {
    return NextResponse.json(
      { ok: true, service: "lexora", status: "operational", timestamp },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || (await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: true, service: "lexora", status: "operational", timestamp },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const missingTables: string[] = [];
    let portalReady = false;
    let clientsModuleReady = false;

    const [checks, portalProbe, contactsProbe] = await Promise.all([
      Promise.all(
        REQUIRED_TABLES.map(async (table) => {
          const { error } = await supabase
            .from(table)
            .select("id", { count: "exact", head: true });
          const missing =
            error?.code === "PGRST205" ||
            error?.code === "42P01" ||
            Boolean(
              error?.message?.toLowerCase().includes("could not find the table")
            );
          return { table, missing };
        })
      ),
      supabase
        .from("clients")
        .select("id, portal_invite_code", { head: true }),
      supabase.from("contacts").select("id", { head: true }),
    ]);

    for (const check of checks) {
      if (check.missing) missingTables.push(check.table);
    }
    portalReady = !portalProbe.error;
    clientsModuleReady = !contactsProbe.error;

    return NextResponse.json(
      {
        ok: true,
        service: "lexora",
        status: "operational",
        supabaseConfigured,
        tablesReady: missingTables.length === 0,
        portalReady,
        clientsModuleReady,
        missingTables,
        aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
        timestamp,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { ok: true, service: "lexora", status: "operational", timestamp },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
