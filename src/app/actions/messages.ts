"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import {
  clientMessageSchema,
  type ClientMessageFormInput,
} from "@/lib/validation/crm";
import type { CrmActionResult } from "./clients";

const MISSING_MESSAGES_MSG =
  "Ejecuta primero la migración supabase/migrations/005_clients_complete.sql en Supabase SQL Editor para usar la mensajería.";

function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    (err.message ?? "").toLowerCase().includes("client_messages")
  );
}

/** Envío de mensaje desde el despacho hacia el portal del cliente o registro en historial */
export async function sendLawyerClientMessageAction(
  input: ClientMessageFormInput
): Promise<CrmActionResult> {
  const parsed = clientMessageSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Escribe el mensaje antes de enviar.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };
  if (!user.email_confirmed_at) {
    return { ok: false, error: "Verifica tu correo electrónico primero." };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }

  const { error } = await supabase.from("client_messages").insert({
    user_id: user.id,
    client_id: parsed.data.clientId,
    matter_id: parsed.data.matterId ?? null,
    sender_role: "lawyer",
    channel: parsed.data.channel,
    body: parsed.data.body,
    read_by_lawyer: true,
    read_by_client: parsed.data.channel !== "portal",
  });

  if (error) {
    if (isMissingTable(error)) return { ok: false, error: MISSING_MESSAGES_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el mensaje.", error),
    };
  }

  // Marcar como leídos los mensajes previos del cliente en esa conversación
  await supabase
    .from("client_messages")
    .update({ read_by_lawyer: true })
    .eq("user_id", user.id)
    .eq("client_id", parsed.data.clientId)
    .eq("read_by_lawyer", false);

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  if (parsed.data.matterId) {
    revalidatePath(`/app/expedientes/${parsed.data.matterId}`);
  }
  revalidatePath(`/app/clientes/${parsed.data.clientId}`);
  revalidatePath("/app/clientes");
  revalidatePath("/app/mensajes");
  revalidatePath("/app", "layout");
  revalidatePath("/portal", "layout");
  revalidatePath("/portal");
  revalidatePath("/portal/mensajes");
  return { ok: true };
}

export async function markLawyerMessagesReadAction(
  clientId: string
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Sesión expirada." };
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }

  const { error } = await supabase
    .from("client_messages")
    .update({ read_by_lawyer: true })
    .eq("user_id", user.id)
    .eq("client_id", clientId)
    .eq("read_by_lawyer", false);

  if (error && !isMissingTable(error)) {
    return { ok: false, error: formatDbError("No se pudo actualizar lectura.", error) };
  }

  revalidatePath(`/app/clientes/${clientId}`);
  revalidatePath("/app/clientes");
  revalidatePath("/app/mensajes");
  revalidatePath("/app", "layout");
  return { ok: true };
}

/** Envío de mensaje desde el Portal del Cliente hacia su abogado ("Hablar con mi abogado") */
export async function sendPortalClientMessageAction(input: {
  body: string;
  matterId?: string | null;
}): Promise<CrmActionResult> {
  const body = (input.body ?? "").trim();
  if (!body) {
    return { ok: false, error: "Escribe tu mensaje antes de enviarlo." };
  }
  if (body.length > 4000) {
    return { ok: false, error: "El mensaje no puede superar los 4.000 caracteres." };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };

  const { data: clientRow } = await supabase
    .from("clients")
    .select("id, user_id, portal_enabled")
    .eq("portal_user_id", user.id)
    .eq("portal_enabled", true)
    .maybeSingle();

  if (!clientRow) {
    return {
      ok: false,
      error: "No tienes un portal de cliente activo para enviar mensajes.",
    };
  }

  const { error } = await supabase.from("client_messages").insert({
    user_id: clientRow.user_id,
    client_id: clientRow.id,
    matter_id: input.matterId || null,
    sender_role: "client",
    channel: "portal",
    body,
    read_by_lawyer: false,
    read_by_client: true,
  });

  if (error) {
    if (isMissingTable(error)) return { ok: false, error: MISSING_MESSAGES_MSG };
    return {
      ok: false,
      error: formatDbError("No se pudo enviar el mensaje a tu abogado.", error),
    };
  }

  await supabase.rpc("mark_portal_messages_read_by_client");

  revalidatePath("/portal", "layout");
  revalidatePath("/portal");
  revalidatePath("/portal/mensajes");
  revalidatePath("/app", "layout");
  revalidatePath("/app/mensajes");
  revalidatePath(`/app/clientes/${clientRow.id}`);
  return { ok: true };
}
