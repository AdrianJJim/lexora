"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  clientSchema,
  customFieldDefinitionSchema,
  customFieldReorderSchema,
  customFieldUpdateSchema,
  savedFilterSchema,
  type ClientFormInput,
  type CustomFieldDefinitionInput,
  type CustomFieldUpdateInput,
} from "@/lib/validation/crm";
import {
  isValidSpanishTaxId,
  normalizeSpanishTaxId,
} from "@/lib/validation/spanish-tax-id";
import {
  generateCustomFieldKey,
  MAX_CLIENT_CUSTOM_FIELDS,
} from "@/lib/crm/custom-fields";
import type { ParsedImportClientRow } from "@/lib/crm/csv";
import type {
  ClientCustomFieldDefinition,
  ClientStatus,
} from "@/types/database";

export interface CrmActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

function isMissingColumnOrTableError(err: { code?: string; message?: string } | null): boolean {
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

function deduplicateTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.slice(0, 20);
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
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear ni modificar clientes.",
    };
  }
  return { supabase, user, error: null };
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

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  if (parsed.data.taxId) {
    const { data: existing } = await supabase
      .from("clients")
      .select("*")
      .eq("user_id", user.id)
      .ilike("tax_id", parsed.data.taxId)
      .maybeSingle();

    if (existing) {
      const inTrash = Boolean((existing as { deleted_at?: string | null }).deleted_at);
      return {
        ok: false,
        error: inTrash
          ? `Ya existe un cliente en la papelera con el NIF/CIF ${parsed.data.taxId} (${existing.full_name}). Restáuralo desde la Papelera.`
          : `Ya existe un cliente registrado con el NIF/CIF ${parsed.data.taxId} (${existing.full_name}).`,
      };
    }
  }

  const basePayload = {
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
  };

  const extendedPayload = {
    ...basePayload,
    referral_source: parsed.data.referralSource,
    tags: deduplicateTags(parsed.data.tags),
    custom_fields: parsed.data.customFields,
  };

  let { data, error } = await supabase
    .from("clients")
    .insert(extendedPayload)
    .select("id")
    .single();

  if (error && isMissingColumnOrTableError(error)) {
    const retry = await supabase
      .from("clients")
      .insert(basePayload)
      .select("id")
      .single();
    data = retry.data;
    error = retry.error;
  }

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

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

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

  const basePayload = {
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
  };

  const extendedPayload = {
    ...basePayload,
    referral_source: parsed.data.referralSource,
    tags: deduplicateTags(parsed.data.tags),
    custom_fields: parsed.data.customFields,
  };

  let { error } = await supabase
    .from("clients")
    .update(extendedPayload)
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error && isMissingColumnOrTableError(error)) {
    const retry = await supabase
      .from("clients")
      .update(basePayload)
      .eq("id", clientId)
      .eq("user_id", user.id);
    error = retry.error;
  }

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

export async function updateClientStatusAction(
  clientId: string,
  status: ClientStatus
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("clients")
    .update({ status })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return { ok: false, error: formatDbError("No se pudo cambiar el estado.", error) };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

export async function updateClientTagsAction(
  clientId: string,
  tags: string[]
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("clients")
    .update({ tags: deduplicateTags(tags) })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingColumnOrTableError(error)) {
      return {
        ok: false,
        error:
          "Ejecuta primero la migración supabase/migrations/005_clients_complete.sql en Supabase para usar etiquetas.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudieron guardar las etiquetas.", error),
    };
  }

  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

/** Envía al cliente a la papelera durante 30 días */
export async function trashClientAction(clientId: string): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("clients")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingColumnOrTableError(error)) {
      // Si 005 aún no fue ejecutada, eliminar de forma tradicional
      return deleteClientAction(clientId);
    }
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el cliente a la papelera.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

/** Restaura un cliente desde la papelera */
export async function restoreClientAction(clientId: string): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("clients")
    .update({ deleted_at: null })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo restaurar el cliente.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

/** Eliminación definitiva (desde la papelera o borrado permanente) */
export async function deleteClientAction(
  clientId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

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

function revalidateClientCustomFieldPaths() {
  revalidatePath("/app/perfil");
  revalidatePath("/app/clientes");
  revalidatePath("/app/clientes/[id]", "page");
  revalidatePath("/app/plantillas");
  revalidatePath("/app/plantillas/[id]", "page");
}

/** Crear un campo propio del despacho para fichas de cliente (máx. 40) */
export async function createClientCustomFieldAction(
  input: CustomFieldDefinitionInput
): Promise<CrmActionResult<ClientCustomFieldDefinition>> {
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
    .from("client_custom_fields")
    .select("id, field_key, position")
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingColumnOrTableError(listErr)) {
      return {
        ok: false,
        error:
          "Ejecuta primero supabase/migrations/005_clients_complete.sql en Supabase para crear campos propios del despacho.",
      };
    }
    return { ok: false, error: formatDbError("Error al consultar campos.", listErr) };
  }

  if ((existingFields ?? []).length >= MAX_CLIENT_CUSTOM_FIELDS) {
    return {
      ok: false,
      error: `Has alcanzado el límite máximo de ${MAX_CLIENT_CUSTOM_FIELDS} campos propios para clientes.`,
    };
  }

  const fieldKey = generateCustomFieldKey(
    parsed.data.label,
    (existingFields ?? []).map((f) => f.field_key)
  );

  const maxPos = (existingFields ?? []).reduce(
    (acc, f) => Math.max(acc, Number(f.position ?? 0)),
    0
  );

  const { data: created, error } = await supabase
    .from("client_custom_fields")
    .insert({
      user_id: user.id,
      field_key: fieldKey,
      label: parsed.data.label,
      field_type: parsed.data.fieldType,
      options: parsed.data.fieldType === "select" ? parsed.data.options : [],
      position: maxPos + 1,
    })
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: formatDbError("No se pudo crear el campo propio.", error),
    };
  }

  revalidateClientCustomFieldPaths();
  return { ok: true, data: created as ClientCustomFieldDefinition };
}

/** Actualizar nombre u opciones de un campo propio sin romper su clave ni datos existentes */
export async function updateClientCustomFieldAction(
  fieldId: string,
  input: CustomFieldUpdateInput
): Promise<CrmActionResult<ClientCustomFieldDefinition>> {
  const parsed = customFieldUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos del campo.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: current, error: fetchErr } = await supabase
    .from("client_custom_fields")
    .select("id, field_type")
    .eq("id", fieldId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchErr) {
    if (isMissingColumnOrTableError(fetchErr)) {
      return {
        ok: false,
        error:
          "Ejecuta primero supabase/migrations/005_clients_complete.sql en Supabase para gestionar campos propios.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo consultar el campo propio.", fetchErr),
    };
  }

  if (!current) {
    return { ok: false, error: "El campo propio no existe o no tienes permiso." };
  }

  if (current.field_type === "select" && parsed.data.options.length < 2) {
    return {
      ok: false,
      error: "Para un campo de lista indica al menos dos opciones distintas.",
    };
  }

  const { data: updated, error } = await supabase
    .from("client_custom_fields")
    .update({
      label: parsed.data.label,
      options: current.field_type === "select" ? parsed.data.options : [],
    })
    .eq("id", fieldId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el campo propio.", error),
    };
  }

  revalidateClientCustomFieldPaths();
  return { ok: true, data: updated as ClientCustomFieldDefinition };
}

/** Reordenar los campos propios de clientes del despacho */
export async function reorderClientCustomFieldsAction(
  orderedIds: string[]
): Promise<CrmActionResult> {
  const parsed = customFieldReorderSchema.safeParse(orderedIds);
  if (!parsed.success) {
    return { ok: false, error: "Orden de campos no válido." };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const updates = parsed.data.map((id, idx) =>
    supabase
      .from("client_custom_fields")
      .update({ position: idx + 1 })
      .eq("id", id)
      .eq("user_id", user.id)
  );

  const results = await Promise.all(updates);
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el nuevo orden.", failed.error),
    };
  }

  revalidateClientCustomFieldPaths();
  return { ok: true };
}

export async function deleteClientCustomFieldAction(
  fieldId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("client_custom_fields")
    .delete()
    .eq("id", fieldId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar el campo propio.", error),
    };
  }

  revalidateClientCustomFieldPaths();
  return { ok: true };
}

export async function createClientSavedFilterAction(
  name: string,
  filterPayload: Record<string, unknown>
): Promise<CrmActionResult> {
  const parsed = savedFilterSchema.safeParse({ name, filterPayload });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Nombre de filtro no válido.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase.from("client_saved_filters").insert({
    user_id: user.id,
    name: parsed.data.name,
    filter_payload: parsed.data.filterPayload,
  });

  if (error) {
    if (isMissingColumnOrTableError(error)) {
      return {
        ok: false,
        error:
          "Ejecuta primero supabase/migrations/005_clients_complete.sql en Supabase para guardar filtros.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el filtro.", error),
    };
  }

  revalidatePath("/app/clientes");
  return { ok: true };
}

export async function deleteClientSavedFilterAction(
  filterId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("client_saved_filters")
    .delete()
    .eq("id", filterId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar el filtro guardado.", error),
    };
  }

  revalidatePath("/app/clientes");
  return { ok: true };
}

export async function importClientsBatchAction(
  rows: ParsedImportClientRow[]
): Promise<
  CrmActionResult<{
    imported: number;
    skippedDuplicates: number;
    skippedInvalidTaxId: number;
  }>
> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "El archivo no contiene filas válidas para importar." };
  }

  const { data: existingClients } = await supabase
    .from("clients")
    .select("tax_id, email")
    .eq("user_id", user.id);

  const seenTaxIds = new Set<string>();
  const seenEmails = new Set<string>();
  for (const c of existingClients ?? []) {
    if (c.tax_id) seenTaxIds.add(normalizeSpanishTaxId(c.tax_id));
    if (c.email) seenEmails.add(c.email.trim().toLowerCase());
  }

  let skippedDuplicates = 0;
  let skippedInvalidTaxId = 0;
  const toInsertExtended: Record<string, unknown>[] = [];
  const toInsertBase: Record<string, unknown>[] = [];

  for (const row of rows.slice(0, 300)) {
    const normTax = normalizeSpanishTaxId(row.taxId || "");
    if (!normTax || !isValidSpanishTaxId(normTax)) {
      skippedInvalidTaxId++;
      continue;
    }

    const normEmail = (row.email || "").trim().toLowerCase();
    if (seenTaxIds.has(normTax) || (normEmail && seenEmails.has(normEmail))) {
      skippedDuplicates++;
      continue;
    }

    seenTaxIds.add(normTax);
    if (normEmail) seenEmails.add(normEmail);

    const base = {
      user_id: user.id,
      full_name: row.fullName.trim().slice(0, 150),
      client_type: row.clientType,
      status: row.status,
      tax_id: normTax,
      email: normEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normEmail) ? normEmail : "",
      phone: (row.phone || "").trim().slice(0, 30),
      city: (row.city || "").trim().slice(0, 80),
      address: (row.address || "").trim().slice(0, 200),
      rgpd_consent: Boolean(row.rgpdConsent),
      notes: (row.notes || "").trim().slice(0, 2000),
    };

    toInsertBase.push(base);
    toInsertExtended.push({
      ...base,
      referral_source: (row.referralSource || "").trim().slice(0, 140),
      tags: deduplicateTags(row.tags ?? []),
    });
  }

  if (toInsertExtended.length > 0) {
    let { error } = await supabase.from("clients").insert(toInsertExtended);
    if (error && isMissingColumnOrTableError(error)) {
      const retry = await supabase.from("clients").insert(toInsertBase);
      error = retry.error;
    }
    if (error) {
      return {
        ok: false,
        error: formatDbError("No se pudo completar la importación.", error),
      };
    }
  }

  revalidatePath("/app");
  revalidatePath("/app/clientes");
  return {
    ok: true,
    data: {
      imported: toInsertExtended.length,
      skippedDuplicates,
      skippedInvalidTaxId,
    },
  };
}
