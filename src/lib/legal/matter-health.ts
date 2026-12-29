/**
 * Motor determinista de «Salud de los expedientes» (semáforo inteligente) de Lexora.
 *
 * Reglas 100 % deterministas basadas únicamente en registros reales existentes:
 * - Expedientes (`matters`)
 * - Plazos procesales y tareas internas (`deadlines` con `item_type = 'plazo' | 'tarea'`)
 * - Actuaciones (`matter_activities`), documentos (`documents`) y mensajes (`client_messages`)
 * - Solicitudes de firma / documentación pendiente (`signature_requests` y tareas marcadas)
 * - Calendario procesal y festivos (`deadlines.ts` + `holidays.ts` + `firm_holidays`)
 *
 * Nunca confunde tareas internas con plazos judiciales ni deduce alertas sin respaldo documental.
 * Mantiene aislamiento estricto por `user_id` como defensa en profundidad sobre RLS.
 */

import type {
  ActivityType,
  Deadline,
  DocumentCategory,
  FirmHoliday,
  Jurisdiction,
  Matter,
  MatterStatus,
  Priority,
  SignatureDocType,
  SignatureStatus,
} from "@/types/database";
import { formatShortDate } from "@/lib/crm/constants";
import {
  daysUntilDate,
  workingDaysUntilDate,
} from "@/lib/legal/deadlines";

export type MatterHealthStatus = "red" | "yellow" | "green" | "neutral";

export type MatterHealthIssueSeverity = "red" | "yellow";

export type MatterHealthIssueKind =
  | "overdue_deadline"
  | "urgent_deadline"
  | "upcoming_deadline"
  | "overdue_critical_task"
  | "overdue_task"
  | "critical_missing_document"
  | "pending_document"
  | "inactivity"
  | "needs_review";

export type MatterHealthActionType =
  | "create_task"
  | "request_document"
  | "contact_client"
  | "log_activity"
  | "view_deadline"
  | "view_document";

export type MatterHealthTabTarget =
  | "resumen"
  | "plazos"
  | "actuaciones"
  | "documentos"
  | "mensajes";

export interface MatterHealthThresholds {
  /** Días hábiles máximos para considerar un plazo procesal urgente (rojo). Por defecto: 2. */
  urgentDeadlineWorkingDays: number;
  /** Días hábiles máximos para considerar un plazo procesal próximo (amarillo). Por defecto: 7. */
  warningDeadlineWorkingDays: number;
  /** Días naturales sin actividad registrada para alertar por inactividad (amarillo). Por defecto: 30. */
  inactivityDays: number;
}

export const DEFAULT_MATTER_HEALTH_THRESHOLDS: MatterHealthThresholds = {
  urgentDeadlineWorkingDays: 2,
  warningDeadlineWorkingDays: 7,
  inactivityDays: 30,
};

/** Marcadores en `deadlines.notes` para solicitudes de documentación sin duplicar tablas */
export const DOC_REQUEST_MARKER = "[DOC_PENDIENTE]";
export const CRITICAL_DOC_REQUEST_MARKER = "[DOC_IMPRESCINDIBLE]";
export const REVIEW_REQUIRED_MARKER = "[REVISION_PENDIENTE]";

export const HEALTH_STATUS_LABELS: Record<MatterHealthStatus, string> = {
  red: "Atención urgente",
  yellow: "Requiere atención",
  green: "En orden",
  neutral: "Cerrado / Sin evaluación",
};

export const HEALTH_STATUS_SHORT_LABELS: Record<MatterHealthStatus, string> = {
  red: "Urgente",
  yellow: "Atención",
  green: "En orden",
  neutral: "Cerrado",
};

export interface MatterHealthIssue {
  id: string;
  kind: MatterHealthIssueKind;
  severity: MatterHealthIssueSeverity;
  title: string;
  detail: string;
  dueDate?: string | null;
  workingDaysRemaining?: number | null;
  calendarDaysDelta?: number | null;
  recordId?: string;
  targetTab: MatterHealthTabTarget;
  actionLabel: string;
  actionType: MatterHealthActionType;
}

export interface MatterHealthUpcomingAction {
  id: string;
  category: "plazo" | "tarea" | "documento";
  title: string;
  dueDate: string | null;
  graceDate?: string | null;
  workingDaysRemaining: number | null;
  priority: Priority | null;
  severity: MatterHealthIssueSeverity | "info";
  recordId: string;
  targetTab: MatterHealthTabTarget;
}

export interface MatterHealthLastActivity {
  occurredAt: string;
  dateIso: string;
  daysAgo: number;
  description: string;
  source: "activity" | "document" | "message" | "deadline" | "matter";
  activityType?: ActivityType;
}

export interface MatterHealthRecommendation {
  id: string;
  label: string;
  description: string;
  actionType: MatterHealthActionType;
  targetTab?: MatterHealthTabTarget;
  recordId?: string;
}

export interface MatterHealthDiagnosis {
  matterId: string;
  userId: string;
  referenceNumber: string;
  title: string;
  clientId: string;
  clientName: string;
  jurisdiction: Jurisdiction;
  matterStatus: MatterStatus;
  isActive: boolean;
  status: MatterHealthStatus;
  statusLabel: string;
  summary: string;
  primaryReason: string;
  issues: MatterHealthIssue[];
  upcomingActions: MatterHealthUpcomingAction[];
  lastActivity: MatterHealthLastActivity;
  inactivityExceptionReason: string | null;
  nextDueDate: string | null;
  nextDueTitle: string | null;
  nextDueWorkingDays: number | null;
  recommendations: MatterHealthRecommendation[];
  thresholdsUsed: MatterHealthThresholds;
  evaluatedAt: string;
}

export interface PortfolioHealthSummary {
  activeTotal: number;
  redCount: number;
  yellowCount: number;
  greenCount: number;
  neutralCount: number;
  healthyPercentage: number;
  items: MatterHealthDiagnosis[];
  activeItems: MatterHealthDiagnosis[];
  thresholdsUsed: MatterHealthThresholds;
  evaluatedAt: string;
}

/** Subconjuntos ligeros para evitar SELECT * innecesarios y N+1 */
export type HealthMatterInput = Pick<
  Matter,
  | "id"
  | "user_id"
  | "client_id"
  | "reference_number"
  | "title"
  | "jurisdiction"
  | "status"
  | "engagement_status"
  | "opened_at"
  | "created_at"
  | "updated_at"
  | "deleted_at"
  | "custom_fields"
>;

export type HealthDeadlineInput = Pick<
  Deadline,
  | "id"
  | "user_id"
  | "matter_id"
  | "title"
  | "item_type"
  | "due_date"
  | "grace_date"
  | "jurisdiction"
  | "priority"
  | "status"
  | "completed_at"
  | "notes"
  | "deleted_at"
>;

export interface HealthActivityInput {
  id: string;
  user_id: string;
  matter_id: string;
  activity_type: ActivityType;
  title: string;
  occurred_at: string;
  created_at?: string;
}

export interface HealthDocumentInput {
  id: string;
  user_id: string;
  matter_id: string | null;
  name: string;
  category?: DocumentCategory;
  created_at: string;
  deleted_at?: string | null;
}

export interface HealthSignatureRequestInput {
  id: string;
  user_id: string;
  matter_id: string | null;
  title: string;
  doc_type: SignatureDocType;
  status: SignatureStatus;
  created_at: string;
  signed_at?: string | null;
  /** Marcado explícito si la firma/documento es imprescindible para actuación urgente */
  is_critical_for_urgent_action?: boolean;
}

export interface HealthMessageInput {
  id: string;
  user_id: string;
  matter_id: string | null;
  sender_role: "lawyer" | "client";
  created_at: string;
}

export interface HealthEvaluationOptions {
  /** Usuario propietario del despacho (guardia estricta de aislamiento sobre RLS) */
  ownerUserId?: string;
  /** Fecha de referencia YYYY-MM-DD (por defecto hoy UTC) */
  todayIso?: string;
  /** Umbrales personalizables (por defecto 2 / 7 / 30 días) */
  thresholds?: Partial<MatterHealthThresholds>;
  /** Comunidad autónoma del despacho para festivos autonómicos */
  autonomousCommunity?: string;
  /** Festivos propios del despacho */
  firmHolidays?: Array<
    Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
  >;
  /** Festivos locales puntuales YYYY-MM-DD */
  localHolidays?: string[];
  /** Expedientes exentos de alerta de inactividad por acuerdo o espera justificada */
  inactivityExemptMatterIds?: Set<string> | string[];
}

export interface EvaluateSingleMatterHealthInput {
  matter: HealthMatterInput;
  clientName?: string;
  deadlines: HealthDeadlineInput[];
  activities: HealthActivityInput[];
  documents?: HealthDocumentInput[];
  signatureRequests?: HealthSignatureRequestInput[];
  messages?: HealthMessageInput[];
  options?: HealthEvaluationOptions;
}

export interface EvaluatePortfolioHealthInput {
  ownerUserId: string;
  matters: HealthMatterInput[];
  clientsById: Map<string, string> | Record<string, string>;
  deadlines: HealthDeadlineInput[];
  activities: HealthActivityInput[];
  documents?: HealthDocumentInput[];
  signatureRequests?: HealthSignatureRequestInput[];
  messages?: HealthMessageInput[];
  options?: Omit<HealthEvaluationOptions, "ownerUserId">;
}

const VALID_JURISDICTIONS = new Set<string>([
  "civil",
  "mercantil",
  "familia",
  "penal",
  "social",
  "contencioso",
  "administrativa",
  "extrajudicial",
]);

function resolveJurisdiction(
  raw: string | undefined,
  fallback: Jurisdiction
): Jurisdiction {
  if (raw && VALID_JURISDICTIONS.has(raw)) {
    return raw as Jurisdiction;
  }
  return fallback;
}

export function resolveHealthThresholds(
  partial?: Partial<MatterHealthThresholds>
): MatterHealthThresholds {
  const urgent =
    typeof partial?.urgentDeadlineWorkingDays === "number" &&
    Number.isFinite(partial.urgentDeadlineWorkingDays) &&
    partial.urgentDeadlineWorkingDays >= 0
      ? Math.floor(partial.urgentDeadlineWorkingDays)
      : DEFAULT_MATTER_HEALTH_THRESHOLDS.urgentDeadlineWorkingDays;

  const warningRaw =
    typeof partial?.warningDeadlineWorkingDays === "number" &&
    Number.isFinite(partial.warningDeadlineWorkingDays) &&
    partial.warningDeadlineWorkingDays >= urgent
      ? Math.floor(partial.warningDeadlineWorkingDays)
      : DEFAULT_MATTER_HEALTH_THRESHOLDS.warningDeadlineWorkingDays;

  const inactivity =
    typeof partial?.inactivityDays === "number" &&
    Number.isFinite(partial.inactivityDays) &&
    partial.inactivityDays >= 1
      ? Math.floor(partial.inactivityDays)
      : DEFAULT_MATTER_HEALTH_THRESHOLDS.inactivityDays;

  return {
    urgentDeadlineWorkingDays: urgent,
    warningDeadlineWorkingDays: Math.max(warningRaw, urgent),
    inactivityDays: inactivity,
  };
}

/** Construye notas estructuradas para una solicitud de documentación guardada como tarea */
export function buildDocumentRequestNotes(
  userNotes: string,
  options?: { criticalForUrgentAction?: boolean }
): string {
  const marker = options?.criticalForUrgentAction
    ? CRITICAL_DOC_REQUEST_MARKER
    : DOC_REQUEST_MARKER;
  const clean = userNotes
    .replace(CRITICAL_DOC_REQUEST_MARKER, "")
    .replace(DOC_REQUEST_MARKER, "")
    .trim();
  return clean ? `${marker} ${clean}` : marker;
}

export function classifyDocumentRequestTask(
  deadline: Pick<HealthDeadlineInput, "item_type" | "notes">
): "critical" | "pending" | null {
  if (deadline.item_type !== "tarea") return null;
  const notes = deadline.notes ?? "";
  if (notes.includes(CRITICAL_DOC_REQUEST_MARKER)) return "critical";
  if (notes.includes(DOC_REQUEST_MARKER)) return "pending";
  return null;
}

export function isReviewRequiredTask(
  deadline: Pick<HealthDeadlineInput, "item_type" | "notes">
): boolean {
  return (
    deadline.item_type === "tarea" &&
    (deadline.notes ?? "").includes(REVIEW_REQUIRED_MARKER)
  );
}

export function stripHealthMarkers(text: string): string {
  return text
    .replace(CRITICAL_DOC_REQUEST_MARKER, "")
    .replace(DOC_REQUEST_MARKER, "")
    .replace(REVIEW_REQUIRED_MARKER, "")
    .trim();
}

export function isMatterClosedOrInactive(
  matter: Pick<HealthMatterInput, "status" | "deleted_at">
): boolean {
  return (
    Boolean(matter.deleted_at) ||
    matter.status === "cerrado" ||
    matter.status === "archivado"
  );
}

function toIsoDatePart(timestamp: string | null | undefined): string | null {
  if (!timestamp) return null;
  const trimmed = timestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function toEpochMs(timestamp: string | null | undefined): number {
  if (!timestamp) return -Infinity;
  const iso = timestamp.trim();
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? Date.parse(`${iso}T12:00:00Z`)
    : Date.parse(iso);
  return Number.isFinite(ms) ? ms : -Infinity;
}

function computeLastActivity(
  matter: HealthMatterInput,
  activities: HealthActivityInput[],
  documents: HealthDocumentInput[],
  messages: HealthMessageInput[],
  deadlines: HealthDeadlineInput[],
  todayIso: string
): MatterHealthLastActivity {
  type Candidate = {
    occurredAt: string;
    ms: number;
    description: string;
    source: MatterHealthLastActivity["source"];
    activityType?: ActivityType;
  };

  let latest: Candidate | null = null;

  const consider = (cand: Candidate) => {
    if (!Number.isFinite(cand.ms)) return;
    if (!latest || cand.ms > latest.ms) {
      latest = cand;
    }
  };

  for (const act of activities) {
    const ts = act.occurred_at || act.created_at || "";
    consider({
      occurredAt: ts,
      ms: toEpochMs(ts),
      description: act.title || "Actuación registrada",
      source: "activity",
      activityType: act.activity_type,
    });
  }

  for (const doc of documents) {
    if (doc.deleted_at) continue;
    consider({
      occurredAt: doc.created_at,
      ms: toEpochMs(doc.created_at),
      description: `Documento incorporado: ${doc.name}`,
      source: "document",
    });
  }

  for (const msg of messages) {
    consider({
      occurredAt: msg.created_at,
      ms: toEpochMs(msg.created_at),
      description:
        msg.sender_role === "client"
          ? "Mensaje recibido del cliente"
          : "Comunicación enviada al cliente",
      source: "message",
    });
  }

  for (const dl of deadlines) {
    if (dl.deleted_at || dl.status !== "completado" || !dl.completed_at) {
      continue;
    }
    consider({
      occurredAt: dl.completed_at,
      ms: toEpochMs(dl.completed_at),
      description: `Cumplido: ${dl.title}`,
      source: "deadline",
    });
  }

  if (!latest) {
    const fallbackTs = matter.opened_at || matter.created_at;
    latest = {
      occurredAt: fallbackTs,
      ms: toEpochMs(fallbackTs),
      description: "Apertura del expediente",
      source: "matter",
    };
  }

  const chosen = latest as Candidate;
  const dateIso = toIsoDatePart(chosen.occurredAt) ?? todayIso;
  const rawDelta = daysUntilDate(dateIso, todayIso); // negativo si fue en el pasado
  const daysAgo = rawDelta < 0 ? Math.abs(rawDelta) : 0;

  return {
    occurredAt: chosen.occurredAt,
    dateIso,
    daysAgo,
    description: chosen.description,
    source: chosen.source,
    activityType: chosen.activityType,
  };
}

function getInactivityExceptionReason(
  matter: HealthMatterInput,
  options?: HealthEvaluationOptions
): string | null {
  if (matter.status === "suspendido") {
    return "Expediente en estado suspendido (espera procesal).";
  }
  const customFlag = matter.custom_fields?.inactividad_exenta;
  if (customFlag === true || customFlag === "true") {
    return "Excepción de inactividad configurada en el expediente.";
  }
  const exemptIds = options?.inactivityExemptMatterIds;
  if (exemptIds) {
    const matched =
      exemptIds instanceof Set
        ? exemptIds.has(matter.id)
        : exemptIds.includes(matter.id);
    if (matched) {
      return "Expediente exento de control de inactividad.";
    }
  }
  return null;
}

const ISSUE_PRIORITY_ORDER: Record<MatterHealthIssueKind, number> = {
  overdue_deadline: 0,
  urgent_deadline: 1,
  critical_missing_document: 2,
  overdue_critical_task: 3,
  upcoming_deadline: 4,
  pending_document: 5,
  overdue_task: 6,
  inactivity: 7,
  needs_review: 8,
};

function sortIssues(issues: MatterHealthIssue[]): MatterHealthIssue[] {
  return [...issues].sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === "red" ? -1 : 1;
    }
    const kindDiff = ISSUE_PRIORITY_ORDER[a.kind] - ISSUE_PRIORITY_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    const aDue = a.dueDate ?? "9999-12-31";
    const bDue = b.dueDate ?? "9999-12-31";
    return aDue.localeCompare(bDue);
  });
}

function buildDeterministicSummary(
  status: MatterHealthStatus,
  issues: MatterHealthIssue[],
  lastActivity: MatterHealthLastActivity,
  matterStatus: MatterStatus
): string {
  if (status === "neutral") {
    return matterStatus === "archivado"
      ? "Expediente archivado. No computa en los indicadores de salud de asuntos activos."
      : "Expediente cerrado. No computa en los indicadores de salud de asuntos activos.";
  }

  if (status === "green") {
    return "Expediente en orden. No se han detectado incidencias ni actuaciones urgentes.";
  }

  const top = issues[0];
  if (!top) {
    return "Expediente en orden. No se han detectado incidencias ni actuaciones urgentes.";
  }

  if (status === "red") {
    const extraCount = issues.length - 1;
    const suffix =
      extraCount > 0
        ? ` Además, presenta ${extraCount} ${
            extraCount === 1 ? "incidencia adicional" : "incidencias adicionales"
          }.`
        : "";

    if (top.kind === "overdue_deadline") {
      return `Atención: existe un plazo procesal vencido (${top.title}). Es imprescindible revisar y regularizar la actuación de inmediato.${suffix}`;
    }
    if (top.kind === "urgent_deadline") {
      const wd = top.workingDaysRemaining ?? 0;
      const cal = top.calendarDaysDelta ?? 0;
      const whenText =
        wd <= 0
          ? cal <= 0
            ? "vence hoy"
            : cal === 1
            ? "vence mañana sin días hábiles previos"
            : `vence en ${cal} días naturales sin días hábiles previos`
          : wd === 1
          ? "vence el próximo día hábil"
          : `vence en ${wd} días hábiles`;
      return `Atención: existe un plazo procesal que ${whenText} (${top.title}). Es necesario revisar la actuación pendiente.${suffix}`;
    }
    if (top.kind === "critical_missing_document") {
      return `Atención: falta documentación imprescindible para una actuación urgente (${top.title}).${suffix}`;
    }
    if (top.kind === "overdue_critical_task") {
      return `Atención: existe una tarea crítica fuera de plazo (${top.title}). Requiere intervención prioritaria.${suffix}`;
    }
    return `Atención urgente: ${top.detail}.${suffix}`;
  }

  // Amarillo: combinar motivos principales de forma clara y natural
  const hasInactivity = issues.some((i) => i.kind === "inactivity");
  const hasPendingDoc = issues.some((i) => i.kind === "pending_document");
  const upcomingDeadline = issues.find((i) => i.kind === "upcoming_deadline");
  const overdueTask = issues.find((i) => i.kind === "overdue_task");

  if (hasInactivity && hasPendingDoc) {
    return `El expediente lleva ${lastActivity.daysAgo} días sin actividad y tiene documentación pendiente de recibir del cliente.`;
  }
  if (upcomingDeadline) {
    const wd = upcomingDeadline.workingDaysRemaining ?? 0;
    const rest =
      issues.length > 1
        ? ` También presenta ${issues.length - 1} ${
            issues.length - 1 === 1 ? "aviso adicional" : "avisos adicionales"
          }.`
        : "";
    return `Tiene un plazo próximo a vencer en ${wd} ${
      wd === 1 ? "día hábil" : "días hábiles"
    } (${upcomingDeadline.title}).${rest}`;
  }
  if (hasPendingDoc) {
    const docIssue = issues.find((i) => i.kind === "pending_document")!;
    return `Tiene documentación solicitada pendiente de recibir (${docIssue.title}).`;
  }
  if (overdueTask) {
    return `Tiene una tarea interna pendiente fuera de plazo (${overdueTask.title}).`;
  }
  if (hasInactivity) {
    return `El expediente lleva ${lastActivity.daysAgo} días sin actividad registrada. Conviene revisar el estado del procedimiento.`;
  }

  return `${top.detail}.`;
}

function buildRecommendations(
  status: MatterHealthStatus,
  issues: MatterHealthIssue[]
): MatterHealthRecommendation[] {
  if (status === "neutral") return [];

  const recs: MatterHealthRecommendation[] = [];
  const seen = new Set<string>();
  const add = (rec: MatterHealthRecommendation) => {
    if (seen.has(rec.id)) return;
    seen.add(rec.id);
    recs.push(rec);
  };

  for (const issue of issues) {
    switch (issue.kind) {
      case "overdue_deadline":
      case "urgent_deadline":
      case "upcoming_deadline":
        add({
          id: `check-deadline-${issue.recordId ?? "plazos"}`,
          label: "Consultar plazo",
          description: `Revisar el vencimiento «${issue.title}» y marcarlo como cumplido una vez presentado.`,
          actionType: "view_deadline",
          targetTab: "plazos",
          recordId: issue.recordId,
        });
        add({
          id: "log-procedural-step",
          label: "Registrar actuación",
          description:
            "Anotar el escrito o trámite realizado en la bitácora del expediente.",
          actionType: "log_activity",
          targetTab: "actuaciones",
        });
        break;
      case "critical_missing_document":
      case "pending_document":
        add({
          id: "contact-client-docs",
          label: "Contactar con el cliente",
          description:
            "Recordar al cliente el envío o firma de la documentación pendiente.",
          actionType: "contact_client",
          targetTab: "mensajes",
        });
        add({
          id: "request-doc-followup",
          label: "Solicitar documentación",
          description:
            "Registrar una solicitud formal o comprobar los archivos recibidos en Documentos.",
          actionType: "request_document",
          targetTab: "documentos",
        });
        break;
      case "overdue_critical_task":
      case "overdue_task":
        add({
          id: `review-task-${issue.recordId ?? "plazos"}`,
          label: "Revisar tarea pendiente",
          description: `Completar o reprogramar la tarea «${issue.title}».`,
          actionType: "view_deadline",
          targetTab: "plazos",
          recordId: issue.recordId,
        });
        break;
      case "inactivity":
        add({
          id: "log-activity-followup",
          label: "Registrar actuación",
          description:
            "Revisar el estado del procedimiento y dejar constancia en la bitácora.",
          actionType: "log_activity",
          targetTab: "actuaciones",
        });
        add({
          id: "contact-client-status",
          label: "Contactar con el cliente",
          description:
            "Informar al cliente o recabar novedades para reactivar el expediente.",
          actionType: "contact_client",
          targetTab: "mensajes",
        });
        break;
      case "needs_review":
        add({
          id: "create-review-task",
          label: "Crear tarea",
          description:
            "Planificar una revisión concreta de la información pendiente.",
          actionType: "create_task",
          targetTab: "plazos",
        });
        break;
    }
  }

  if (status === "green") {
    add({
      id: "green-log-activity",
      label: "Registrar actuación",
      description: "Mantén actualizada la bitácora tras cada gestión.",
      actionType: "log_activity",
      targetTab: "actuaciones",
    });
    add({
      id: "green-create-task",
      label: "Crear tarea",
      description: "Programa el siguiente hito o recordatorio interno.",
      actionType: "create_task",
      targetTab: "plazos",
    });
  }

  return recs.slice(0, 5);
}

/**
 * Evalúa la salud de un único expediente de forma 100 % determinista.
 * Devuelve `null` si el expediente no pertenece al `ownerUserId` indicado (aislamiento de despacho).
 */
export function evaluateMatterHealth(
  input: EvaluateSingleMatterHealthInput
): MatterHealthDiagnosis | null {
  const { matter, options } = input;
  const ownerUserId = options?.ownerUserId ?? matter.user_id;

  // Defensa en profundidad: nunca diagnosticar un expediente de otro despacho
  if (matter.user_id !== ownerUserId) {
    return null;
  }

  const todayIso =
    options?.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso)
      ? options.todayIso
      : new Date().toISOString().slice(0, 10);

  const thresholds = resolveHealthThresholds(options?.thresholds);
  const clientName = input.clientName?.trim() || "Cliente";

  // Filtrado estricto por user_id y matter_id
  const matterDeadlines = (input.deadlines ?? []).filter(
    (d) =>
      d.user_id === ownerUserId &&
      d.matter_id === matter.id &&
      !d.deleted_at
  );
  const matterActivities = (input.activities ?? []).filter(
    (a) => a.user_id === ownerUserId && a.matter_id === matter.id
  );
  const matterDocuments = (input.documents ?? []).filter(
    (doc) =>
      doc.user_id === ownerUserId &&
      doc.matter_id === matter.id &&
      !doc.deleted_at
  );
  const matterSignatures = (input.signatureRequests ?? []).filter(
    (sr) => sr.user_id === ownerUserId && sr.matter_id === matter.id
  );
  const matterMessages = (input.messages ?? []).filter(
    (msg) => msg.user_id === ownerUserId && msg.matter_id === matter.id
  );

  const lastActivity = computeLastActivity(
    matter,
    matterActivities,
    matterDocuments,
    matterMessages,
    matterDeadlines,
    todayIso
  );

  // Expedientes cerrados, archivados o en papelera -> estado neutro (excluidos de activos)
  if (isMatterClosedOrInactive(matter)) {
    const summary = buildDeterministicSummary(
      "neutral",
      [],
      lastActivity,
      matter.status
    );
    return {
      matterId: matter.id,
      userId: matter.user_id,
      referenceNumber: matter.reference_number,
      title: matter.title,
      clientId: matter.client_id,
      clientName,
      jurisdiction: matter.jurisdiction,
      matterStatus: matter.status,
      isActive: false,
      status: "neutral",
      statusLabel: HEALTH_STATUS_LABELS.neutral,
      summary,
      primaryReason:
        matter.status === "archivado"
          ? "Expediente archivado"
          : "Expediente cerrado",
      issues: [],
      upcomingActions: [],
      lastActivity,
      inactivityExceptionReason: null,
      nextDueDate: null,
      nextDueTitle: null,
      nextDueWorkingDays: null,
      recommendations: [],
      thresholdsUsed: thresholds,
      evaluatedAt: todayIso,
    };
  }

  const pendingDeadlines = matterDeadlines.filter(
    (d) => d.status === "pendiente"
  );
  const issues: MatterHealthIssue[] = [];
  const upcomingActions: MatterHealthUpcomingAction[] = [];

  // 1. Plazos procesales (item_type === "plazo") — nunca mezclar con tareas internas
  const pendingJudicialDeadlines = pendingDeadlines
    .filter((d) => d.item_type === "plazo")
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  for (const dl of pendingJudicialDeadlines) {
    const jurisdiction = resolveJurisdiction(
      dl.jurisdiction,
      matter.jurisdiction
    );
    const workingDays = workingDaysUntilDate(dl.due_date, todayIso, {
      jurisdiction,
      autonomousCommunity: options?.autonomousCommunity,
      firmHolidays: options?.firmHolidays,
      localHolidays: options?.localHolidays,
    });
    const calendarDelta = daysUntilDate(dl.due_date, todayIso);

    if (workingDays < 0) {
      const daysOverdue = Math.abs(calendarDelta);
      issues.push({
        id: `dl-overdue-${dl.id}`,
        kind: "overdue_deadline",
        severity: "red",
        title: dl.title,
        detail: `Plazo procesal vencido el ${formatShortDate(dl.due_date)} (hace ${daysOverdue} ${
          daysOverdue === 1 ? "día" : "días"
        })`,
        dueDate: dl.due_date,
        workingDaysRemaining: workingDays,
        calendarDaysDelta: calendarDelta,
        recordId: dl.id,
        targetTab: "plazos",
        actionLabel: "Consultar plazo",
        actionType: "view_deadline",
      });
      upcomingActions.push({
        id: `ua-dl-${dl.id}`,
        category: "plazo",
        title: dl.title,
        dueDate: dl.due_date,
        graceDate: dl.grace_date,
        workingDaysRemaining: workingDays,
        priority: dl.priority,
        severity: "red",
        recordId: dl.id,
        targetTab: "plazos",
      });
    } else if (workingDays <= thresholds.urgentDeadlineWorkingDays) {
      const whenLabel =
        workingDays === 0
          ? calendarDelta <= 0
            ? "vence hoy"
            : calendarDelta === 1
            ? "vence mañana (sin días hábiles previos)"
            : `vence en ${calendarDelta} días naturales (sin días hábiles previos)`
          : workingDays === 1
          ? "vence el próximo día hábil"
          : `vence en ${workingDays} días hábiles`;
      issues.push({
        id: `dl-urgent-${dl.id}`,
        kind: "urgent_deadline",
        severity: "red",
        title: dl.title,
        detail: `Plazo procesal urgente: ${whenLabel} (${formatShortDate(dl.due_date)})`,
        dueDate: dl.due_date,
        workingDaysRemaining: workingDays,
        calendarDaysDelta: calendarDelta,
        recordId: dl.id,
        targetTab: "plazos",
        actionLabel: "Consultar plazo",
        actionType: "view_deadline",
      });
      upcomingActions.push({
        id: `ua-dl-${dl.id}`,
        category: "plazo",
        title: dl.title,
        dueDate: dl.due_date,
        graceDate: dl.grace_date,
        workingDaysRemaining: workingDays,
        priority: dl.priority,
        severity: "red",
        recordId: dl.id,
        targetTab: "plazos",
      });
    } else if (workingDays <= thresholds.warningDeadlineWorkingDays) {
      issues.push({
        id: `dl-upcoming-${dl.id}`,
        kind: "upcoming_deadline",
        severity: "yellow",
        title: dl.title,
        detail: `Plazo procesal próximo: vence en ${workingDays} días hábiles (${formatShortDate(dl.due_date)})`,
        dueDate: dl.due_date,
        workingDaysRemaining: workingDays,
        calendarDaysDelta: calendarDelta,
        recordId: dl.id,
        targetTab: "plazos",
        actionLabel: "Consultar plazo",
        actionType: "view_deadline",
      });
      upcomingActions.push({
        id: `ua-dl-${dl.id}`,
        category: "plazo",
        title: dl.title,
        dueDate: dl.due_date,
        graceDate: dl.grace_date,
        workingDaysRemaining: workingDays,
        priority: dl.priority,
        severity: "yellow",
        recordId: dl.id,
        targetTab: "plazos",
      });
    } else {
      upcomingActions.push({
        id: `ua-dl-${dl.id}`,
        category: "plazo",
        title: dl.title,
        dueDate: dl.due_date,
        graceDate: dl.grace_date,
        workingDaysRemaining: workingDays,
        priority: dl.priority,
        severity: "info",
        recordId: dl.id,
        targetTab: "plazos",
      });
    }
  }

  // 2. Tareas internas y solicitudes de documentación registradas como tarea (item_type === "tarea")
  const pendingTasks = pendingDeadlines
    .filter((d) => d.item_type === "tarea")
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  for (const task of pendingTasks) {
    const docReqKind = classifyDocumentRequestTask(task);
    const calendarDelta = daysUntilDate(task.due_date, todayIso);
    const isOverdue = calendarDelta < 0;
    const isCritical = task.priority === "urgente";

    if (docReqKind === "critical") {
      issues.push({
        id: `doc-critical-${task.id}`,
        kind: "critical_missing_document",
        severity: "red",
        title: task.title,
        detail: `Documentación imprescindible pendiente para actuación urgente (${formatShortDate(task.due_date)})`,
        dueDate: task.due_date,
        calendarDaysDelta: calendarDelta,
        recordId: task.id,
        targetTab: "documentos",
        actionLabel: "Ver documentos",
        actionType: "view_document",
      });
      upcomingActions.push({
        id: `ua-doc-${task.id}`,
        category: "documento",
        title: task.title,
        dueDate: task.due_date,
        workingDaysRemaining: null,
        priority: task.priority,
        severity: "red",
        recordId: task.id,
        targetTab: "documentos",
      });
      continue;
    }

    if (docReqKind === "pending") {
      const severity: MatterHealthIssueSeverity =
        isCritical && isOverdue ? "red" : "yellow";
      issues.push({
        id: `doc-pending-${task.id}`,
        kind:
          severity === "red"
            ? "critical_missing_document"
            : "pending_document",
        severity,
        title: task.title,
        detail: isOverdue
          ? `Documentación solicitada pendiente (fecha prevista ${formatShortDate(task.due_date)})`
          : `Documentación solicitada pendiente de recibir del cliente (prevista ${formatShortDate(task.due_date)})`,
        dueDate: task.due_date,
        calendarDaysDelta: calendarDelta,
        recordId: task.id,
        targetTab: "documentos",
        actionLabel: "Solicitar documentación",
        actionType: "request_document",
      });
      upcomingActions.push({
        id: `ua-doc-${task.id}`,
        category: "documento",
        title: task.title,
        dueDate: task.due_date,
        workingDaysRemaining: null,
        priority: task.priority,
        severity,
        recordId: task.id,
        targetTab: "documentos",
      });
      continue;
    }

    if (isReviewRequiredTask(task)) {
      issues.push({
        id: `review-${task.id}`,
        kind: "needs_review",
        severity: isCritical && isOverdue ? "red" : "yellow",
        title: task.title,
        detail: `Información marcada para revisión (${formatShortDate(task.due_date)})`,
        dueDate: task.due_date,
        calendarDaysDelta: calendarDelta,
        recordId: task.id,
        targetTab: "plazos",
        actionLabel: "Consultar tarea",
        actionType: "view_deadline",
      });
      upcomingActions.push({
        id: `ua-task-${task.id}`,
        category: "tarea",
        title: task.title,
        dueDate: task.due_date,
        workingDaysRemaining: null,
        priority: task.priority,
        severity: isCritical && isOverdue ? "red" : "yellow",
        recordId: task.id,
        targetTab: "plazos",
      });
      continue;
    }

    // Tarea interna ordinaria: solo alerta cuando supera su fecha límite
    if (isOverdue) {
      const daysOverdue = Math.abs(calendarDelta);
      if (isCritical) {
        issues.push({
          id: `task-critical-${task.id}`,
          kind: "overdue_critical_task",
          severity: "red",
          title: task.title,
          detail: `Tarea crítica vencida el ${formatShortDate(task.due_date)} (hace ${daysOverdue} ${
            daysOverdue === 1 ? "día" : "días"
          })`,
          dueDate: task.due_date,
          calendarDaysDelta: calendarDelta,
          recordId: task.id,
          targetTab: "plazos",
          actionLabel: "Revisar tarea",
          actionType: "view_deadline",
        });
      } else {
        issues.push({
          id: `task-overdue-${task.id}`,
          kind: "overdue_task",
          severity: "yellow",
          title: task.title,
          detail: `Tarea interna fuera de plazo desde el ${formatShortDate(task.due_date)} (hace ${daysOverdue} ${
            daysOverdue === 1 ? "día" : "días"
          })`,
          dueDate: task.due_date,
          calendarDaysDelta: calendarDelta,
          recordId: task.id,
          targetTab: "plazos",
          actionLabel: "Revisar tarea",
          actionType: "view_deadline",
        });
      }
      upcomingActions.push({
        id: `ua-task-${task.id}`,
        category: "tarea",
        title: task.title,
        dueDate: task.due_date,
        workingDaysRemaining: null,
        priority: task.priority,
        severity: isCritical ? "red" : "yellow",
        recordId: task.id,
        targetTab: "plazos",
      });
    } else {
      upcomingActions.push({
        id: `ua-task-${task.id}`,
        category: "tarea",
        title: task.title,
        dueDate: task.due_date,
        workingDaysRemaining: null,
        priority: task.priority,
        severity: "info",
        recordId: task.id,
        targetTab: "plazos",
      });
    }
  }

  // 3. Solicitudes de firma / documentación pendiente en `signature_requests`
  const pendingSignatures = matterSignatures.filter(
    (sr) => sr.status === "pendiente"
  );
  let hasPendingEngagementSignature = false;

  for (const sr of pendingSignatures) {
    if (sr.doc_type === "hoja_encargo") {
      hasPendingEngagementSignature = true;
    }
    const isCriticalDoc = Boolean(sr.is_critical_for_urgent_action);
    issues.push({
      id: `sig-${sr.id}`,
      kind: isCriticalDoc ? "critical_missing_document" : "pending_document",
      severity: isCriticalDoc ? "red" : "yellow",
      title: sr.title,
      detail: isCriticalDoc
        ? `Documentación imprescindible pendiente de firma del cliente: ${sr.title}`
        : `Pendiente de firma/recepción del cliente: ${sr.title}`,
      dueDate: null,
      recordId: sr.id,
      targetTab: "documentos",
      actionLabel: "Contactar con el cliente",
      actionType: "contact_client",
    });
    upcomingActions.push({
      id: `ua-sig-${sr.id}`,
      category: "documento",
      title: `${sr.title} (pendiente de firma)`,
      dueDate: null,
      workingDaysRemaining: null,
      priority: isCriticalDoc ? "urgente" : "media",
      severity: isCriticalDoc ? "red" : "yellow",
      recordId: sr.id,
      targetTab: "documentos",
    });
  }

  // Hoja de encargo enviada explícitamente y aún no firmada (evitando duplicar si ya hay signature_request)
  if (
    matter.engagement_status === "enviada" &&
    !hasPendingEngagementSignature
  ) {
    issues.push({
      id: `engagement-sent-${matter.id}`,
      kind: "pending_document",
      severity: "yellow",
      title: "Hoja de encargo enviada",
      detail:
        "La hoja de encargo fue enviada al cliente y todavía está pendiente de firma",
      dueDate: null,
      targetTab: "resumen",
      actionLabel: "Contactar con el cliente",
      actionType: "contact_client",
    });
  }

  // 4. Inactividad prolongada (> 30 días naturales salvo excepción aplicable)
  const inactivityExceptionReason = getInactivityExceptionReason(
    matter,
    options
  );
  if (
    !inactivityExceptionReason &&
    lastActivity.daysAgo > thresholds.inactivityDays
  ) {
    issues.push({
      id: `inactivity-${matter.id}`,
      kind: "inactivity",
      severity: "yellow",
      title: `Sin actividad desde hace ${lastActivity.daysAgo} días`,
      detail: `Última actividad registrada el ${formatShortDate(lastActivity.dateIso)} (hace ${lastActivity.daysAgo} días)`,
      dueDate: null,
      calendarDaysDelta: -lastActivity.daysAgo,
      targetTab: "actuaciones",
      actionLabel: "Registrar actuación",
      actionType: "log_activity",
    });
  }

  const sortedIssues = sortIssues(issues);

  const hasRed = sortedIssues.some((i) => i.severity === "red");
  const hasYellow = sortedIssues.some((i) => i.severity === "yellow");
  const status: MatterHealthStatus = hasRed
    ? "red"
    : hasYellow
    ? "yellow"
    : "green";

  // Próximo vencimiento (prioriza plazos procesales; si no hay, tareas pendientes)
  const nextDeadlineItem =
    pendingJudicialDeadlines[0] ?? pendingTasks[0] ?? null;
  let nextDueWorkingDays: number | null = null;
  if (nextDeadlineItem) {
    const jurisdiction = resolveJurisdiction(
      nextDeadlineItem.jurisdiction,
      matter.jurisdiction
    );
    nextDueWorkingDays = workingDaysUntilDate(
      nextDeadlineItem.due_date,
      todayIso,
      {
        jurisdiction,
        autonomousCommunity: options?.autonomousCommunity,
        firmHolidays: options?.firmHolidays,
        localHolidays: options?.localHolidays,
      }
    );
  }

  const summary = buildDeterministicSummary(
    status,
    sortedIssues,
    lastActivity,
    matter.status
  );
  const primaryReason =
    sortedIssues[0]?.detail ??
    "Sin incidencias ni actuaciones urgentes pendientes";

  // Ordenar próximas actuaciones por gravedad y fecha
  const severityOrder: Record<MatterHealthUpcomingAction["severity"], number> =
    {
      red: 0,
      yellow: 1,
      info: 2,
    };
  upcomingActions.sort((a, b) => {
    const sevDiff = severityOrder[a.severity] - severityOrder[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const aDue = a.dueDate ?? "9999-12-31";
    const bDue = b.dueDate ?? "9999-12-31";
    return aDue.localeCompare(bDue);
  });

  return {
    matterId: matter.id,
    userId: matter.user_id,
    referenceNumber: matter.reference_number,
    title: matter.title,
    clientId: matter.client_id,
    clientName,
    jurisdiction: matter.jurisdiction,
    matterStatus: matter.status,
    isActive: true,
    status,
    statusLabel: HEALTH_STATUS_LABELS[status],
    summary,
    primaryReason,
    issues: sortedIssues,
    upcomingActions: upcomingActions.slice(0, 8),
    lastActivity,
    inactivityExceptionReason,
    nextDueDate: nextDeadlineItem?.due_date ?? null,
    nextDueTitle: nextDeadlineItem?.title ?? null,
    nextDueWorkingDays,
    recommendations: buildRecommendations(status, sortedIssues),
    thresholdsUsed: thresholds,
    evaluatedAt: todayIso,
  };
}

const STATUS_SORT_RANK: Record<MatterHealthStatus, number> = {
  red: 0,
  yellow: 1,
  green: 2,
  neutral: 3,
};

/**
 * Evalúa toda la cartera de expedientes de un despacho en una sola pasada (O(N), sin N+1).
 * Garantiza aislamiento estricto por `ownerUserId` y ordena por gravedad + proximidad de vencimiento.
 */
export function evaluatePortfolioHealth(
  input: EvaluatePortfolioHealthInput
): PortfolioHealthSummary {
  const { ownerUserId, options } = input;
  const todayIso =
    options?.todayIso && /^\d{4}-\d{2}-\d{2}$/.test(options.todayIso)
      ? options.todayIso
      : new Date().toISOString().slice(0, 10);
  const thresholds = resolveHealthThresholds(options?.thresholds);

  const getClientName = (clientId: string): string => {
    if (input.clientsById instanceof Map) {
      return input.clientsById.get(clientId) ?? "Cliente";
    }
    return input.clientsById[clientId] ?? "Cliente";
  };

  // Pre-indexar por matter_id respetando aislamiento de despacho (ownerUserId)
  const deadlinesByMatter = new Map<string, HealthDeadlineInput[]>();
  for (const dl of input.deadlines ?? []) {
    if (dl.user_id !== ownerUserId || !dl.matter_id || dl.deleted_at) continue;
    const list = deadlinesByMatter.get(dl.matter_id);
    if (list) list.push(dl);
    else deadlinesByMatter.set(dl.matter_id, [dl]);
  }

  const activitiesByMatter = new Map<string, HealthActivityInput[]>();
  for (const act of input.activities ?? []) {
    if (act.user_id !== ownerUserId || !act.matter_id) continue;
    const list = activitiesByMatter.get(act.matter_id);
    if (list) list.push(act);
    else activitiesByMatter.set(act.matter_id, [act]);
  }

  const documentsByMatter = new Map<string, HealthDocumentInput[]>();
  for (const doc of input.documents ?? []) {
    if (doc.user_id !== ownerUserId || !doc.matter_id || doc.deleted_at) {
      continue;
    }
    const list = documentsByMatter.get(doc.matter_id);
    if (list) list.push(doc);
    else documentsByMatter.set(doc.matter_id, [doc]);
  }

  const signaturesByMatter = new Map<string, HealthSignatureRequestInput[]>();
  for (const sr of input.signatureRequests ?? []) {
    if (sr.user_id !== ownerUserId || !sr.matter_id) continue;
    const list = signaturesByMatter.get(sr.matter_id);
    if (list) list.push(sr);
    else signaturesByMatter.set(sr.matter_id, [sr]);
  }

  const messagesByMatter = new Map<string, HealthMessageInput[]>();
  for (const msg of input.messages ?? []) {
    if (msg.user_id !== ownerUserId || !msg.matter_id) continue;
    const list = messagesByMatter.get(msg.matter_id);
    if (list) list.push(msg);
    else messagesByMatter.set(msg.matter_id, [msg]);
  }

  const items: MatterHealthDiagnosis[] = [];
  for (const matter of input.matters ?? []) {
    // Aislamiento estricto: ignorar expedientes de otros despachos o en papelera
    if (matter.user_id !== ownerUserId || matter.deleted_at) continue;

    const diagnosis = evaluateMatterHealth({
      matter,
      clientName: getClientName(matter.client_id),
      deadlines: deadlinesByMatter.get(matter.id) ?? [],
      activities: activitiesByMatter.get(matter.id) ?? [],
      documents: documentsByMatter.get(matter.id) ?? [],
      signatureRequests: signaturesByMatter.get(matter.id) ?? [],
      messages: messagesByMatter.get(matter.id) ?? [],
      options: {
        ...options,
        ownerUserId,
        todayIso,
        thresholds,
      },
    });

    if (diagnosis) {
      items.push(diagnosis);
    }
  }

  // Orden: gravedad (rojo > amarillo > verde > neutro) -> proximidad vencimiento -> mayor inactividad -> referencia
  items.sort((a, b) => {
    const rankDiff = STATUS_SORT_RANK[a.status] - STATUS_SORT_RANK[b.status];
    if (rankDiff !== 0) return rankDiff;

    const aDue = a.nextDueDate ?? "9999-12-31";
    const bDue = b.nextDueDate ?? "9999-12-31";
    if (aDue !== bDue) return aDue.localeCompare(bDue);

    const staleDiff = b.lastActivity.daysAgo - a.lastActivity.daysAgo;
    if (staleDiff !== 0) return staleDiff;

    return a.referenceNumber.localeCompare(b.referenceNumber);
  });

  const activeItems = items.filter((i) => i.isActive);
  const redCount = activeItems.filter((i) => i.status === "red").length;
  const yellowCount = activeItems.filter((i) => i.status === "yellow").length;
  const greenCount = activeItems.filter((i) => i.status === "green").length;
  const neutralCount = items.length - activeItems.length;
  const activeTotal = activeItems.length;
  const healthyPercentage =
    activeTotal > 0 ? Math.round((greenCount / activeTotal) * 100) : 100;

  return {
    activeTotal,
    redCount,
    yellowCount,
    greenCount,
    neutralCount,
    healthyPercentage,
    items,
    activeItems,
    thresholdsUsed: thresholds,
    evaluatedAt: todayIso,
  };
}
