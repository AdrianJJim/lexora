"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  deadlineSchema,
  type DeadlineFormInput,
} from "@/lib/validation/deadlines";
import type { CrmActionResult } from "./clients";
import type { DeadlineStatus } from "@/types/database";

export async function createDeadlineAction(
  input: DeadlineFormInput
): Promise<CrmActionResult<{ id: string }>> {
  const parsed = deadlineSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los datos del plazo o tarea.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico. Hasta que no lo verifiques no podrás crear plazos ni tareas.",
    };
  }

  const matterId = parsed.data.matterId?.trim() || null;
  const graceDate = parsed.data.graceDate?.trim() || null;
  const status: DeadlineStatus = parsed.data.status ?? "pendiente";

  const { data, error } = await supabase
    .from("deadlines")
    .insert({
      user_id: user.id,
      matter_id: matterId,
      title: parsed.data.title,
      item_type: parsed.data.itemType,
      due_date: parsed.data.dueDate,
      grace_date: graceDate,
      jurisdiction: parsed.data.jurisdiction || "civil",
      calculation_basis: parsed.data.calculationBasis || "",
      priority: parsed.data.priority,
      status,
      completed_at: status === "completado" ? new Date().toISOString() : null,
      notes: parsed.data.notes || "",
      visible_to_client: Boolean(parsed.data.visibleToClient && matterId),
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: formatDbError("No se pudo guardar el plazo o tarea.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  return { ok: true, data: { id: data.id } };
}

export async function updateDeadlineAction(
  deadlineId: string,
  input: DeadlineFormInput
): Promise<CrmActionResult> {
  const parsed = deadlineSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los datos del plazo o tarea.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico antes de modificar plazos o tareas.",
    };
  }

  const matterId = parsed.data.matterId?.trim() || null;
  const graceDate = parsed.data.graceDate?.trim() || null;

  const { data: existing } = await supabase
    .from("deadlines")
    .select("matter_id, status, completed_at")
    .eq("id", deadlineId)
    .eq("user_id", user.id)
    .maybeSingle();

  const updatePayload: {
    matter_id: string | null;
    title: string;
    item_type: "plazo" | "tarea";
    due_date: string;
    grace_date: string | null;
    jurisdiction: string;
    calculation_basis: string;
    priority: "baja" | "media" | "alta" | "urgente";
    notes: string;
    visible_to_client: boolean;
    status?: DeadlineStatus;
    completed_at?: string | null;
  } = {
    matter_id: matterId,
    title: parsed.data.title,
    item_type: parsed.data.itemType,
    due_date: parsed.data.dueDate,
    grace_date: graceDate,
    jurisdiction: parsed.data.jurisdiction || "civil",
    calculation_basis: parsed.data.calculationBasis || "",
    priority: parsed.data.priority,
    notes: parsed.data.notes || "",
    visible_to_client: Boolean(parsed.data.visibleToClient && matterId),
  };

  if (parsed.data.status) {
    updatePayload.status = parsed.data.status;
    if (parsed.data.status === "completado") {
      updatePayload.completed_at =
        existing?.status === "completado" && existing.completed_at
          ? existing.completed_at
          : new Date().toISOString();
    } else {
      updatePayload.completed_at = null;
    }
  }

  const { error } = await supabase
    .from("deadlines")
    .update(updatePayload)
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el plazo o tarea.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  if (existing?.matter_id && existing.matter_id !== matterId) {
    revalidatePath(`/app/expedientes/${existing.matter_id}`);
  }
  return { ok: true };
}

export async function toggleDeadlineStatusAction(
  deadlineId: string,
  nextStatus: DeadlineStatus,
  matterId?: string | null
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error:
        "Verifica tu correo electrónico antes de actualizar el estado.",
    };
  }

  const { error } = await supabase
    .from("deadlines")
    .update({
      status: nextStatus,
      completed_at: nextStatus === "completado" ? new Date().toISOString() : null,
    })
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el estado.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  return { ok: true };
}

export async function deleteDeadlineAction(
  deadlineId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error: "Verifica tu correo electrónico antes de eliminar elementos.",
    };
  }

  // Soft-delete: enviar a la papelera (recuperable durante 30 días)
  const { error: softErr } = await supabase
    .from("deadlines")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (softErr) {
    const missingColumn =
      softErr.code === "42703" ||
      softErr.code === "PGRST204" ||
      (softErr.message ?? "").toLowerCase().includes("deleted_at");

    if (missingColumn) {
      const { error: hardErr } = await supabase
        .from("deadlines")
        .delete()
        .eq("id", deadlineId)
        .eq("user_id", user.id);
      if (hardErr) {
        return {
          ok: false,
          error: formatDbError("No se pudo eliminar el plazo o tarea.", hardErr),
        };
      }
    } else {
      return {
        ok: false,
        error: formatDbError(
          "No se pudo enviar el plazo o tarea a la papelera.",
          softErr
        ),
      };
    }
  }

  revalidatePath("/app");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  return { ok: true };
}

export async function restoreDeadlineAction(
  deadlineId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error: "Verifica tu correo electrónico antes de restaurar elementos.",
    };
  }

  const { error } = await supabase
    .from("deadlines")
    .update({ deleted_at: null })
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo restaurar el plazo desde la papelera.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  return { ok: true };
}

export async function permanentlyDeleteDeadlineAction(
  deadlineId: string,
  matterId?: string | null
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error: "Verifica tu correo electrónico antes de eliminar elementos.",
    };
  }

  const { error } = await supabase
    .from("deadlines")
    .delete()
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo eliminar definitivamente el plazo.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/plazos");
  if (matterId) {
    revalidatePath(`/app/expedientes/${matterId}`);
  }
  return { ok: true };
}

export async function emptyDeadlinesTrashAction(): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }
  if (!user.email_confirmed_at) {
    return {
      ok: false,
      error: "Verifica tu correo electrónico antes de vaciar la papelera.",
    };
  }

  const { error } = await supabase
    .from("deadlines")
    .delete()
    .eq("user_id", user.id)
    .not("deleted_at", "is", null);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo vaciar la papelera de plazos.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/plazos");
  return { ok: true };
}
