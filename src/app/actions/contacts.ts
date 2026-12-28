"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import { contactSchema, type ContactFormInput } from "@/lib/validation/crm";
import { normalizeSearchText } from "@/lib/crm/constants";
import type { ParsedImportContactRow } from "@/lib/crm/csv";
import type { CrmActionResult } from "./clients";
import type { ContactType } from "@/types/database";

const MISSING_CONTACTS_MSG =
  "Ejecuta primero la migración supabase/migrations/005_clients_complete.sql en Supabase SQL Editor para habilitar Contactos.";

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    (err.message ?? "").toLowerCase().includes("contacts")
  );
}

async function requireVerifiedLawyer() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { supabase, user: null, error: "Tu sesión ha expirado." };
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { supabase, user: null, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      supabase,
      user: null,
      error: "Verifica tu correo electrónico antes de modificar contactos.",
    };
  }
  return { supabase, user, error: null };
}

export async function createContactAction(
  input: ContactFormInput
): Promise<CrmActionResult<{ id: string }>> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos del contacto.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data, error } = await supabase
    .from("contacts")
    .insert({
      user_id: user.id,
      contact_type: parsed.data.contactType,
      full_name: parsed.data.fullName,
      organization: parsed.data.organization,
      bar_number: parsed.data.barNumber,
      tax_id: parsed.data.taxId,
      email: parsed.data.email,
      phone: parsed.data.phone,
      city: parsed.data.city,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (isMissingTable(error)) return { ok: false, error: MISSING_CONTACTS_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el contacto.", error),
    };
  }

  revalidatePath("/app/contactos");
  revalidatePath("/app/conflictos");
  return { ok: true, data: { id: data.id } };
}

export async function updateContactAction(
  contactId: string,
  input: ContactFormInput
): Promise<CrmActionResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Revisa los datos del contacto.",
    };
  }

  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("contacts")
    .update({
      contact_type: parsed.data.contactType,
      full_name: parsed.data.fullName,
      organization: parsed.data.organization,
      bar_number: parsed.data.barNumber,
      tax_id: parsed.data.taxId,
      email: parsed.data.email,
      phone: parsed.data.phone,
      city: parsed.data.city,
      notes: parsed.data.notes,
    })
    .eq("id", contactId)
    .eq("user_id", user.id);

  if (error) {
    if (isMissingTable(error)) return { ok: false, error: MISSING_CONTACTS_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el contacto.", error),
    };
  }

  revalidatePath("/app/contactos");
  revalidatePath("/app/conflictos");
  return { ok: true };
}

export async function trashContactAction(
  contactId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("contacts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", contactId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el contacto a la papelera.", error),
    };
  }

  revalidatePath("/app/contactos");
  return { ok: true };
}

export async function restoreContactAction(
  contactId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("contacts")
    .update({ deleted_at: null })
    .eq("id", contactId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo restaurar el contacto.", error),
    };
  }

  revalidatePath("/app/contactos");
  return { ok: true };
}

export async function deleteContactPermanentlyAction(
  contactId: string
): Promise<CrmActionResult> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { error } = await supabase
    .from("contacts")
    .delete()
    .eq("id", contactId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar el contacto.", error),
    };
  }

  revalidatePath("/app/contactos");
  return { ok: true };
}

export async function importContactsBatchAction(
  rows: ParsedImportContactRow[]
): Promise<CrmActionResult<{ imported: number; skippedDuplicates: number }>> {
  const { supabase, user, error: authErr } = await requireVerifiedLawyer();
  if (!user || authErr) return { ok: false, error: authErr ?? "Sesión no válida." };

  const { data: existing, error: listErr } = await supabase
    .from("contacts")
    .select("full_name, email")
    .eq("user_id", user.id);

  if (listErr) {
    if (isMissingTable(listErr)) return { ok: false, error: MISSING_CONTACTS_MSG };
    return { ok: false, error: formatDbError("Error al leer contactos.", listErr) };
  }

  const seenNames = new Set(
    (existing ?? []).map((c) => normalizeSearchText(c.full_name || ""))
  );
  const seenEmails = new Set(
    (existing ?? [])
      .map((c) => (c.email || "").trim().toLowerCase())
      .filter(Boolean)
  );

  let skippedDuplicates = 0;
  const toInsert: Record<string, unknown>[] = [];

  for (const r of rows.slice(0, 300)) {
    const nName = normalizeSearchText(r.fullName);
    const nEmail = (r.email || "").trim().toLowerCase();
    if (!nName || seenNames.has(nName) || (nEmail && seenEmails.has(nEmail))) {
      skippedDuplicates++;
      continue;
    }
    seenNames.add(nName);
    if (nEmail) seenEmails.add(nEmail);

    toInsert.push({
      user_id: user.id,
      contact_type: r.contactType,
      full_name: r.fullName.trim().slice(0, 150),
      organization: (r.organization || "").trim().slice(0, 160),
      bar_number: (r.barNumber || "").trim().slice(0, 60),
      tax_id: r.taxId || "",
      email: nEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nEmail) ? nEmail : "",
      phone: (r.phone || "").trim().slice(0, 30),
      city: (r.city || "").trim().slice(0, 80),
      notes: (r.notes || "").trim().slice(0, 2000),
    });
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("contacts").insert(toInsert);
    if (error) {
      return {
        ok: false,
        error: formatDbError("No se pudo importar la lista de contactos.", error),
      };
    }
  }

  revalidatePath("/app/contactos");
  return {
    ok: true,
    data: { imported: toInsert.length, skippedDuplicates },
  };
}

/**
 * Enlaza automáticamente en Contactos las partes añadidas a un expediente
 * (parte contraria, letrado contrario, procurador y órgano judicial) si aún no figuran.
 */
export async function syncMatterPartiesToContacts(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  userId: string,
  parties: {
    opposingParty?: string;
    opposingCounsel?: string;
    procurator?: string;
    court?: string;
    matterRef?: string;
  }
): Promise<void> {
  try {
    const candidates: Array<{ type: ContactType; name: string }> = [];
    if (parties.opposingParty?.trim()) {
      candidates.push({ type: "parte_contraria", name: parties.opposingParty.trim() });
    }
    if (parties.opposingCounsel?.trim()) {
      candidates.push({ type: "abogado_contrario", name: parties.opposingCounsel.trim() });
    }
    if (parties.procurator?.trim()) {
      candidates.push({ type: "procurador", name: parties.procurator.trim() });
    }
    if (parties.court?.trim()) {
      candidates.push({ type: "juzgado", name: parties.court.trim() });
    }
    if (candidates.length === 0) return;

    const { data: existing, error } = await supabase
      .from("contacts")
      .select("full_name")
      .eq("user_id", userId);

    if (error) return; // tabla aún no migrada en 005

    const seen = new Set(
      (existing ?? []).map((c) => normalizeSearchText(c.full_name || ""))
    );

    const inserts = candidates
      .filter((c) => {
        const key = normalizeSearchText(c.name);
        if (!key || key.length < 3 || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((c) => ({
        user_id: userId,
        contact_type: c.type,
        full_name: c.name.slice(0, 150),
        notes: parties.matterRef
          ? `Vinculado automáticamente desde exp. ${parties.matterRef}.`
          : "",
      }));

    if (inserts.length > 0) {
      await supabase.from("contacts").insert(inserts);
    }
  } catch {
    // silencioso para no interferir con el guardado del expediente
  }
}
