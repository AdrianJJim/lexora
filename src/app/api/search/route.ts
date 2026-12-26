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

  const [
    { data: clientsData },
    { data: mattersData },
    { data: docsData },
    instancesRes,
    partiesRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("user_id", user.id)
      .limit(250),
    supabase
      .from("matters")
      .select("*")
      .eq("user_id", user.id)
      .limit(250),
    supabase
      .from("documents")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("matter_instances")
      .select("matter_id, court, case_number")
      .eq("user_id", user.id)
      .limit(500),
    supabase
      .from("matter_parties")
      .select("matter_id, full_name, external_reference")
      .eq("user_id", user.id)
      .limit(500),
  ]);

  const allClients = ((clientsData ?? []) as Client[]).filter(
    (c) => !c.deleted_at
  );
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
    .slice(0, 6)
    .map((c) => ({
      id: c.id,
      full_name: c.full_name,
      tax_id: c.tax_id,
      email: c.email,
      phone: c.phone,
    }));

  const instancesByMatter = new Map<string, string>();
  if (!instancesRes.error && instancesRes.data) {
    for (const inst of instancesRes.data as Array<{
      matter_id: string;
      court: string;
      case_number: string;
    }>) {
      const prev = instancesByMatter.get(inst.matter_id) ?? "";
      instancesByMatter.set(
        inst.matter_id,
        `${prev} ${inst.court} ${inst.case_number}`
      );
    }
  }

  const partiesByMatter = new Map<string, string>();
  if (!partiesRes.error && partiesRes.data) {
    for (const party of partiesRes.data as Array<{
      matter_id: string;
      full_name: string;
      external_reference: string;
    }>) {
      const prev = partiesByMatter.get(party.matter_id) ?? "";
      partiesByMatter.set(
        party.matter_id,
        `${prev} ${party.full_name} ${party.external_reference}`
      );
    }
  }

  const allMatters = ((mattersData ?? []) as Matter[]).filter(
    (m) => !m.deleted_at
  );
  const matterMap = new Map(
    allMatters.map((m) => [m.id, `${m.reference_number} · ${m.title}`])
  );

  // Por defecto prioriza expedientes en curso; si no hay o coinciden también otros no eliminados,
  // los expedientes en curso se devuelven primero (en línea con Despachator).
  const activeStatuses = new Set(["abierto", "en_tramite", "suspendido"]);
  const matchedMatters = allMatters
    .filter((m) => {
      if (!activeStatuses.has(m.status)) return false;
      const clientName = clientMap.get(m.client_id) ?? "";
      const extraInst = instancesByMatter.get(m.id) ?? "";
      const extraParties = partiesByMatter.get(m.id) ?? "";
      const hay = normalizeSearchText(
        `${m.reference_number} ${m.title} ${clientName} ${m.court} ${m.case_number} ${m.nig} ${m.opposing_party} ${m.subject_area ?? ""} ${extraInst} ${extraParties}`
      );
      return tokens.every((t) => hay.includes(t));
    })
    .slice(0, 6)
    .map((m) => ({
      id: m.id,
      reference_number: m.reference_number,
      title: m.title,
      status: m.status,
      court: m.court,
      client_name: clientMap.get(m.client_id) ?? "",
    }));

  const matchedDocuments = ((docsData ?? []) as DocumentRecord[])
    .filter((d) => {
      if (d.deleted_at) return false;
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
