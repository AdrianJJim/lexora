"use server";

import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { formatDbError } from "@/lib/supabase/db-errors";
import { generateInviteCode } from "@/lib/validation/portal";
import type { CrmActionResult } from "./clients";
import type {
  FinancePortalStatus,
  SignatureDocType,
} from "@/types/database";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function generateClientInviteAction(
  clientId: string,
  portalEmail?: string
): Promise<CrmActionResult<{ code: string; expiresAt: string; portalEmail: string }>> {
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

  const normalizedEmail = (portalEmail ?? "").trim().toLowerCase();
  if (normalizedEmail && !EMAIL_RE.test(normalizedEmail)) {
    return {
      ok: false,
      error: "Introduce un correo electrónico válido para el acceso al portal.",
    };
  }

  // Verificar unicidad: cada correo da acceso a un solo cliente del despacho
  if (normalizedEmail) {
    const { data: existingClients } = await supabase
      .from("clients")
      .select("id, full_name, portal_email, email, deleted_at")
      .eq("user_id", user.id)
      .neq("id", clientId);

    const conflict = (existingClients ?? []).find((c) => {
      if (c.deleted_at) return false;
      const pe = String(c.portal_email ?? "").trim().toLowerCase();
      return pe !== "" && pe === normalizedEmail;
    });

    if (conflict) {
      return {
        ok: false,
        error: `Ese correo ya da acceso al portal a otro cliente del despacho (${conflict.full_name}). Indica un correo distinto.`,
      };
    }
  }

  const code = generateInviteCode();
  const expiresAt = new Date(
    Date.now() + 30 * 24 * 60 * 60 * 1000
  ).toISOString();

  const updatePayload: Record<string, unknown> = {
    portal_invite_code: code,
    portal_invite_expires_at: expiresAt,
    portal_enabled: true,
    portal_user_id: null,
    portal_activated_at: null,
  };
  if (normalizedEmail) {
    updatePayload.portal_email = normalizedEmail;
  }

  let { error } = await supabase
    .from("clients")
    .update(updatePayload)
    .eq("id", clientId)
    .eq("user_id", user.id);

  // Fallback si la migración 008 aún no añadió la columna portal_email
  if (error && (error.message ?? "").toLowerCase().includes("portal_email")) {
    delete updatePayload.portal_email;
    const retry = await supabase
      .from("clients")
      .update(updatePayload)
      .eq("id", clientId)
      .eq("user_id", user.id);
    error = retry.error;
  }

  if (error) {
    if (error.code === "23505" && (error.message ?? "").includes("portal_email")) {
      return {
        ok: false,
        error:
          "Ese correo ya da acceso a otro cliente del despacho. Indica un correo distinto.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo generar el código de invitación.", error),
    };
  }

  revalidatePath("/app/clientes");
  revalidatePath(`/app/clientes/${clientId}`);
  return { ok: true, data: { code, expiresAt, portalEmail: normalizedEmail } };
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
  revalidatePath("/portal");
  revalidatePath("/portal/documentos");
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
  revalidatePath(`/portal/expedientes/${matterId}`);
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
  revalidatePath("/portal");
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

// =============================================================================
// DOCUMENTOS PARA FIRMAR (Despachator: Hoja de encargo, Presupuestos, Contratos)
// =============================================================================

export async function createSignatureRequestAction(input: {
  clientId: string;
  matterId?: string | null;
  documentId?: string | null;
  title: string;
  docType: SignatureDocType;
  contentText: string;
  amountEur?: number | null;
}): Promise<CrmActionResult<{ id: string; publicToken: string }>> {
  const title = (input.title ?? "").trim();
  const contentText = (input.contentText ?? "").trim();
  if (title.length < 2) {
    return { ok: false, error: "Indica un título para el documento a firmar." };
  }
  if (contentText.length < 10) {
    return { ok: false, error: "Añade el texto o condiciones del documento a firmar." };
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

  const publicToken = randomBytes(20).toString("hex");

  const { data, error } = await supabase
    .from("signature_requests")
    .insert({
      user_id: user.id,
      client_id: input.clientId,
      matter_id: input.matterId || null,
      document_id: input.documentId || null,
      title: title.slice(0, 200),
      doc_type: input.docType,
      content_text: contentText.slice(0, 40000),
      amount_eur:
        typeof input.amountEur === "number" && Number.isFinite(input.amountEur)
          ? input.amountEur
          : null,
      status: "pendiente",
      public_token: publicToken,
    })
    .select("id, public_token")
    .single();

  if (error || !data) {
    if (
      error?.code === "42P01" ||
      error?.code === "PGRST205" ||
      (error?.message ?? "").toLowerCase().includes("signature_requests")
    ) {
      return {
        ok: false,
        error:
          "Ejecuta la migración supabase/migrations/008_client_portal_complete.sql en Supabase para pedir firmas electrónicas.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo crear la solicitud de firma.", error),
    };
  }

  if (input.matterId && input.docType === "hoja_encargo") {
    await supabase
      .from("matters")
      .update({ engagement_status: "enviada" })
      .eq("id", input.matterId)
      .eq("user_id", user.id);
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  revalidatePath(`/app/clientes/${input.clientId}`);
  if (input.matterId) revalidatePath(`/app/expedientes/${input.matterId}`);
  revalidatePath("/portal");
  revalidatePath("/portal/firmas");
  return { ok: true, data: { id: data.id, publicToken: data.public_token } };
}

export async function cancelSignatureRequestAction(
  requestId: string,
  matterId?: string | null,
  clientId?: string | null
): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }

  const { error } = await supabase
    .from("signature_requests")
    .update({ status: "cancelado" })
    .eq("id", requestId)
    .eq("user_id", user.id)
    .eq("status", "pendiente");

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo cancelar la solicitud de firma.", error),
    };
  }

  revalidatePath("/app");
  revalidatePath("/app/expedientes");
  if (matterId) revalidatePath(`/app/expedientes/${matterId}`);
  if (clientId) revalidatePath(`/app/clientes/${clientId}`);
  revalidatePath("/portal/firmas");
  return { ok: true };
}

// =============================================================================
// FACTURAS Y PROVISIONES: ESTADO DE PUBLICACIÓN AL PORTAL (NUNCA BORRADORES)
// =============================================================================

export async function updateFinancePortalStatusAction(input: {
  matterId: string;
  entryId?: string;
  invoiceRef?: string;
  portalStatus: FinancePortalStatus;
}): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return { ok: false, error: "Acción reservada al despacho." };
  }

  let query = supabase
    .from("matter_finance_entries")
    .update({
      portal_status: input.portalStatus,
      ...(input.portalStatus !== "borrador" ? { billed: true } : {}),
    })
    .eq("user_id", user.id)
    .eq("matter_id", input.matterId);

  if (input.entryId) {
    query = query.eq("id", input.entryId);
  } else if (input.invoiceRef) {
    query = query.eq("invoice_ref", input.invoiceRef);
  } else {
    return { ok: false, error: "Indica la partida o referencia de factura." };
  }

  const { error } = await query;
  if (error) {
    if ((error.message ?? "").toLowerCase().includes("portal_status")) {
      return {
        ok: false,
        error:
          "Ejecuta la migración supabase/migrations/008_client_portal_complete.sql para emitir facturas al portal.",
      };
    }
    return {
      ok: false,
      error: formatDbError("No se pudo actualizar el estado de la factura.", error),
    };
  }

  revalidatePath(`/app/expedientes/${input.matterId}`);
  revalidatePath("/portal/facturas");
  revalidatePath(`/portal/expedientes/${input.matterId}`);
  return { ok: true };
}

// =============================================================================
// CONECTOR CLAUDE / CHATGPT DEL CLIENTE (URL personal de solo lectura)
// =============================================================================

export async function generatePortalConnectorTokenAction(): Promise<
  CrmActionResult<{ token: string }>
> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };

  const token = `lx_pt_${randomBytes(20).toString("hex")}`;

  // Necesitamos actualizar clients donde portal_user_id = auth.uid() vía RPC o update permitido
  // Como RLS de clients para cliente es solo SELECT, creamos el token solo si tiene fila activa
  const { data: clientRow } = await supabase
    .from("clients")
    .select("id")
    .eq("portal_user_id", user.id)
    .eq("portal_enabled", true)
    .maybeSingle();

  if (!clientRow) {
    return { ok: false, error: "No tienes un portal de cliente activo." };
  }

  const { data, error } = await supabase.rpc("set_own_portal_connector_token", {
    p_token: token,
  });

  if (error) {
    return {
      ok: false,
      error:
        "Ejecuta la migración supabase/migrations/008_client_portal_complete.sql en Supabase para activar el Conector Claude/ChatGPT.",
    };
  }

  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  if (!payload.ok) {
    return {
      ok: false,
      error: payload.error ?? "No se pudo generar la URL personal.",
    };
  }

  revalidatePath("/portal/conector");
  return { ok: true, data: { token } };
}

export async function revokePortalConnectorTokenAction(): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };

  const { data, error } = await supabase.rpc("set_own_portal_connector_token", {
    p_token: null,
  });

  if (error) {
    return {
      ok: false,
      error: formatDbError("No se pudo revocar la URL del conector.", error),
    };
  }

  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  if (!payload.ok) {
    return { ok: false, error: payload.error ?? "No se pudo revocar la URL." };
  }

  revalidatePath("/portal/conector");
  return { ok: true };
}

// =============================================================================
// ELIMINAR PROPIO ACCESO AL PORTAL (desde «Mi cuenta» del cliente)
// =============================================================================

export async function revokeOwnPortalAccessAction(): Promise<CrmActionResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false, error: "Tu sesión ha expirado." };

  const { data, error } = await supabase.rpc("revoke_own_portal_access");
  if (error) {
    return {
      ok: false,
      error: formatDbError(
        "No se pudo eliminar tu acceso al portal. Comprueba que la migración 008 está aplicada.",
        error
      ),
    };
  }

  const payload = (data ?? {}) as { ok?: boolean; error?: string };
  if (!payload.ok) {
    return {
      ok: false,
      error: payload.error ?? "No se pudo revocar tu acceso.",
    };
  }

  await supabase.auth.signOut();
  redirect("/login?tipo=cliente");
}
