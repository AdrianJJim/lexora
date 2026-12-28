"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  deadlineReminderConfigSchema,
  firmHolidaySchema,
  type DeadlineReminderConfigInput,
  type FirmHolidayInput,
} from "@/lib/validation/deadlines";
import { AUTONOMOUS_COMMUNITY_LABELS } from "@/lib/legal/holidays";
import type { CrmActionResult } from "./clients";
import type { FirmHoliday } from "@/types/database";

export async function addFirmHolidayAction(
  input: FirmHolidayInput
): Promise<CrmActionResult<FirmHoliday>> {
  const parsed = firmHolidaySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "Revisa los datos del festivo.",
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
      error: "Verifica tu correo electrónico antes de añadir festivos.",
    };
  }

  const { data, error } = await supabase
    .from("firm_holidays")
    .upsert(
      {
        user_id: user.id,
        holiday_date: parsed.data.holidayDate,
        name: parsed.data.name,
        scope: parsed.data.scope,
      },
      { onConflict: "user_id,holiday_date" }
    )
    .select("*")
    .single();

  if (error || !data) {
    const missingTable =
      error?.code === "42P01" ||
      error?.code === "PGRST205" ||
      (error?.message ?? "").toLowerCase().includes("firm_holidays");
    return {
      ok: false,
      error: missingTable
        ? "Aplica la migración 010_plazos_complete.sql en Supabase para guardar festivos del despacho."
        : formatDbError("No se pudo añadir el festivo.", error),
    };
  }

  revalidatePath("/app/plazos");
  revalidatePath("/app/perfil");
  return { ok: true, data: data as FirmHoliday };
}

export async function deleteFirmHolidayAction(
  holidayId: string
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
      error: "Verifica tu correo electrónico antes de quitar festivos.",
    };
  }

  const { error } = await supabase
    .from("firm_holidays")
    .delete()
    .eq("id", holidayId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo quitar el festivo.", error),
    };
  }

  revalidatePath("/app/plazos");
  revalidatePath("/app/perfil");
  return { ok: true };
}

export async function updateFirmCommunityAction(
  autonomousCommunity: string
): Promise<CrmActionResult> {
  const clean = autonomousCommunity.trim();
  if (clean && !AUTONOMOUS_COMMUNITY_LABELS[clean]) {
    return { ok: false, error: "Comunidad autónoma no reconocida." };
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

  const { error } = await supabase
    .from("profiles")
    .update({ autonomous_community: clean })
    .eq("id", user.id);

  if (error) {
    const missingCol =
      error.code === "42703" ||
      error.code === "PGRST204" ||
      (error.message ?? "").toLowerCase().includes("autonomous_community");
    return {
      ok: false,
      error: missingCol
        ? "Aplica la migración 010_plazos_complete.sql en Supabase para guardar la comunidad autónoma."
        : formatDbError("No se pudo guardar la comunidad autónoma.", error),
    };
  }

  revalidatePath("/app/plazos");
  revalidatePath("/app/perfil");
  return { ok: true };
}

export async function updateDeadlineRemindersAction(
  input: DeadlineReminderConfigInput
): Promise<CrmActionResult> {
  const parsed = deadlineReminderConfigSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "Revisa la configuración de recordatorios.",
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

  const { error } = await supabase
    .from("profiles")
    .update({ deadline_reminder_config: parsed.data })
    .eq("id", user.id);

  if (error) {
    const missingCol =
      error.code === "42703" ||
      error.code === "PGRST204" ||
      (error.message ?? "").toLowerCase().includes("deadline_reminder_config");
    return {
      ok: false,
      error: missingCol
        ? "Aplica la migración 010_plazos_complete.sql en Supabase para guardar las preferencias de recordatorios."
        : formatDbError("No se pudieron guardar los recordatorios.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/plazos");
  revalidatePath("/app/perfil");
  return { ok: true };
}
