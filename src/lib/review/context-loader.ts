import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  Client,
  Contact,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  MatterInstance,
  MatterParty,
  Profile,
} from "@/types/database";
import {
  JURISDICTION_LABELS,
  MATTER_INSTANCE_STAGE_LABELS,
  MATTER_PARTY_ROLE_LABELS,
} from "@/lib/crm/constants";

export interface AuthorizedSourceDocument {
  id: string;
  name: string;
  category: string;
  folder: string;
  createdAt: string;
  extractedText: string;
}

export interface AuthorizedPartyInfo {
  role: string;
  roleLabel: string;
  fullName: string;
  taxId?: string;
  barNumber?: string;
  organization?: string;
  externalReference?: string;
}

export interface AuthorizedMatterContext {
  matterId: string;
  referenceNumber: string;
  title: string;
  jurisdiction: string;
  jurisdictionLabel: string;
  court: string;
  caseNumber: string;
  nig: string;
  proceduralPhase: string;
  procedureType: string;
  clientPosition: string;
  claimAmount: number | null;
  openedAt: string;
  opposingParty: string;
  opposingCounsel: string;
  procurator: string;
  accessLevel: "despacho" | "reservado";
  client: {
    id: string;
    fullName: string;
    clientType: string;
    taxId: string;
    address: string;
    city: string;
    email: string;
    phone: string;
  } | null;
  lawyer: {
    fullName: string;
    firmName: string;
    barNumber: string;
    barAssociation: string;
    firmCity: string;
  } | null;
  parties: AuthorizedPartyInfo[];
  currentInstance: {
    stageType: string;
    stageLabel: string;
    court: string;
    caseNumber: string;
    startedAt: string;
  } | null;
  relevantDates: Array<{
    label: string;
    date: string;
    source: string;
  }>;
  recentActivities: Array<{
    date: string;
    type: string;
    title: string;
    body: string;
  }>;
  aiMemory: {
    facts: string;
    strategy: string;
    instructions: string;
  };
  sourceDocuments: AuthorizedSourceDocument[];
}

export interface MatterAccessCheckInput {
  matter: Pick<Matter, "user_id" | "access_level" | "authorized_members">;
  actorUserId: string;
  actorName?: string;
  actorEmail?: string;
}

/**
 * Verifica explícitamente el aislamiento entre despachos (user_id) y el control
 * de acceso de expedientes marcados como «reservado».
 */
export function canUserAccessMatterContext(
  input: MatterAccessCheckInput
): { allowed: boolean; reason?: string } {
  const { matter, actorUserId, actorName = "", actorEmail = "" } = input;

  if (!matter.user_id || matter.user_id !== actorUserId) {
    return {
      allowed: false,
      reason: "No tienes permisos para acceder a este expediente.",
    };
  }

  if (matter.access_level === "reservado") {
    const members = Array.isArray(matter.authorized_members)
      ? matter.authorized_members
          .map((m) => m.trim().toLowerCase())
          .filter(Boolean)
      : [];

    if (members.length > 0) {
      const normalizedActorName = actorName.trim().toLowerCase();
      const normalizedActorEmail = actorEmail.trim().toLowerCase();
      const isListed = members.some(
        (m) =>
          (normalizedActorName && m === normalizedActorName) ||
          (normalizedActorEmail && m === normalizedActorEmail) ||
          m === actorUserId.toLowerCase()
      );
      if (!isListed) {
        return {
          allowed: false,
          reason:
            "Este expediente está marcado como reservado y tu perfil no figura entre los miembros autorizados.",
        };
      }
    }
  }

  return { allowed: true };
}

/**
 * Carga el contexto estrictamente autorizado del expediente y los documentos de
 * contraste seleccionados por el abogado. Nunca accede a registros de otros despachos.
 */
export async function loadAuthorizedReviewContext(params: {
  supabase: SupabaseClient;
  userId: string;
  actorEmail?: string;
  matterId: string;
  targetDocumentId: string;
  selectedSourceDocumentIds?: string[];
}): Promise<{
  ok: boolean;
  context?: AuthorizedMatterContext;
  error?: string;
  statusCode?: number;
}> {
  const {
    supabase,
    userId,
    actorEmail = "",
    matterId,
    targetDocumentId,
    selectedSourceDocumentIds = [],
  } = params;

  const [matterRes, profileRes] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .eq("id", matterId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "full_name, firm_name, bar_number, bar_association, firm_city"
      )
      .eq("id", userId)
      .maybeSingle(),
  ]);

  if (matterRes.error || !matterRes.data) {
    return {
      ok: false,
      error: "Expediente no encontrado o sin acceso autorizado.",
      statusCode: 404,
    };
  }

  const matter = matterRes.data as Matter;
  const profile = profileRes.data as Partial<Profile> | null;

  const access = canUserAccessMatterContext({
    matter,
    actorUserId: userId,
    actorName: profile?.full_name ?? "",
    actorEmail,
  });

  if (!access.allowed) {
    return {
      ok: false,
      error: access.reason ?? "Sin acceso autorizado al expediente.",
      statusCode: 403,
    };
  }

  const [
    clientRes,
    partiesRes,
    instancesRes,
    activitiesRes,
    deadlinesRes,
    docsRes,
    contactsRes,
  ] = await Promise.all([
    matter.client_id
      ? supabase
          .from("clients")
          .select("*")
          .eq("id", matter.client_id)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("matter_parties")
      .select("*")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("matter_instances")
      .select("*")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("matter_activities")
      .select("*")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false })
      .limit(20),
    supabase
      .from("deadlines")
      .select("*")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("due_date", { ascending: true })
      .limit(20),
    supabase
      .from("documents")
      .select("id, name, category, folder, created_at, extracted_text, deleted_at, user_id")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("contacts")
      .select("id, full_name, tax_id, bar_number, organization")
      .eq("user_id", userId)
      .limit(200),
  ]);

  const client = (clientRes.data as Client | null) ?? null;
  const rawParties = partiesRes.error
    ? []
    : ((partiesRes.data ?? []) as MatterParty[]);
  const rawInstances = instancesRes.error
    ? []
    : ((instancesRes.data ?? []) as MatterInstance[]);
  const rawActivities = activitiesRes.error
    ? []
    : ((activitiesRes.data ?? []) as MatterActivity[]);
  const rawDeadlines = deadlinesRes.error
    ? []
    : ((deadlinesRes.data ?? []) as Deadline[]).filter((d) => !d.deleted_at);
  const rawDocs = docsRes.error
    ? []
    : ((docsRes.data ?? []) as DocumentRecord[]).filter(
        (d) => !d.deleted_at && d.id !== targetDocumentId && d.user_id === userId
      );
  const contactsMap = new Map<string, Partial<Contact>>();
  if (!contactsRes.error && Array.isArray(contactsRes.data)) {
    for (const c of contactsRes.data as Partial<Contact>[]) {
      if (c.id) contactsMap.set(c.id, c);
    }
  }

  // Seleccionar documentos de contraste: si el usuario eligió explícitamente, filtrar a esos (solo dentro de los autorizados del expediente)
  const selectedSet = new Set(selectedSourceDocumentIds);
  const contrastDocs =
    selectedSet.size > 0
      ? rawDocs.filter((d) => selectedSet.has(d.id))
      : rawDocs;

  const sourceDocuments: AuthorizedSourceDocument[] = contrastDocs
    .slice(0, 15)
    .map((d) => ({
      id: d.id,
      name: d.name,
      category: d.category,
      folder: d.folder || "General",
      createdAt: d.created_at,
      extractedText: String(d.extracted_text ?? "").slice(0, 12_000),
    }));

  const currentInst =
    rawInstances.find((i) => i.is_current) ?? rawInstances[0] ?? null;

  const parties: AuthorizedPartyInfo[] = rawParties.map((p) => {
    const linkedContact = p.contact_id ? contactsMap.get(p.contact_id) : undefined;
    return {
      role: p.role,
      roleLabel: MATTER_PARTY_ROLE_LABELS[p.role] ?? p.role,
      fullName: p.full_name,
      taxId: linkedContact?.tax_id || undefined,
      barNumber: linkedContact?.bar_number || undefined,
      organization: linkedContact?.organization || undefined,
      externalReference: p.external_reference || undefined,
    };
  });

  // Fechas relevantes del expediente
  const relevantDates: AuthorizedMatterContext["relevantDates"] = [];
  if (matter.opened_at) {
    relevantDates.push({
      label: "Apertura del expediente",
      date: matter.opened_at.slice(0, 10),
      source: `Ficha expediente ${matter.reference_number}`,
    });
  }
  if (currentInst?.started_at) {
    relevantDates.push({
      label: `Inicio instancia (${MATTER_INSTANCE_STAGE_LABELS[currentInst.stage_type] ?? currentInst.stage_type})`,
      date: currentInst.started_at.slice(0, 10),
      source: `Instancia actual (${matter.reference_number})`,
    });
  }
  for (const dl of rawDeadlines.slice(0, 8)) {
    relevantDates.push({
      label: dl.title,
      date: dl.due_date.slice(0, 10),
      source: `Plazo/tarea del expediente (${dl.status})`,
    });
  }
  for (const act of rawActivities.slice(0, 8)) {
    relevantDates.push({
      label: act.title,
      date: act.occurred_at.slice(0, 10),
      source: `Bitácora (${act.activity_type})`,
    });
  }

  const context: AuthorizedMatterContext = {
    matterId: matter.id,
    referenceNumber: matter.reference_number,
    title: matter.title,
    jurisdiction: matter.jurisdiction,
    jurisdictionLabel:
      JURISDICTION_LABELS[matter.jurisdiction] ?? matter.jurisdiction,
    court: currentInst?.court || matter.court || "",
    caseNumber: currentInst?.case_number || matter.case_number || "",
    nig: matter.nig || "",
    proceduralPhase: matter.procedural_phase || "",
    procedureType: matter.procedure_type || "",
    clientPosition: matter.client_position || "",
    claimAmount:
      typeof matter.claim_amount === "number" ? matter.claim_amount : null,
    openedAt: matter.opened_at ? matter.opened_at.slice(0, 10) : "",
    opposingParty: matter.opposing_party || "",
    opposingCounsel: matter.opposing_counsel || "",
    procurator: matter.procurator || "",
    accessLevel: matter.access_level ?? "despacho",
    client: client
      ? {
          id: client.id,
          fullName: client.full_name,
          clientType: client.client_type,
          taxId: client.tax_id || "",
          address: client.address || "",
          city: client.city || "",
          email: client.email || "",
          phone: client.phone || "",
        }
      : null,
    lawyer: profile
      ? {
          fullName: profile.full_name ?? "",
          firmName: profile.firm_name ?? "",
          barNumber: profile.bar_number ?? "",
          barAssociation: profile.bar_association ?? "",
          firmCity: profile.firm_city ?? "",
        }
      : null,
    parties,
    currentInstance: currentInst
      ? {
          stageType: currentInst.stage_type,
          stageLabel:
            MATTER_INSTANCE_STAGE_LABELS[currentInst.stage_type] ??
            currentInst.stage_type,
          court: currentInst.court || matter.court || "",
          caseNumber: currentInst.case_number || matter.case_number || "",
          startedAt: currentInst.started_at
            ? currentInst.started_at.slice(0, 10)
            : "",
        }
      : null,
    relevantDates,
    recentActivities: rawActivities.slice(0, 10).map((a) => ({
      date: a.occurred_at.slice(0, 10),
      type: a.activity_type,
      title: a.title,
      body: a.body.slice(0, 500),
    })),
    aiMemory: {
      facts: (matter.ai_facts ?? "").slice(0, 4000),
      strategy: (matter.ai_strategy ?? "").slice(0, 2000),
      instructions: (matter.ai_instructions ?? "").slice(0, 1500),
    },
    sourceDocuments,
  };

  return { ok: true, context };
}
