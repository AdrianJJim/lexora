import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  mapInviteReasonMessage,
  normalizeInviteCode,
} from "@/lib/validation/portal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 25;
const rateBucket = new Map<string, { count: number; resetAt: number }>();

function allowAttempt(ip: string): boolean {
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBucket.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_ATTEMPTS) return false;
  entry.count += 1;
  return true;
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "anonymous";

    if (!allowAttempt(ip)) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Demasiados intentos seguidos comprobando códigos. Espera unos minutos antes de volver a intentarlo.",
        },
        { status: 429 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { ok: false, error: "Supabase no está configurado en este entorno." },
        { status: 503 }
      );
    }

    const body = (await request.json()) as { inviteCode?: string };
    const code = normalizeInviteCode(String(body.inviteCode ?? ""));

    if (code.length < 6) {
      return NextResponse.json(
        { ok: false, error: mapInviteReasonMessage("missing") },
        { status: 400 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.rpc("verify_portal_invite_code", {
      p_code: code,
    });

    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes("verify_portal_invite_code")) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "El portal del cliente aún no está activado en la base de datos. Ejecuta supabase/migrations/004_client_portal.sql en Supabase.",
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        { ok: false, error: "No se pudo verificar el código de invitación." },
        { status: 500 }
      );
    }

    const res = (data ?? {}) as {
      valid?: boolean;
      reason?: string;
      firm_name?: string;
    };

    if (!res.valid) {
      return NextResponse.json(
        { ok: false, error: mapInviteReasonMessage(res.reason) },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      firmName: res.firm_name ?? "Tu despacho jurídico",
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al validar el código de invitación." },
      { status: 500 }
    );
  }
}
