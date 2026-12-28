import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { callRequestSchema } from "@/lib/validation/auth";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export async function POST(request: Request) {
  try {
    const ip = extractClientIp(request);
    const limit = checkRateLimit("call-requests", ip, {
      windowMs: 15 * 60 * 1000,
      maxRequests: 10,
    });
    if (!limit.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Has enviado demasiadas solicitudes seguidas. Espera unos minutos antes de volver a intentarlo.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const body = await request.json();
    const parsed = callRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            parsed.error.issues[0]?.message ??
            "Revisa los datos de la solicitud.",
        },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error: "El servicio de agenda no está conectado en este entorno.",
        },
        { status: 503 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.from("call_requests").insert({
      first_name: parsed.data.firstName,
      last_name: parsed.data.lastName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      firm_name: parsed.data.firmName,
      preferred_date: parsed.data.preferredDate,
      preferred_slot: parsed.data.preferredSlot,
      notes: parsed.data.notes,
    });

    if (error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No se pudo registrar la llamada. Verifica que la migración 002 esté aplicada en Supabase.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Solicitud no válida." },
      { status: 400 }
    );
  }
}
