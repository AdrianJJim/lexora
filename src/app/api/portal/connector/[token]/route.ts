import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const ip = extractClientIp(request);
  const limit = checkRateLimit("portal-connector", ip, {
    windowMs: 10 * 60 * 1000,
    maxRequests: 60,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: "Demasiadas consultas seguidas al conector." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  const { token } = await context.params;
  if (!token || token.length < 24) {
    return NextResponse.json(
      { ok: false, error: "Token de conector no válido." },
      { status: 404 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc("get_portal_connector_snapshot", {
    p_token: token,
  });

  if (error || !data || !(data as { ok?: boolean }).ok) {
    return NextResponse.json(
      { ok: false, error: "Conector revocado o no encontrado." },
      { status: 404 }
    );
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.get("format") === "text") {
    const snap = data as {
      firm_name: string;
      lawyer_name: string;
      client: { full_name: string };
      matters: Array<{
        reference_number: string;
        title: string;
        status: string;
        procedural_phase: string;
        court: string;
        case_number: string;
        responsible_name: string;
      }>;
      deadlines: Array<{ title: string; due_date: string; status: string }>;
      documents: Array<{ name: string; category: string; created_at: string }>;
      signatures: Array<{ title: string; status: string }>;
      finances: Array<{ concept: string; amount: number; portal_status: string; invoice_ref: string }>;
      notice: string;
    };

    const md = [
      `# Portal del Cliente — ${snap.client.full_name}`,
      `Despacho: **${snap.firm_name}** · Letrado: ${snap.lawyer_name}`,
      "",
      `> ${snap.notice}`,
      "",
      "## Mis asuntos",
      ...(snap.matters.length === 0
        ? ["- Sin asuntos visibles."]
        : snap.matters.map(
            (m) =>
              `- **${m.reference_number}** · ${m.title} | Estado: ${m.status} | Fase: ${m.procedural_phase || "En seguimiento"} | Órgano: ${m.court || "—"} | Autos: ${m.case_number || "—"} | Responsable: ${m.responsible_name}`
          )),
      "",
      "## Próximas citas",
      ...(snap.deadlines.length === 0
        ? ["- Sin citas publicadas."]
        : snap.deadlines.map((d) => `- ${d.due_date}: ${d.title} (${d.status})`)),
      "",
      "## Documentos compartidos",
      ...(snap.documents.length === 0
        ? ["- Sin documentos compartidos."]
        : snap.documents.map((d) => `- ${d.name} (${d.category})`)),
      "",
      "## Documentos para firmar",
      ...(snap.signatures.length === 0
        ? ["- Sin documentos para firmar."]
        : snap.signatures.map((s) => `- ${s.title} — ${s.status}`)),
      "",
      "## Facturas y provisiones",
      ...(snap.finances.length === 0
        ? ["- Sin facturas ni provisiones emitidas."]
        : snap.finances.map(
            (f) => `- ${f.invoice_ref || "Provisión"} · ${f.concept}: ${f.amount} € (${f.portal_status})`
          )),
    ].join("\n");

    return new NextResponse(md, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(data, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
