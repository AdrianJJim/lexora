"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  matterActivitySchema,
  matterSchema,
  type MatterActivityFormInput,
  type MatterFormInput,
} from "@/lib/validation/crm";
import type { CrmActionResult } from "./clients";
import { syncMatterPartiesToContacts } from "./contacts";
import type { MatterStatus } from "@/types/database";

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

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

  let resolvedClientId = parsed.data.clientId?.trim() || "";

  // Alta rápida de cliente al vuelo si el abogado escribió un cliente nuevo
  if (!resolvedClientId) {
    if (!parsed.data.newClientName || parsed.data.newClientName.length < 2) {
      return {
        ok: false,
        error: "Selecciona un cliente existente o indica el nombre del nuevo cliente.",
      };
    }

    // Evitar duplicados de DNI/CIF/NIE dentro del despacho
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

  const { data: matter, error } = await supabase
    .from("matters")
    .insert({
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
    })
    .select("id")
    .single();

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
    activity_type: "actuacion",
    title: "Apertura de expediente",
    body: parsed.data.description || `Expediente ${referenceNumber} dado de alta.`,
  });

  // Si era un cliente potencial, al abrirle expediente pasa automáticamente a cliente activo
  await supabase
    .from("clients")
    .update({ status: "active" })
    .eq("id", resolvedClientId)
    .eq("user_id", user.id)
    .eq("status", "potential");

  // Enlazar/crear partes del expediente en el directorio de Contactos
  await syncMatterPartiesToContacts(supabase, user.id, {
    opposingParty: parsed.data.opposingParty,
    opposingCounsel: parsed.data.opposingCounsel,
    procurator: parsed.data.procurator,
    court: parsed.data.court,
    matterRef: referenceNumber,
  });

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

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

  const updatePayload: Record<string, string> = {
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
    updatePayload.reference_number = parsed.data.referenceNumber;
  }
  if (parsed.data.clientId) {
    updatePayload.client_id = parsed.data.clientId;
  }

  const { error } = await supabase
    .from("matters")
    .update(updatePayload)
    .eq("id", matterId)
    .eq("user_id", user.id);

  if (error) {
    if (error.code === "23505") {
      return {
        ok: false,
        error: "Ya existe otro expediente con ese número de referencia.",
      };
    }
    return { ok: false, error: "No se pudo actualizar el expediente." };
  }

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
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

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

export async function deleteMatterAction(
  matterId: string
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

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

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

  const occurredAt = parsed.data.occurredAt
    ? new Date(parsed.data.occurredAt).toISOString()
    : new Date().toISOString();

  const { error } = await supabase.from("matter_activities").insert({
    user_id: user.id,
    matter_id: parsed.data.matterId,
    activity_type: parsed.data.activityType,
    title: parsed.data.title,
    body: parsed.data.body,
    ...(parsed.data.visibleToClient ? { visible_to_client: true } : {}),
    occurred_at: occurredAt,
  });

  if (error) {
    return { ok: false, error: "No se pudo registrar la actuación." };
  }

  // Actualizar updated_at del expediente para que suba en "Movimiento reciente"
  await supabase
    .from("matters")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", parsed.data.matterId)
    .eq("user_id", user.id);

  revalidatePath("/app");
  revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  return { ok: true };
}

export async function deleteMatterActivityAction(
  activityId: string,
  matterId: string
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar expedientes.",
    };
  }

  const { error } = await supabase
    .from("matter_activities")
    .delete()
    .eq("id", activityId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: "No se pudo eliminar la entrada." };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}
