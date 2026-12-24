"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import { generateInviteCode } from "@/lib/validation/portal";
import type { CrmActionResult } from "./clients";

export async function generateClientInviteAction(
  clientId: string
): Promise<CrmActionResult<{ code: string; expiresAt: string }>> {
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
        "Verifica tu correo electrónico antes de generar invitaciones al portal.",
    };
  }
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }

  const code = generateInviteCode();
  const expiresAt = new Date(
    Date.now() + 30 * 24 * 60 * 60 * 1000
  ).toISOString();

  const { error } = await supabase
    .from("clients")
    .update({
      portal_invite_code: code,
      portal_invite_expires_at: expiresAt,
      portal_enabled: true,
      portal_user_id: null,
      portal_activated_at: null,
    })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo generar el código de invitación.", error),
    };
  }

  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true, data: { code, expiresAt } };
}

export async function toggleClientPortalEnabledAction(
  clientId: string,
  enabled: boolean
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

  const { error } = await supabase
    .from("clients")
    .update({ portal_enabled: enabled })
    .eq("id", clientId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo actualizar el acceso al portal.",
        error
      ),
    };
  }

  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

export async function toggleDocumentShareAction(
  documentId: string,
  sharedWithClient: boolean,
  matterId?: string | null,
  clientId?: string | null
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

  const { error } = await supabase
    .from("documents")
    .update({ shared_with_client: sharedWithClient })
    .eq("id", documentId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo cambiar la visibilidad del documento.",
        error
      ),
    };
  }

  revalidatePath("/app/documentos");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  if (clientId) revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true };
}

export async function toggleActivityVisibilityAction(
  activityId: string,
  visibleToClient: boolean,
  matterId: string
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

  const { error } = await supabase
    .from("matter_activities")
    .update({ visible_to_client: visibleToClient })
    .eq("id", activityId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo cambiar la visibilidad de la actuación.",
        error
      ),
    };
  }

  revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

export async function toggleDeadlineVisibilityAction(
  deadlineId: string,
  visibleToClient: boolean,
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

  const { error } = await supabase
    .from("deadlines")
    .update({ visible_to_client: visibleToClient })
    .eq("id", deadlineId)
    .eq("user_id", user.id);

  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo cambiar la visibilidad del plazo.",
        error
      ),
    };
  }

  revalidatePath("/app/plazos");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  return { ok: true };
}

export async function acceptClientRgpdFromPortalAction(): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }

  const { data, error } = await supabase.rpc("accept_client_portal_rgpd");
  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo registrar la aceptación RGPD.", error),
    };
  }

  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  if (!payload.ok) {
    return {
      ok: false,
      error: payload.error ?? "No se pudo confirmar el consentimiento RGPD.",
    };
  }

  revalidatePath("/portal");
  revalidatePath("/portal/perfil");
  return { ok: true };
}

export async function redeemClientInviteAction(
  inviteCode: string
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Tu sesión ha expirado." };
  }

  const clean = inviteCode
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();

  if (clean.length < 6) {
    return {
      ok: false,
      error: "Introduce el código de invitación completo (ejemplo: LX-XXXX-XXXX).",
    };
  }

  const { data, error } = await supabase.rpc("redeem_portal_invite_code", {
    p_code: clean,
  });

  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo validar tu código de invitación.",
        error
      ),
    };
  }

  const res = (data ?? {}) as { ok?: boolean; reason?: string };
  if (!res.ok) {
    const { mapInviteReasonMessage } = await import("@/lib/validation/portal");
    return {
      ok: false,
      error: mapInviteReasonMessage(res.reason),
    };
  }

  await supabase.auth.updateUser({ data: { role: "client" } });
  revalidatePath("/portal", "layout");
  revalidatePath("/portal");
  return { ok: true };
}
