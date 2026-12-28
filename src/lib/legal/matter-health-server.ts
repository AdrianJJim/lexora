/**
 * Cargador servidor (sin N+1) para «Salud de los expedientes».
 * Reutiliza las tablas existentes de Lexora con filtrado explícito por `user_id`
 * además del aislamiento RLS de Supabase.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { FirmHoliday } from "@/types/database";
import {
  evaluateMatterHealth,
  evaluatePortfolioHealth,
  type HealthActivityInput,
  type HealthDeadlineInput,
  type HealthDocumentInput,
  type HealthEvaluationOptions,
  type HealthMatterInput,
  type HealthMessageInput,
  type HealthSignatureRequestInput,
  type MatterHealthDiagnosis,
  type PortfolioHealthSummary,
} from "./matter-health";

export interface LoadPortfolioHealthOptions {
  todayIso?: string;
  autonomousCommunity?: string;
  firmHolidays?: Array<
    Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
  >;
  thresholds?: HealthEvaluationOptions["thresholds"];
}

/**
 * Carga y evalúa todos los expedientes del despacho en un único lote de consultas
 * paralelas (cero consultas por expediente / cero N+1).
 */
export async function loadPortfolioHealth(
  supabase: SupabaseClient,
  userId: string,
  options?: LoadPortfolioHealthOptions
): Promise<PortfolioHealthSummary> {
  const [
    mattersRes,
    clientsRes,
    deadlinesRes,
    activitiesRes,
    documentsRes,
    signaturesRes,
    messagesRes,
    profileRes,
    holidaysRes,
  ] = await Promise.all([
    supabase
      .from("matters")
      .select(
        "id, user_id, client_id, reference_number, title, jurisdiction, status, engagement_status, opened_at, created_at, updated_at, deleted_at, custom_fields"
      )
      .eq("user_id", userId),
    supabase.from("clients").select("id, full_name, deleted_at").eq("user_id", userId),
    supabase
      .from("deadlines")
      .select(
        "id, user_id, matter_id, title, item_type, due_date, grace_date, jurisdiction, priority, status, completed_at, notes, deleted_at"
      )
      .eq("user_id", userId),
    supabase
      .from("matter_activities")
      .select("id, user_id, matter_id, activity_type, title, occurred_at, created_at")
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("documents")
      .select("id, user_id, matter_id, name, category, created_at, deleted_at")
      .eq("user_id", userId),
    supabase
      .from("signature_requests")
      .select("id, user_id, matter_id, title, doc_type, status, created_at, signed_at")
      .eq("user_id", userId),
    supabase
      .from("client_messages")
      .select("id, user_id, matter_id, sender_role, created_at")
      .eq("user_id", userId)
      .not("matter_id", "is", null),
    options?.autonomousCommunity !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("profiles")
          .select("autonomous_community")
          .eq("id", userId)
          .maybeSingle(),
    options?.firmHolidays !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("firm_holidays")
          .select("id, holiday_date, name, scope")
          .eq("user_id", userId),
  ]);

  // Fallback si alguna columna reciente (ej. deleted_at/engagement_status) aún no existe en entornos antiguos
  let matters = (mattersRes.data ?? []) as HealthMatterInput[];
  if (mattersRes.error) {
    const fallback = await supabase
      .from("matters")
      .select("*")
      .eq("user_id", userId);
    matters = (fallback.data ?? []) as HealthMatterInput[];
  }

  let deadlines = (deadlinesRes.data ?? []) as HealthDeadlineInput[];
  if (deadlinesRes.error) {
    const fallback = await supabase
      .from("deadlines")
      .select("*")
      .eq("user_id", userId);
    deadlines = (fallback.data ?? []) as HealthDeadlineInput[];
  }

  let documents = (documentsRes.data ?? []) as HealthDocumentInput[];
  if (documentsRes.error) {
    const fallback = await supabase
      .from("documents")
      .select("id, user_id, matter_id, name, category, created_at")
      .eq("user_id", userId);
    documents = (fallback.data ?? []) as HealthDocumentInput[];
  }

  const clientsById = new Map<string, string>(
    ((clientsRes.data ?? []) as Array<{ id: string; full_name: string }>).map(
      (c) => [c.id, c.full_name]
    )
  );

  const activities = activitiesRes.error
    ? []
    : ((activitiesRes.data ?? []) as HealthActivityInput[]);
  const signatureRequests = signaturesRes.error
    ? []
    : ((signaturesRes.data ?? []) as HealthSignatureRequestInput[]);
  const messages = messagesRes.error
    ? []
    : ((messagesRes.data ?? []) as HealthMessageInput[]);

  const autonomousCommunity =
    options?.autonomousCommunity ??
    (profileRes.data as { autonomous_community?: string } | null)
      ?.autonomous_community ??
    "";

  const firmHolidays =
    options?.firmHolidays ??
    (holidaysRes.error
      ? []
      : ((holidaysRes.data ?? []) as Array<
          Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
        >));

  return evaluatePortfolioHealth({
    ownerUserId: userId,
    matters,
    clientsById,
    deadlines,
    activities,
    documents,
    signatureRequests,
    messages,
    options: {
      todayIso: options?.todayIso,
      thresholds: options?.thresholds,
      autonomousCommunity,
      firmHolidays,
    },
  });
}

export interface LoadedSingleMatterHealth {
  diagnosis: MatterHealthDiagnosis;
  clientEmail: string;
  clientPhone: string;
  matterDescription: string;
  matterProceduralPhase: string;
  matterCourt: string;
  matterCaseNumber: string;
}

/**
 * Carga y evalúa el diagnóstico de salud de un único expediente perteneciente al despacho `userId`.
 * Devuelve `null` si el expediente no existe o pertenece a otro despacho.
 */
export async function loadSingleMatterHealth(
  supabase: SupabaseClient,
  userId: string,
  matterId: string,
  options?: LoadPortfolioHealthOptions
): Promise<LoadedSingleMatterHealth | null> {
  const { data: matterData } = await supabase
    .from("matters")
    .select("*")
    .eq("id", matterId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!matterData) return null;
  const matter = matterData as HealthMatterInput & {
    description?: string;
    procedural_phase?: string;
    court?: string;
    case_number?: string;
  };

  const [
    clientRes,
    deadlinesRes,
    activitiesRes,
    documentsRes,
    signaturesRes,
    messagesRes,
    profileRes,
    holidaysRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("id, full_name, email, phone")
      .eq("id", matter.client_id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("deadlines")
      .select("*")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("due_date", { ascending: true }),
    supabase
      .from("matter_activities")
      .select("id, user_id, matter_id, activity_type, title, occurred_at, created_at")
      .eq("matter_id", matter.id)
      .eq("user_id", userId)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("documents")
      .select("id, user_id, matter_id, name, category, created_at, deleted_at")
      .eq("matter_id", matter.id)
      .eq("user_id", userId),
    supabase
      .from("signature_requests")
      .select("id, user_id, matter_id, title, doc_type, status, created_at, signed_at")
      .eq("matter_id", matter.id)
      .eq("user_id", userId),
    supabase
      .from("client_messages")
      .select("id, user_id, matter_id, sender_role, created_at")
      .eq("matter_id", matter.id)
      .eq("user_id", userId),
    options?.autonomousCommunity !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("profiles")
          .select("autonomous_community")
          .eq("id", userId)
          .maybeSingle(),
    options?.firmHolidays !== undefined
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from("firm_holidays")
          .select("id, holiday_date, name, scope")
          .eq("user_id", userId),
  ]);

  const clientRow = clientRes.data as {
    id: string;
    full_name: string;
    email?: string;
    phone?: string;
  } | null;

  const autonomousCommunity =
    options?.autonomousCommunity ??
    (profileRes.data as { autonomous_community?: string } | null)
      ?.autonomous_community ??
    "";
  const firmHolidays =
    options?.firmHolidays ??
    (holidaysRes.error
      ? []
      : ((holidaysRes.data ?? []) as Array<
          Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
        >));

  const diagnosis = evaluateMatterHealth({
    matter,
    clientName: clientRow?.full_name ?? "Cliente",
    deadlines: (deadlinesRes.data ?? []) as HealthDeadlineInput[],
    activities: activitiesRes.error
      ? []
      : ((activitiesRes.data ?? []) as HealthActivityInput[]),
    documents: documentsRes.error
      ? []
      : ((documentsRes.data ?? []) as HealthDocumentInput[]),
    signatureRequests: signaturesRes.error
      ? []
      : ((signaturesRes.data ?? []) as HealthSignatureRequestInput[]),
    messages: messagesRes.error
      ? []
      : ((messagesRes.data ?? []) as HealthMessageInput[]),
    options: {
      ownerUserId: userId,
      todayIso: options?.todayIso,
      thresholds: options?.thresholds,
      autonomousCommunity,
      firmHolidays,
    },
  });

  if (!diagnosis) return null;

  return {
    diagnosis,
    clientEmail: clientRow?.email ?? "",
    clientPhone: clientRow?.phone ?? "",
    matterDescription: matter.description ?? "",
    matterProceduralPhase: matter.procedural_phase ?? "",
    matterCourt: matter.court ?? "",
    matterCaseNumber: matter.case_number ?? "",
  };
}
