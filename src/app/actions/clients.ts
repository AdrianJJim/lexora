"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { formatDbError } from "@/lib/supabase/db-errors";
import { clientSchema, type ClientFormInput } from "@/lib/validation/crm";

export interface CrmActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export async function createClientAction(
  input: ClientFormInput
): Promise<CrmActionResult<{ id: string }>> {
  const parsed = clientSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los campos del cliente.",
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
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar clientes.",
    };
  }

  // Evitar clientes duplicados con el mismo NIF/NIE/CIF dentro del despacho
  if (parsed.data.taxId) {
    const { data: existing } = await supabase
      .from("clients")
      .select("id, full_name")
      .eq("user_id", user.id)
      .ilike("tax_id", parsed.data.taxId)
      .maybeSingle();

    if (existing) {
      return {
        ok: false,
        error: `Ya existe un cliente registrado con el NIF/CIF ${parsed.data.taxId} (${existing.full_name}).`,
      };
    }
  }

  const { data, error } = await supabase
    .from("clients")
    .insert({
      user_id: user.id,
      full_name: parsed.data.fullName,
      client_type: parsed.data.clientType,
      tax_id: parsed.data.taxId,
      email: parsed.data.email,
      phone: parsed.data.phone,
      address: parsed.data.address,
      city: parsed.data.city,
      status: parsed.data.status,
      rgpd_consent: parsed.data.rgpdConsent,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el cliente.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  return { ok: true, data: { id: data.id } };
}

export async function updateClientAction(
  clientId: string,
  input: ClientFormInput
): Promise<CrmActionResult> {
  const parsed = clientSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los campos del cliente.",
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
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar clientes.",
    };
  }

  if (parsed.data.taxId) {
    const { data: existing } = await supabase
      .from("clients")
      .select("id, full_name")
      .eq("user_id", user.id)
      .neq("id", clientId)
      .ilike("tax_id", parsed.data.taxId)
      .maybeSingle();

    if (existing) {
      return {
        ok: false,
        error: `El NIF/CIF ${parsed.data.taxId} ya pertenece a otro cliente (${existing.full_name}).`,
      };
    }
  }

  const { error } = await supabase
    .from("clients")
    .update({
      full_name: parsed.data.fullName,
      client_type: parsed.data.clientType,
      tax_id: parsed.data.taxId,
      email: parsed.data.email,
      phone: parsed.data.phone,
      address: parsed.data.address,
      city: parsed.data.city,
      status: parsed.data.status,
      rgpd_consent: parsed.data.rgpdConsent,
      notes: parsed.data.notes,
    })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar la ficha del cliente.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

export async function deleteClientAction(
  clientId: string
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
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar clientes.",
    };
  }

  const { error } = await supabase
    .from("clients")
    .delete()
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar el cliente.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  revalidatePath("/app/expedientes");
  return { ok: true };
}
