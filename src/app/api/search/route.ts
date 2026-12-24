import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  buildTextSnippet,
  normalizePhone,
  normalizeSearchText,
} from "@/lib/crm/constants";
import type { Client, DocumentRecord, Matter } from "@/types/database";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawQuery = (searchParams.get("q") ?? "").trim();

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No autorizado" },
      { status: 401 }
    );
  }

  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return NextResponse.json(
      { ok: false, error: "Buscador reservado al despacho." },
      { status: 403 }
    );
  }

  if (rawQuery.length < 2) {
    return NextResponse.json({
      ok: true,
      clients: [],
      matters: [],
      documents: [],
    });
  }

  const q = normalizeSearchText(rawQuery);
  const qPhone = normalizePhone(rawQuery);
  const tokens = q.split(/\s+/).filter(Boolean);

  const [{ data: clientsData }, { data: mattersData }, { data: docsData }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("id, full_name, tax_id, email, phone, status, client_type")
        .eq("user_id", user.id)
        .limit(250),
      supabase
        .from("matters")
        .select(
          "id, client_id, reference_number, title, jurisdiction, status, court, case_number, opposing_party"
        )
        .eq("user_id", user.id)
        .limit(250),
      supabase
        .from("documents")
        .select(
          "id, user_id, client_id, matter_id, name, category, storage_path, mime_type, size_bytes, extracted_text, ai_analysis, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(200),
    ]);

  const allClients = (clientsData ?? []) as Pick<
    Client,
    "id" | "full_name" | "tax_id" | "email" | "phone" | "status" | "client_type"
  >[];
  const clientMap = new Map(allClients.map((c) => [c.id, c.full_name]));

  const matchedClients = allClients
    .filter((c) => {
      const hay = normalizeSearchText(`${c.full_name} ${c.tax_id} ${c.email}`);
      if (tokens.every((t) => hay.includes(t))) return true;
      if (qPhone.length >= 3 && normalizePhone(c.phone).includes(qPhone)) {
        return true;
      }
      return false;
    })
    .slice(0, 6);

  const allMatters = (mattersData ?? []) as Pick<
    Matter,
    | "id"
    | "client_id"
    | "reference_number"
    | "title"
    | "jurisdiction"
    | "status"
    | "court"
    | "case_number"
    | "opposing_party"
  >[];
  const matterMap = new Map(
    allMatters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])
  );

  const matchedMatters = allMatters
    .filter((m) => {
      const clientName = clientMap.get(m.client_id) ?? "";
      const hay = normalizeSearchText(
        `${m.reference_number} ${m.title} ${clientName} ${m.court} ${m.case_number} ${m.opposing_party}`
      );
      return tokens.every((t) => hay.includes(t));
    })
    .slice(0, 6)
    .map((m) => ({
      ...m,
      client_name: clientMap.get(m.client_id) ?? "",
    }));

  const matchedDocuments = ((docsData ?? []) as DocumentRecord[])
    .filter((d) => {
      const hay = normalizeSearchText(`${d.name} ${d.extracted_text}`);
      return tokens.every((t) => hay.includes(t));
    })
    .slice(0, 6)
    .map((d) => {
      const matchedInBody =
        !normalizeSearchText(d.name).includes(q) &&
        normalizeSearchText(d.extracted_text).includes(q);
      return {
        document: d,
        matter_label: d.matter_id ? matterMap.get(d.matter_id) ?? "" : "",
        client_name: d.client_id ? clientMap.get(d.client_id) ?? "" : "",
        snippet: matchedInBody ? buildTextSnippet(d.extracted_text, rawQuery) : "",
      };
    });

  return NextResponse.json({
    ok: true,
    clients: matchedClients,
    matters: matchedMatters,
    documents: matchedDocuments,
  });
}
