"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  customFieldDefinitionSchema,
  matterActivitySchema,
  matterAdvanceInstanceSchema,
  matterAiMemorySchema,
  matterFinanceEntrySchema,
  matterPartySchema,
  matterSchema,
  matterTeamNoteSchema,
  type CustomFieldDefinitionInput,
  type MatterActivityFormInput,
  type MatterAdvanceInstanceInput,
  type MatterAiMemoryInput,
  type MatterFinanceEntryInput,
  type MatterFormInput,
  type MatterPartyFormInput,
} from "@/lib/validation/crm";
import {
  MATTER_INSTANCE_STAGE_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import type { CrmActionResult } from "./clients";
import { syncMatterPartiesToContacts } from "./contacts";
import type {
  ContactType,
  EngagementStatus,
  MatterAccessLevel,
  MatterFinanceEntry,
  MatterPartyRole,
  MatterStatus,
} from "@/types/database";
import { computeEntryEffectiveAmount } from "@/lib/legal/matter-tools";

const MISSING_006_MSG =
  "Ejecuta primero la migración supabase/migrations/006_matters_complete.sql en Supabase SQL Editor para habilitar esta función.";

function isMissingSchemaError(
  err: { code?: string; message?: string } | null
): boolean {
  if (!err) return false;
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  return (
    code === "42703" ||
    code === "42P01" ||
    code === "PGRST204" ||
    code === "PGRST205" ||
    msg.includes("column") ||
    msg.includes("does not exist") ||
    msg.includes("schema cache")
  );
}

async function requireVerifiedLawyer() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { supabase, user: null, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { supabase, user: null, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      supabase,
      user: null,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }
  return { supabase, user, error: null };
}

async function generateNextReferenceNumber(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `${year}/`;

  const { data } = await supabase
    .from("matters")
    .select("reference_number")
    .eq("user_id", userId)
    .like("reference_number", `${prefix}%`);

  let maxNum = 0;
  for (const row of data ?? []) {
    const suffix = row.reference_number.slice(prefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxNum) {
      maxNum = num;
    }
  }

  return `${prefix}${String(maxNum + 1).padStart(4, "0")}`;
}

export async function createMatterAction(
  input: MatterFormInput
): Promise<CrmActionResult<{ id: string }>> {
  const parsed = matterSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los campos del expediente.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  let resolvedClientId = parsed.data.clientId?.trim() || "";

  // Alta rápida de cliente al vuelo si el abogado escribió un cliente nuevo
  if (!resolvedClientId) {
    if (!parsed.data.newClientName || parsed.data.newClientName.length < 2) {
      return {
        ok: false,
        error:
          "Selecciona un cliente existente o indica el nombre del nuevo cliente.",
      };
    }

    const { data: existingClient } = await supabase
      .from("clients")
      .select("id, full_name")
      .eq("user_id", user.id)
      .ilike("tax_id", parsed.data.newClientTaxId)
      .maybeSingle();

    if (existingClient) {
      return {
        ok: false,
        error: `Ya existe un cliente registrado con el DNI/CIF/NIE ${parsed.data.newClientTaxId} (${existingClient.full_name}). Selecciónalo en la lista.`,
      };
    }

    const { data: createdClient, error: clientError } = await supabase
      .from("clients")
      .insert({
        user_id: user.id,
        full_name: parsed.data.newClientName,
        tax_id: parsed.data.newClientTaxId,
        client_type: "individual",
        status: "active",
      })
      .select("id")
      .single();

    if (clientError || !createdClient) {
      return {
        ok: false,
        error: formatDbError("No se pudo crear el cliente nuevo.", clientError),
      };
    }
    resolvedClientId = createdClient.id;
  }

  const referenceNumber =
    parsed.data.referenceNumber ||
    (await generateNextReferenceNumber(supabase, user.id));

  let responsibleName = parsed.data.responsibleName;
  if (!responsibleName) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    responsibleName = prof?.full_name?.trim() || "";
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const openedAt = parsed.data.openedAt || todayIso;

  const basePayload = {
    user_id: user.id,
    client_id: resolvedClientId,
    reference_number: referenceNumber,
    title: parsed.data.title,
    jurisdiction: parsed.data.jurisdiction,
    status: parsed.data.status,
    court: parsed.data.court,
    case_number: parsed.data.caseNumber,
    nig: parsed.data.nig,
    opposing_party: parsed.data.opposingParty,
    opposing_counsel: parsed.data.opposingCounsel,
    procurator: parsed.data.procurator,
    procedural_phase: parsed.data.proceduralPhase,
    description: parsed.data.description,
  };

  const extendedPayload = {
    ...basePayload,
    subject_area: parsed.data.subjectArea,
    procedure_type: parsed.data.procedureType,
    client_position: parsed.data.clientPosition,
    claim_amount: parsed.data.claimAmount,
    opened_at: openedAt,
    fee_type: parsed.data.feeType,
    fee_amount: parsed.data.feeAmount,
    budgeted_hours: parsed.data.budgetedHours,
    engagement_status: parsed.data.engagementStatus,
    responsible_name: responsibleName,
    custom_fields: parsed.data.customFields,
  };

  let { data: matter, error } = await supabase
    .from("matters")
    .insert(extendedPayload)
    .select("id")
    .single();

  if (error && isMissingSchemaError(error)) {
    const retry = await supabase
      .from("matters")
      .insert(basePayload)
      .select("id")
      .single();
    matter = retry.data;
    error = retry.error;
  }

  if (error || !matter) {
    if (error?.code === "23505") {
      return {
        ok: false,
        error: `Ya existe un expediente con la referencia ${referenceNumber}.`,
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo crear el expediente.", error),
    };
  }

  // Registrar apertura en bitácora automáticamente
  await supabase.from("matter_activities").insert({
    user_id: user.id,
    matter_id: matter.id,
    activity_type: "nota",
    title: "Apertura de expediente",
    body:
      parsed.data.description || `Expediente ${referenceNumber} dado de alta.`,
    occurred_at: `${openedAt}T12:00:00.000Z`,
  });

  // Crear primera instancia en curso (si la migración 006 está activa)
  if (parsed.data.jurisdiction !== "extrajudicial") {
    await supabase.from("matter_instances").insert({
      user_id: user.id,
      matter_id: matter.id,
      stage_type:
        parsed.data.jurisdiction === "administrativa"
          ? "via_administrativa"
          : "primera_instancia",
      court: parsed.data.court,
      case_number: parsed.data.caseNumber,
      is_current: true,
      started_at: openedAt,
    });
  }

  // Si era un cliente potencial, pasa automáticamente a activo
  await supabase
    .from("clients")
    .update({ status: "active" })
    .eq("id", resolvedClientId)
    .eq("user_id", user.id)
    .eq("status", "potential");

  // Enlazar partes iniciales en Contactos y en matter_parties
  await syncMatterPartiesToContacts(supabase, user.id, {
    opposingParty: parsed.data.opposingParty,
    opposingCounsel: parsed.data.opposingCounsel,
    procurator: parsed.data.procurator,
    court: parsed.data.court,
    matterRef: referenceNumber,
  });

  const initialParties: Array<{ role: MatterPartyRole; name: string }> = [];
  if (parsed.data.opposingParty) {
    initialParties.push({
      role: "parte_contraria",
      name: parsed.data.opposingParty,
    });
  }
  if (parsed.data.opposingCounsel) {
    initialParties.push({
      role: "abogado_contrario",
      name: parsed.data.opposingCounsel,
    });
  }
  if (parsed.data.procurator) {
    initialParties.push({ role: "procurador", name: parsed.data.procurator });
  }
  if (initialParties.length > 0) {
    const { data: contactsList } = await supabase
      .from("contacts")
      .select("id, full_name")
      .eq("user_id", user.id);
    const contactByNorm = new Map(
      (contactsList ?? []).map((c) => [normalizeSearchText(c.full_name), c.id])
    );

    await supabase.from("matter_parties").insert(
      initialParties.map((p) => ({
        user_id: user.id,
        matter_id: matter.id,
        role: p.role,
        full_name: p.name,
        contact_id: contactByNorm.get(normalizeSearchText(p.name)) ?? null,
      }))
    );
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${resolvedClientId}`);
  return { ok: true, data: { id: matter.id } };
}

export async function updateMatterAction(
  matterId: string,
  input: MatterFormInput
): Promise<CrmActionResult> {
  const parsed = matterSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los campos del expediente.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const basePayload: Record<string, unknown> = {
    title: parsed.data.title,
    jurisdiction: parsed.data.jurisdiction,
    status: parsed.data.status,
    court: parsed.data.court,
    case_number: parsed.data.caseNumber,
    nig: parsed.data.nig,
    opposing_party: parsed.data.opposingParty,
    opposing_counsel: parsed.data.opposingCounsel,
    procurator: parsed.data.procurator,
    procedural_phase: parsed.data.proceduralPhase,
    description: parsed.data.description,
  };

  if (parsed.data.referenceNumber) {
    basePayload.reference_number = parsed.data.referenceNumber;
  }
  if (parsed.data.clientId) {
    basePayload.client_id = parsed.data.clientId;
  }

  const extendedPayload: Record<string, unknown> = {
    ...basePayload,
    subject_area: parsed.data.subjectArea,
    procedure_type: parsed.data.procedureType,
    client_position: parsed.data.clientPosition,
    claim_amount: parsed.data.claimAmount,
    fee_type: parsed.data.feeType,
    fee_amount: parsed.data.feeAmount,
    budgeted_hours: parsed.data.budgetedHours,
    engagement_status: parsed.data.engagementStatus,
    responsible_name: parsed.data.responsibleName,
    custom_fields: parsed.data.customFields,
  };
  if (parsed.data.openedAt) {
    extendedPayload.opened_at = parsed.data.openedAt;
  }

  let { error } = await supabase
    .from("matters")
    .update(extendedPayload)
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error && isMissingSchemaError(error)) {
    const retry = await supabase
      .from("matters")
      .update(basePayload)
      .eq("id", matterId)
      .eq("user_id", user.id);
    error = retry.error;
  }

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        error: "Ya existe otro expediente con ese número de referencia.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el expediente.", error),
    };
  }

  // Sincronizar órgano/autos en la instancia actual si existe
  await supabase
    .from("matter_instances")
    .update({
      court: parsed.data.court,
      case_number: parsed.data.caseNumber,
    })
    .eq("matter_id", matterId)
    .eq("user_id", user.id)
    .eq("is_current", true);

  await syncMatterPartiesToContacts(supabase, user.id, {
    opposingParty: parsed.data.opposingParty,
    opposingCounsel: parsed.data.opposingCounsel,
    procurator: parsed.data.procurator,
    court: parsed.data.court,
    matterRef: parsed.data.referenceNumber || undefined,
  });

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

export async function updateMatterStatusAction(
  matterId: string,
  status: MatterStatus
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .update({ status })
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: "No se pudo cambiar el estado del expediente." };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Envía un expediente a la papelera durante 30 días («Eliminar» en Despachator) */
export async function trashMatterAction(
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) {
      return deleteMatterAction(matterId);
    }
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el expediente a la papelera.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/clientes");
  return { ok: true };
}

export async function trashMattersBatchAction(
  matterIds: string[]
): Promise<CrmActionResult<{ trashedCount: number }>> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const cleanIds = Array.from(new Set(matterIds.filter(Boolean)));
  if (cleanIds.length === 0) {
    return { ok: false, error: "Selecciona al menos un expediente." };
  }

  const { error } = await supabase
    .from("matters")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", cleanIds)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) {
      return { ok: false, error: MISSING_006_MSG };
    }
    return {
      ok: false,
      error: formatDbError("No se pudieron retirar los expedientes.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  return { ok: true, data: { trashedCount: cleanIds.length } };
}

/** Restaura un expediente desde la papelera */
export async function restoreMatterAction(
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .update({ deleted_at: null })
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo restaurar el expediente.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Eliminación definitiva desde la papelera */
export async function deleteMatterAction(
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .delete()
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: "No se pudo eliminar el expediente." };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath("/app/clientes");
  return { ok: true };
}

/** Unir dos expedientes duplicados conservando la ficha elegida */
export async function mergeDuplicateMattersAction(
  keepMatterId: string,
  mergeMatterId: string
): Promise<CrmActionResult> {
  if (!keepMatterId || !mergeMatterId || keepMatterId === mergeMatterId) {
    return { ok: false, error: "Selecciona dos expedientes distintos para unir." };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const [{ data: keepMatter }, { data: mergeMatter }] = await Promise.all([
    supabase
      .from("matters")
      .select("*")
      .eq("id", keepMatterId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("matters")
      .select("*")
      .eq("id", mergeMatterId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  if (!keepMatter || !mergeMatter) {
    return { ok: false, error: "No se localizaron ambos expedientes." };
  }

  // Reasignar registros hijos al expediente conservado
  await Promise.all([
    supabase
      .from("matter_activities")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("documents")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("deadlines")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("matter_parties")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("matter_finance_entries")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("matter_team_notes")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
    supabase
      .from("client_messages")
      .update({ matter_id: keepMatterId })
      .eq("matter_id", mergeMatterId)
      .eq("user_id", user.id),
  ]);

  // Pasar instancias del expediente fusionado como archivadas para no violar el índice único de instancia actual
  await supabase
    .from("matter_instances")
    .update({ is_current: false, matter_id: keepMatterId })
    .eq("matter_id", mergeMatterId)
    .eq("user_id", user.id);

  // Rellenar campos vacíos de la ficha conservada con los de la ficha absorbida
  const fillPatch: Record<string, unknown> = {
    court: keepMatter.court || mergeMatter.court || "",
    case_number: keepMatter.case_number || mergeMatter.case_number || "",
    nig: keepMatter.nig || mergeMatter.nig || "",
    opposing_party: keepMatter.opposing_party || mergeMatter.opposing_party || "",
    opposing_counsel:
      keepMatter.opposing_counsel || mergeMatter.opposing_counsel || "",
    procurator: keepMatter.procurator || mergeMatter.procurator || "",
    procedural_phase:
      keepMatter.procedural_phase || mergeMatter.procedural_phase || "",
    description:
      keepMatter.description && mergeMatter.description
        ? `${keepMatter.description}\n\n[Unido desde ${mergeMatter.reference_number}]: ${mergeMatter.description}`
        : keepMatter.description || mergeMatter.description || "",
  };

  await supabase
    .from("matters")
    .update(fillPatch)
    .eq("id", keepMatterId)
    .eq("user_id", user.id);

  await supabase.from("matter_activities").insert({
    user_id: user.id,
    matter_id: keepMatterId,
    activity_type: "nota",
    title: `Unión con expediente duplicado ${mergeMatter.reference_number}`,
    body: `Se han unificado actuaciones, documentos, plazos y partidas desde «${mergeMatter.title}» (${mergeMatter.reference_number}).`,
  });

  // Enviar la ficha absorbida a la papelera (o eliminar si aún no está 006)
  const { error: trashErr } = await supabase
    .from("matters")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", mergeMatterId)
    .eq("user_id", user.id);

  if (trashErr && isMissingSchemaError(trashErr)) {
    await supabase
      .from("matters")
      .delete()
      .eq("id", mergeMatterId)
      .eq("user_id", user.id);
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${keepMatterId}`);
  return { ok: true };
}

/** Marca dos expedientes sugeridos como «Son distintos» para que no vuelvan a proponerse */
export async function dismissDuplicateMattersAction(
  matterAId: string,
  matterBId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: row } = await supabase
    .from("matters")
    .select("dismissed_duplicate_ids")
    .eq("id", matterAId)
    .eq("user_id", user.id)
    .maybeSingle();

  const current = Array.isArray(
    (row as { dismissed_duplicate_ids?: string[] } | null)?.dismissed_duplicate_ids
  )
    ? ((row as { dismissed_duplicate_ids: string[] }).dismissed_duplicate_ids ?? [])
    : [];

  if (!current.includes(matterBId)) {
    const { error } = await supabase
      .from("matters")
      .update({ dismissed_duplicate_ids: [...current, matterBId] })
      .eq("id", matterAId)
      .eq("user_id", user.id);

    if (error) {
      if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
      return {
        ok: false,
        error: formatDbError("No se pudo guardar el descarte.", error),
      };
    }
  }

  revalidatePath("/app/expedientes");
  return { ok: true };
}

export async function addMatterActivityAction(
  input: MatterActivityFormInput
): Promise<CrmActionResult> {
  const parsed = matterActivitySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los datos de la actuación.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const occurredAt = parsed.data.occurredAt
    ? new Date(parsed.data.occurredAt).toISOString()
    : new Date().toISOString();

  const extendedInsert: Record<string, unknown> = {
    user_id: user.id,
    matter_id: parsed.data.matterId,
    activity_type: parsed.data.activityType,
    title: parsed.data.title,
    body: parsed.data.body,
    duration_minutes: parsed.data.durationMinutes,
    ...(parsed.data.visibleToClient ? { visible_to_client: true } : {}),
    occurred_at: occurredAt,
  };

  let { data: insertedAct, error } = await supabase
    .from("matter_activities")
    .insert(extendedInsert)
    .select("id")
    .single();

  if (error) {
    // Fallback si aún no se ejecutó 006 (columna duration_minutes o nuevos tipos de activity_type)
    const legacyTypes = new Set([
      "nota",
      "actuacion",
      "llamada",
      "escrito",
      "notificacion",
      "ia",
    ]);
    const safeType = legacyTypes.has(parsed.data.activityType)
      ? parsed.data.activityType
      : "actuacion";
    const retry = await supabase
      .from("matter_activities")
      .insert({
        user_id: user.id,
        matter_id: parsed.data.matterId,
        activity_type: safeType,
        title: parsed.data.title,
        body: parsed.data.durationMinutes
          ? `${parsed.data.body ? `${parsed.data.body}\n` : ""}(Tiempo dedicado: ${parsed.data.durationMinutes} min)`
          : parsed.data.body,
        ...(parsed.data.visibleToClient ? { visible_to_client: true } : {}),
        occurred_at: occurredAt,
      })
      .select("id")
      .single();
    insertedAct = retry.data;
    error = retry.error;
  }

  if (error) {
    return { ok: false, error: "No se pudo registrar la actuación." };
  }

  // Si indicó «Tiempo dedicado (minutos)», apuntar automáticamente en Horas del expediente listo para facturar
  if (parsed.data.durationMinutes && parsed.data.durationMinutes > 0) {
    const { data: matterRow } = await supabase
      .from("matters")
      .select("fee_type, fee_amount")
      .eq("id", parsed.data.matterId)
      .eq("user_id", user.id)
      .maybeSingle();

    const rate =
      (matterRow as { fee_type?: string; fee_amount?: number | null } | null)
        ?.fee_type === "horas" &&
      Number(
        (matterRow as { fee_amount?: number | null } | null)?.fee_amount ?? 0
      ) > 0
        ? Number((matterRow as { fee_amount?: number | null }).fee_amount)
        : 0;
    const computedAmount =
      rate > 0
        ? Math.round(((parsed.data.durationMinutes / 60) * rate) * 100) / 100
        : 0;

    await supabase.from("matter_finance_entries").insert({
      user_id: user.id,
      matter_id: parsed.data.matterId,
      activity_id: insertedAct?.id ?? null,
      entry_type: "tiempo",
      concept: parsed.data.title,
      entry_date: occurredAt.slice(0, 10),
      minutes: parsed.data.durationMinutes,
      hourly_rate: rate,
      amount: computedAmount,
      billable: true,
      billed: false,
    });
  }

  await supabase
    .from("matters")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", parsed.data.matterId)
    .eq("user_id", user.id);

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  return { ok: true };
}

export async function deleteMatterActivityAction(
  activityId: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matter_activities")
    .delete()
    .eq("id", activityId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: "No se pudo eliminar la entrada." };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Añadir parte o cliente adicional al expediente, enlazando o creando en Contactos */
export async function addMatterPartyAction(
  input: MatterPartyFormInput
): Promise<CrmActionResult> {
  const parsed = matterPartySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos de la parte.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  let resolvedName = parsed.data.fullName;
  let resolvedContactId = parsed.data.contactId ?? null;
  const resolvedClientId =
    parsed.data.role === "cliente_adicional"
      ? parsed.data.additionalClientId ?? null
      : null;

  if (parsed.data.role === "cliente_adicional" && resolvedClientId) {
    const { data: cl } = await supabase
      .from("clients")
      .select("full_name")
      .eq("id", resolvedClientId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!cl) {
      return { ok: false, error: "No se encontró la ficha del cliente adicional." };
    }
    resolvedName = cl.full_name;
    resolvedContactId = null;
  } else if (!resolvedContactId && resolvedName) {
    // Buscar en Contactos o dar de alta automáticamente su ficha
    const { data: existingContacts } = await supabase
      .from("contacts")
      .select("id, full_name")
      .eq("user_id", user.id);

    const normTarget = normalizeSearchText(resolvedName);
    const found = (existingContacts ?? []).find(
      (c) => normalizeSearchText(c.full_name) === normTarget
    );

    if (found) {
      resolvedContactId = found.id;
    } else {
      const roleToContactType: Record<string, ContactType> = {
        parte_contraria: "parte_contraria",
        abogado_contrario: "abogado_contrario",
        procurador: "procurador",
        perito: "perito",
        notario: "notario",
        juzgado: "juzgado",
        otro: "otro",
      };
      const { data: createdContact } = await supabase
        .from("contacts")
        .insert({
          user_id: user.id,
          contact_type: roleToContactType[parsed.data.role] ?? "otro",
          full_name: resolvedName,
          notes: parsed.data.notes || "",
        })
        .select("id")
        .single();
      if (createdContact) {
        resolvedContactId = createdContact.id;
      }
    }
  }

  const { error } = await supabase.from("matter_parties").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    role: parsed.data.role,
    full_name: resolvedName,
    contact_id: resolvedContactId,
    additional_client_id: resolvedClientId,
    external_reference: parsed.data.externalReference,
    notes: parsed.data.notes,
  });

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo añadir la parte al expediente.", error),
    };
  }

  // Sincronizar campos rápidos principales de matters si estaban vacíos
  const { data: matterRow } = await supabase
    .from("matters")
    .select("opposing_party, opposing_counsel, procurator")
    .eq("id", parsed.data.matterId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (matterRow) {
    const quickPatch: Record<string, string> = {};
    if (parsed.data.role === "parte_contraria" && !matterRow.opposing_party) {
      quickPatch.opposing_party = resolvedName;
    }
    if (
      parsed.data.role === "abogado_contrario" &&
      !matterRow.opposing_counsel
    ) {
      quickPatch.opposing_counsel = resolvedName;
    }
    if (parsed.data.role === "procurador" && !matterRow.procurator) {
      quickPatch.procurator = resolvedName;
    }
    if (Object.keys(quickPatch).length > 0) {
      await supabase
        .from("matters")
        .update(quickPatch)
        .eq("id", parsed.data.matterId)
        .eq("user_id", user.id);
    }
  }

  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  revalidatePath("/app/contactos");
  revalidatePath("/app/conflictos");
  return { ok: true };
}

/** Quita una parte del expediente sin borrar su ficha en Contactos ni en Clientes */
export async function removeMatterPartyAction(
  partyId: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matter_parties")
    .delete()
    .eq("id", partyId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo quitar la parte del expediente.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** «Pasar a otra instancia»: archiva la actual con resultado/costas/firmeza y abre la nueva */
export async function advanceMatterInstanceAction(
  input: MatterAdvanceInstanceInput
): Promise<CrmActionResult> {
  const parsed = matterAdvanceInstanceSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los datos de la nueva instancia.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const todayIso = new Date().toISOString().slice(0, 10);
  const startedAt = parsed.data.startedAt || todayIso;

  // Leer expediente e instancia actual para conservar autos anteriores si aún no había fila en matter_instances
  const [{ data: matterRow }, { data: currentInst }] = await Promise.all([
    supabase
      .from("matters")
      .select("court, case_number, procedural_phase")
      .eq("id", parsed.data.matterId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("matter_instances")
      .select("id")
      .eq("matter_id", parsed.data.matterId)
      .eq("user_id", user.id)
      .eq("is_current", true)
      .maybeSingle(),
  ]);

  if (currentInst?.id) {
    const { error: archErr } = await supabase
      .from("matter_instances")
      .update({
        is_current: false,
        ended_at: startedAt,
        outcome: parsed.data.previousOutcome,
        costs_ruling: parsed.data.previousCostsRuling,
        is_final: parsed.data.previousIsFinal,
      })
      .eq("id", currentInst.id)
      .eq("user_id", user.id);

    if (archErr) {
      if (isMissingSchemaError(archErr)) return { ok: false, error: MISSING_006_MSG };
      return {
        ok: false,
        error: formatDbError("No se pudo archivar la instancia anterior.", archErr),
      };
    }
  } else if (matterRow && (matterRow.court || matterRow.case_number)) {
    // Crear registro histórico de la primera instancia que termina
    await supabase.from("matter_instances").insert({
      user_id: user.id,
      matter_id: parsed.data.matterId,
      stage_type: "primera_instancia",
      court: matterRow.court || "",
      case_number: matterRow.case_number || "",
      is_current: false,
      ended_at: startedAt,
      outcome: parsed.data.previousOutcome,
      costs_ruling: parsed.data.previousCostsRuling,
      is_final: parsed.data.previousIsFinal,
    });
  }

  const { error: newErr } = await supabase.from("matter_instances").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    stage_type: parsed.data.newStageType,
    court: parsed.data.newCourt,
    case_number: parsed.data.newCaseNumber,
    is_current: true,
    started_at: startedAt,
    notes: parsed.data.notes,
  });

  if (newErr) {
    if (isMissingSchemaError(newErr)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo abrir la nueva instancia.", newErr),
    };
  }

  const stageLabel =
    MATTER_INSTANCE_STAGE_LABELS[parsed.data.newStageType] ??
    parsed.data.newStageType;

  await supabase
    .from("matters")
    .update({
      court: parsed.data.newCourt,
      case_number: parsed.data.newCaseNumber || matterRow?.case_number || "",
      procedural_phase: stageLabel,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.matterId)
    .eq("user_id", user.id);

  const summaryParts = [
    parsed.data.previousOutcome
      ? `Resultado instancia anterior: ${parsed.data.previousOutcome}.`
      : "",
    parsed.data.previousCostsRuling
      ? `Costas: ${parsed.data.previousCostsRuling}.`
      : "",
    `Firmeza: ${parsed.data.previousIsFinal ? "Sí" : "No"}.`,
    `Nuevo órgano: ${parsed.data.newCourt}${
      parsed.data.newCaseNumber ? ` (Autos ${parsed.data.newCaseNumber})` : ""
    }.`,
  ]
    .filter(Boolean)
    .join(" ");

  await supabase.from("matter_activities").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    activity_type: "nota",
    title: `Paso a nueva instancia: ${stageLabel}`,
    body: summaryParts,
  });

  revalidatePath("/app/expedientes");
  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  return { ok: true };
}

/** Guarda hechos relevantes, estrategia e instrucciones de «Memoria y escritos» */
export async function updateMatterAiMemoryAction(
  input: MatterAiMemoryInput
): Promise<CrmActionResult> {
  const parsed = matterAiMemorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Datos de memoria no válidos.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .update({
      ai_facts: parsed.data.aiFacts,
      ai_strategy: parsed.data.aiStrategy,
      ai_instructions: parsed.data.aiInstructions,
    })
    .eq("id", parsed.data.matterId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo guardar la memoria del expediente.", error),
    };
  }

  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  return { ok: true };
}

export async function updateMatterEngagementStatusAction(
  matterId: string,
  engagementStatus: EngagementStatus
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matters")
    .update({ engagement_status: engagementStatus })
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar la hoja de encargo.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Conversación interna del equipo en la ficha del expediente (invisible al cliente) */
export async function addMatterTeamNoteAction(
  matterId: string,
  body: string
): Promise<CrmActionResult> {
  const parsed = matterTeamNoteSchema.safeParse({ matterId, body });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Escribe el mensaje del equipo.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: prof } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();

  const authorName =
    prof?.full_name?.trim() || user.email?.split("@")[0] || "Abogado/a";

  const { error } = await supabase.from("matter_team_notes").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    author_name: authorName,
    body: parsed.data.body,
  });

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el comentario interno.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

export async function deleteMatterTeamNoteAction(
  noteId: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matter_team_notes")
    .delete()
    .eq("id", noteId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo borrar el comentario.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** «Quién puede verlo»: acceso de todo el despacho o reservado a personas concretas */
export async function updateMatterAccessAction(
  matterId: string,
  accessLevel: MatterAccessLevel,
  authorizedMembers: string[]
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const cleanMembers = Array.from(
    new Set(
      authorizedMembers
        .map((m) => m.trim().slice(0, 120))
        .filter(Boolean)
    )
  ).slice(0, 30);

  const { error } = await supabase
    .from("matters")
    .update({
      access_level: accessLevel === "reservado" ? "reservado" : "despacho",
      authorized_members: cleanMembers,
    })
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo guardar la configuración de acceso.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** Horas, gastos/suplidos y provisiones de fondos */
export async function addMatterFinanceEntryAction(
  input: MatterFinanceEntryInput
): Promise<CrmActionResult> {
  const parsed = matterFinanceEntrySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos de la partida.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  if (parsed.data.entryType === "tiempo" && parsed.data.minutes <= 0) {
    return {
      ok: false,
      error: "Indica los minutos dedicados (mayor que 0).",
    };
  }
  if (
    (parsed.data.entryType === "gasto" ||
      parsed.data.entryType === "provision") &&
    parsed.data.amount <= 0
  ) {
    return {
      ok: false,
      error: "Indica un importe mayor que 0 €.",
    };
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const entryDate = parsed.data.entryDate || todayIso;

  const computedAmount =
    parsed.data.entryType === "tiempo"
      ? parsed.data.amount > 0
        ? parsed.data.amount
        : Math.round(
            ((parsed.data.minutes / 60) * parsed.data.hourlyRate) * 100
          ) / 100
      : parsed.data.amount;

  const { error } = await supabase.from("matter_finance_entries").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    entry_type: parsed.data.entryType,
    concept: parsed.data.concept,
    entry_date: entryDate,
    minutes: parsed.data.entryType === "tiempo" ? parsed.data.minutes : 0,
    hourly_rate:
      parsed.data.entryType === "tiempo" ? parsed.data.hourlyRate : 0,
    amount: computedAmount,
    billable:
      parsed.data.entryType === "provision" ? false : parsed.data.billable,
    billed: parsed.data.entryType === "provision",
    invoice_ref:
      parsed.data.entryType === "provision"
        ? `PROV-${entryDate.slice(0, 4)}`
        : "",
  });

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo registrar la partida.", error),
    };
  }

  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  return { ok: true };
}

export async function deleteMatterFinanceEntryAction(
  entryId: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matter_finance_entries")
    .delete()
    .eq("id", entryId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar la partida.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

/** «Facturar lo pendiente»: agrupa las horas y gastos facturables sin facturar en un borrador */
export async function billPendingMatterEntriesAction(
  matterId: string,
  defaultHourlyRate = 0
): Promise<
  CrmActionResult<{
    invoiceRef: string;
    billedCount: number;
    subtotalEur: number;
  }>
> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const [{ data: entriesData, error: listErr }, { data: matterRow }] =
    await Promise.all([
      supabase
        .from("matter_finance_entries")
        .select("*")
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .eq("billable", true)
        .eq("billed", false),
      supabase
        .from("matters")
        .select("reference_number, fee_type, fee_amount")
        .eq("id", matterId)
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudieron leer las partidas pendientes.", listErr),
    };
  }

  const pending = ((entriesData ?? []) as MatterFinanceEntry[]).filter(
    (e) => e.entry_type !== "provision"
  );

  if (pending.length === 0) {
    return {
      ok: false,
      error: "No hay horas ni gastos pendientes de facturar en este expediente.",
    };
  }

  const rate =
    defaultHourlyRate > 0
      ? defaultHourlyRate
      : (matterRow as { fee_type?: string; fee_amount?: number | null } | null)
          ?.fee_type === "horas" &&
        Number((matterRow as { fee_amount?: number | null })?.fee_amount ?? 0) > 0
      ? Number((matterRow as { fee_amount?: number | null }).fee_amount)
      : 0;

  const year = new Date().getFullYear();
  const invoiceRef = `BORR-${year}-${String(Date.now()).slice(-4)}`;

  let subtotalEur = 0;
  for (const item of pending) {
    const eff = computeEntryEffectiveAmount(item, rate);
    subtotalEur += eff;

    await supabase
      .from("matter_finance_entries")
      .update({
        billed: true,
        invoice_ref: invoiceRef,
        hourly_rate:
          item.entry_type === "tiempo" && item.hourly_rate <= 0
            ? rate
            : item.hourly_rate,
        amount: eff,
      })
      .eq("id", item.id)
      .eq("user_id", user.id);
  }

  subtotalEur = Math.round(subtotalEur * 100) / 100;

  await supabase.from("matter_activities").insert({
    user_id: user.id,
    matter_id: matterId,
    activity_type: "nota",
    title: `Borrador de factura generado (${invoiceRef})`,
    body: `${pending.length} partida(s) incluidas por un subtotal de ${subtotalEur.toFixed(
      2
    )} € (IVA aparte).`,
  });

  revalidatePath(`/app/expedientes/${matterId}`);
  return {
    ok: true,
    data: { invoiceRef, billedCount: pending.length, subtotalEur },
  };
}

/** Cambia la carpeta de un documento dentro de un expediente */
export async function updateDocumentFolderAction(
  documentId: string,
  folder: string,
  matterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const cleanFolder = folder.trim().slice(0, 80) || "General";

  const { error } = await supabase
    .from("documents")
    .update({ folder: cleanFolder })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo mover el documento de carpeta.", error),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  revalidatePath("/app/documentos");
  return { ok: true };
}

/** Campos propios del despacho para fichas de expediente (máx. 40) */
export async function createMatterCustomFieldAction(
  input: CustomFieldDefinitionInput
): Promise<CrmActionResult> {
  const parsed = customFieldDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa el campo personalizado.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: existingFields, error: listErr } = await supabase
    .from("matter_custom_fields")
    .select("id, field_key, position")
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingSchemaError(listErr)) return { ok: false, error: MISSING_006_MSG };
    return {
      ok: false,
      error: formatDbError("Error al consultar campos de expedientes.", listErr),
    };
  }

  if ((existingFields ?? []).length >= 40) {
    return {
      ok: false,
      error: "Has alcanzado el límite máximo de 40 campos propios para expedientes.",
    };
  }

  const baseKey =
    normalizeSearchText(parsed.data.label)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "campo";

  const existingKeys = new Set((existingFields ?? []).map((f) => f.field_key));
  let fieldKey = baseKey;
  let suffix = 2;
  while (existingKeys.has(fieldKey)) {
    fieldKey = `${baseKey}_${suffix}`;
    suffix++;
  }

  const maxPos = (existingFields ?? []).reduce(
    (acc, f) => Math.max(acc, Number(f.position ?? 0)),
    0
  );

  const { error } = await supabase.from("matter_custom_fields").insert({
    user_id: user.id,
    field_key: fieldKey,
    label: parsed.data.label,
    field_type: parsed.data.fieldType,
    options: parsed.data.fieldType === "select" ? parsed.data.options : [],
    position: maxPos + 1,
  });

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo crear el campo propio.", error),
    };
  }

  revalidatePath("/app/expedientes");
  return { ok: true };
}

export async function deleteMatterCustomFieldAction(
  fieldId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("matter_custom_fields")
    .delete()
    .eq("id", fieldId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar el campo propio.", error),
    };
  }

  revalidatePath("/app/expedientes");
  return { ok: true };
}
