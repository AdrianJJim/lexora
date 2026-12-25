import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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
  const supabaseConfigured = isSupabaseConfigured();
  const missingTables: string[] = [];
  let portalReady = false;
  let clientsModuleReady = false;

  if (supabaseConfigured) {
    try {
      const supabase = await createServerSupabaseClient();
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
    } catch {
      // ignore health probe network errors
    }
  }

  return NextResponse.json({
    ok: true,
    service: "lexora",
    phase: 6,
    supabaseConfigured,
    tablesReady: supabaseConfigured && missingTables.length === 0,
    portalReady,
    clientsModuleReady,
    missingTables,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    timestamp: new Date().toISOString(),
  });
}
