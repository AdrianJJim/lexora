"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FilePlus2,
  FileText,
  History,
  ListChecks,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
} from "lucide-react";
import type {
  MatterHealthActionType,
  MatterHealthDiagnosis,
  MatterHealthIssue,
  MatterHealthStatus,
  MatterHealthTabTarget,
} from "@/lib/legal/matter-health";
import type { MatterHealthAiAnalysis } from "@/app/api/ai/matter-health/route";
import type { Priority } from "@/types/database";
import { formatShortDate } from "@/lib/crm/constants";
import { Badge, MatterHealthBadge } from "@/components/ui/StatusBadge";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import { useLocale } from "@/components/i18n/LocaleProvider";

interface MatterHealthPanelProps {
  diagnosis: MatterHealthDiagnosis;
  expanded: boolean;
  onToggleExpanded: () => void;
  hasDocuments: boolean;
  hasClient: boolean;
  onGoToTab: (tab: MatterHealthTabTarget) => void;
  onCreateTask: (preset?: {
    title?: string;
    priority?: Priority;
    dueDate?: string;
    notes?: string;
  }) => void;
  onRequestDocument: () => void;
  onContactClient: (draftBody?: string) => void;
  onLogActivity: () => void;
  onConsultDeadline: (deadlineId?: string) => void;
  onViewDocuments: () => void;
  onCompleteDeadline?: (deadlineId: string) => Promise<void>;
}

const BANNER_CLASSES: Record<MatterHealthStatus, string> = {
  red: "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]/55",
  yellow: "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)]/55",
  green: "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)]/45",
  neutral: "border-[var(--dd-border)] bg-[var(--dd-surface-raised)]",
};

const TITLE_ACCENT: Record<MatterHealthStatus, string> = {
  red: "text-[var(--dd-danger)]",
  yellow: "text-[var(--dd-warning)]",
  green: "text-[var(--dd-success)]",
  neutral: "text-[var(--dd-text-secondary)]",
};

export function MatterHealthPanel({
  diagnosis,
  expanded,
  onToggleExpanded,
  hasDocuments,
  hasClient,
  onGoToTab,
  onCreateTask,
  onRequestDocument,
  onContactClient,
  onLogActivity,
  onConsultDeadline,
  onViewDocuments,
  onCompleteDeadline,
}: MatterHealthPanelProps) {
  const { locale } = useLocale();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<MatterHealthAiAnalysis | null>(
    null
  );
  const [completingId, setCompletingId] = useState<string | null>(null);

  function executeQuickAction(
    actionType: MatterHealthActionType,
    targetTab?: MatterHealthTabTarget,
    recordId?: string
  ) {
    switch (actionType) {
      case "create_task":
        onCreateTask();
        break;
      case "request_document":
        onRequestDocument();
        break;
      case "contact_client":
        onContactClient();
        break;
      case "log_activity":
        onLogActivity();
        break;
      case "view_deadline":
        onConsultDeadline(recordId);
        break;
      case "view_document":
        onViewDocuments();
        break;
      default:
        if (targetTab) onGoToTab(targetTab);
    }
  }

  async function handleAnalyzeWithLexor() {
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await fetch("/api/ai/matter-health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matterId: diagnosis.matterId,
          locale,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        analysis?: MatterHealthAiAnalysis;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.analysis) {
        setAiError(
          data.error ?? "No se pudo generar el análisis con Lexor IA."
        );
        return;
      }
      setAiAnalysis(data.analysis);
    } catch {
      setAiError("Error de conexión al consultar Lexor IA.");
    } finally {
      setAiLoading(false);
    }
  }

  async function handleMarkDone(recordId: string) {
    if (!onCompleteDeadline) return;
    setCompletingId(recordId);
    try {
      await onCompleteDeadline(recordId);
    } finally {
      setCompletingId(null);
    }
  }

  const issueDot = (issue: MatterHealthIssue) =>
    issue.severity === "red"
      ? "bg-[var(--dd-danger)]"
      : "bg-[var(--dd-warning)]";

  return (
    <section
      id="matter-health-diagnosis"
      aria-label="Diagnóstico de salud del expediente"
      className={`rounded-[var(--dd-radius-lg)] border overflow-hidden transition-colors ${BANNER_CLASSES[diagnosis.status]}`}
    >
      {/* Cabecera siempre visible */}
      <div className="flex flex-col gap-3.5 px-4 py-4 sm:px-5 sm:py-4 md:flex-row md:items-center md:justify-between">
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="flex flex-1 flex-col gap-2 text-left min-w-0 sm:flex-row sm:items-start sm:gap-3"
        >
          <div className="shrink-0 sm:pt-0.5">
            <MatterHealthBadge status={diagnosis.status} />
          </div>
          <div className="min-w-0 space-y-1">
            <p
              className={`text-sm font-semibold leading-snug break-words ${TITLE_ACCENT[diagnosis.status]}`}
            >
              {diagnosis.summary}
            </p>
            <p className="text-xs leading-relaxed text-[var(--dd-text-secondary)] tabular-nums break-words">
              Última actividad:{" "}
              {formatShortDate(diagnosis.lastActivity.dateIso)}
              {diagnosis.lastActivity.daysAgo > 0
                ? ` (hace ${diagnosis.lastActivity.daysAgo} ${
                    diagnosis.lastActivity.daysAgo === 1 ? "día" : "días"
                  })`
                : " (hoy)"}
              {diagnosis.nextDueDate
                ? ` · Próximo vencimiento: ${formatShortDate(diagnosis.nextDueDate)}`
                : ""}
              {diagnosis.issues.length > 0
                ? ` · ${diagnosis.issues.length} ${
                    diagnosis.issues.length === 1
                      ? "incidencia detectada"
                      : "incidencias detectadas"
                  }`
                : ""}
            </p>
          </div>
        </button>

        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center shrink-0">
          {diagnosis.isActive && (
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => {
                if (!expanded) onToggleExpanded();
                void handleAnalyzeWithLexor();
              }}
              aria-busy={aiLoading}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] transition-colors hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[40px] sm:min-h-[36px]"
            >
              {aiLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {aiAnalysis
                  ? "Actualizar análisis IA"
                  : "Analizar con Lexor IA"}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpanded}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px] sm:min-h-[36px]"
          >
            <span>{expanded ? "Ocultar diagnóstico" : "Ver diagnóstico"}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Cuerpo desplegable detallado */}
      {expanded && (
        <div className="border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-5">
          {/* Bloque Lexor IA (si está cargando, error o disponible) */}
          {aiError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{aiError}</span>
            </div>
          )}

          {aiLoading && (
            <div className="flex items-center gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/40 px-4 py-3.5 text-xs text-[var(--dd-text-secondary)]">
              <LexorAvatar size="sm" />
              <Loader2 className="h-4 w-4 animate-spin text-[var(--dd-primary)] shrink-0" />
              <span>
                Lexor IA está revisando los datos reales del expediente para
                explicar el diagnóstico y priorizar actuaciones...
              </span>
            </div>
          )}

          {aiAnalysis && !aiLoading && (
            <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-4 space-y-4">
              <div className="flex items-start gap-3">
                <LexorAvatar size="sm" className="mt-0.5 shrink-0" />
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                      Explicación de Lexor IA
                    </h3>
                    <Badge tone="neutral">Solo lectura · Sin cambios automáticos</Badge>
                  </div>
                  <p className="text-sm leading-relaxed text-[var(--dd-text-primary)]">
                    {aiAnalysis.naturalExplanation}
                  </p>
                </div>
              </div>

              {aiAnalysis.prioritizedActions.length > 0 && (
                <div className="space-y-2 border-t border-[var(--dd-border-subtle)] pt-3">
                  <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                    Orden de actuación recomendado
                  </p>
                  <ol className="space-y-1.5">
                    {aiAnalysis.prioritizedActions.map((act) => (
                      <li
                        key={`${act.step}-${act.title}`}
                        className="flex items-start gap-2.5 text-xs text-[var(--dd-text-secondary)]"
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] font-mono text-[11px] font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
                          {act.step}
                        </span>
                        <div className="min-w-0">
                          <span className="font-semibold text-[var(--dd-text-primary)]">
                            {act.title}
                          </span>
                          {act.reason && <span> — {act.reason}</span>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {aiAnalysis.proposedTasks.length > 0 && (
                <div className="space-y-2 border-t border-[var(--dd-border-subtle)] pt-3">
                  <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                    Tareas propuestas (requieren tu confirmación)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {aiAnalysis.proposedTasks.map((task, idx) => (
                      <div
                        key={`${task.title}-${idx}`}
                        className="flex flex-col justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                              {task.title}
                            </p>
                            <Badge
                              tone={
                                task.priority === "urgente"
                                  ? "danger"
                                  : task.priority === "alta"
                                  ? "warning"
                                  : "neutral"
                              }
                            >
                              {task.priority}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                            Fecha sugerida: {formatShortDate(task.dueDate)}
                          </p>
                          {task.reason && (
                            <p className="text-[11px] text-[var(--dd-text-secondary)]">
                              {task.reason}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onCreateTask({
                              title: task.title,
                              priority: task.priority,
                              dueDate: task.dueDate,
                              notes: task.reason,
                            })
                          }
                          className="inline-flex w-fit items-center gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Crear tarea</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {aiAnalysis.clientMessageDraft?.recommended && hasClient && (
                <div className="space-y-2 border-t border-[var(--dd-border-subtle)] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                      Borrador sugerido para el cliente
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        onContactClient(aiAnalysis.clientMessageDraft?.body)
                      }
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] bg-[var(--dd-primary)] px-3 py-1.5 text-[11px] font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                    >
                      <Send className="h-3 w-3" />
                      <span>Revisar y enviar al cliente</span>
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-3 text-xs leading-relaxed text-[var(--dd-text-secondary)]">
                    {aiAnalysis.clientMessageDraft.body}
                  </p>
                </div>
              )}

              <p className="text-[11px] text-[var(--dd-text-muted)]">
                {aiAnalysis.disclaimer}
              </p>
            </div>
          )}

          {/* Grid principal: Motivos + Próximas actuaciones / Última actividad */}
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Motivos del estado */}
            <div className="min-w-0 space-y-2.5 lg:col-span-6">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 text-[var(--dd-primary)]"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Motivos del estado
                </h3>
              </div>

              {diagnosis.issues.length === 0 ? (
                <div className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 text-xs text-[var(--dd-text-secondary)]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-success)]" />
                  <div className="space-y-1">
                    <p className="font-medium text-[var(--dd-text-primary)]">
                      {diagnosis.isActive
                        ? "Sin incidencias detectadas"
                        : "Expediente fuera de evaluación activa"}
                    </p>
                    <p>{diagnosis.summary}</p>
                    {diagnosis.inactivityExceptionReason && (
                      <p className="text-[11px] text-[var(--dd-text-muted)]">
                        {diagnosis.inactivityExceptionReason}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {diagnosis.issues.map((issue) => (
                    <li
                      key={issue.id}
                      className="flex flex-col gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${issueDot(
                            issue
                          )}`}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-semibold text-[var(--dd-text-primary)] break-words">
                            {issue.title}
                          </p>
                          <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed break-words">
                            {issue.detail}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          executeQuickAction(
                            issue.actionType,
                            issue.targetTab,
                            issue.recordId
                          )
                        }
                        className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 sm:py-1.5 text-xs sm:text-[11px] font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[38px] sm:min-h-0"
                      >
                        <span>{issue.actionLabel}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Próximas actuaciones + Última actividad */}
            <div className="min-w-0 space-y-4 lg:col-span-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarClock
                      className="h-4 w-4 text-[var(--dd-primary)]"
                      aria-hidden="true"
                    />
                    <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                      Próximas actuaciones
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onGoToTab("plazos")}
                    className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                  >
                    Ver agenda
                  </button>
                </div>

                {diagnosis.upcomingActions.length === 0 ? (
                  <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-3 text-xs text-[var(--dd-text-muted)]">
                    No hay plazos, tareas ni solicitudes documentales pendientes.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]">
                    {diagnosis.upcomingActions.slice(0, 5).map((item) => {
                      const canMarkDone =
                        Boolean(onCompleteDeadline) &&
                        (item.category === "plazo" ||
                          item.category === "tarea" ||
                          item.id.startsWith("ua-doc-"));
                      return (
                        <li
                          key={item.id}
                          className="flex flex-col gap-2.5 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge
                                tone={
                                  item.severity === "red"
                                    ? "danger"
                                    : item.severity === "yellow"
                                    ? "warning"
                                    : "neutral"
                                }
                              >
                                {item.category === "plazo"
                                  ? "Plazo"
                                  : item.category === "documento"
                                  ? "Documento"
                                  : "Tarea"}
                              </Badge>
                              <button
                                type="button"
                                onClick={() =>
                                  item.category === "documento" &&
                                  !item.id.startsWith("ua-doc-")
                                    ? onGoToTab("documentos")
                                    : onConsultDeadline(item.recordId)
                                }
                                className="font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] text-left break-words"
                              >
                                {item.title}
                              </button>
                            </div>
                            {item.dueDate && (
                              <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                                Vence {formatShortDate(item.dueDate)}
                                {item.graceDate
                                  ? ` · Gracia ${formatShortDate(item.graceDate)}`
                                  : ""}
                                {typeof item.workingDaysRemaining === "number"
                                  ? item.workingDaysRemaining < 0
                                    ? " · Vencido"
                                    : item.workingDaysRemaining === 0
                                    ? " · Hoy"
                                    : ` · ${item.workingDaysRemaining} ${
                                        item.workingDaysRemaining === 1
                                          ? "día hábil"
                                          : "días hábiles"
                                      }`
                                  : ""}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canMarkDone && (
                              <button
                                type="button"
                                disabled={completingId === item.recordId}
                                onClick={() =>
                                  void handleMarkDone(item.recordId)
                                }
                                title="Marcar como cumplido"
                                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--dd-success)] hover:opacity-90"
                              >
                                {completingId === item.recordId ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Check className="h-3 w-3" />
                                )}
                                <span>Cumplido</span>
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Última actividad */}
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-text-muted)] uppercase tracking-[0.04em]">
                    <History className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>Última actividad</span>
                  </span>
                  <span className="text-xs font-medium text-[var(--dd-text-primary)] tabular-nums">
                    {formatShortDate(diagnosis.lastActivity.dateIso)}
                    {diagnosis.lastActivity.daysAgo > 0
                      ? ` · hace ${diagnosis.lastActivity.daysAgo} ${
                          diagnosis.lastActivity.daysAgo === 1 ? "día" : "días"
                        }`
                      : " · hoy"}
                  </span>
                </div>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  {diagnosis.lastActivity.description}
                </p>
                {diagnosis.inactivityExceptionReason && (
                  <p className="text-[11px] text-[var(--dd-text-muted)]">
                    {diagnosis.inactivityExceptionReason}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Recomendaciones + barra de acciones rápidas */}
          {diagnosis.isActive && (
            <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3">
              <div className="flex items-center gap-2">
                <ListChecks
                  className="h-4 w-4 text-[var(--dd-primary)]"
                  aria-hidden="true"
                />
                <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Acciones recomendadas y accesos rápidos
                </h3>
              </div>

              {diagnosis.recommendations.length > 0 && (
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {diagnosis.recommendations.map((rec) => (
                    <li
                      key={rec.id}
                      className="flex flex-col justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3"
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                          {rec.label}
                        </p>
                        <p className="text-[11px] text-[var(--dd-text-secondary)]">
                          {rec.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          executeQuickAction(
                            rec.actionType,
                            rec.targetTab,
                            rec.recordId
                          )
                        }
                        className="inline-flex w-fit items-center gap-1 text-[11px] font-semibold text-[var(--dd-primary)] hover:underline"
                      >
                        <span>{rec.label}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {/* Barra compacta de acciones rápidas reutilizando herramientas de Lexora */}
              <div className="grid grid-cols-1 gap-2 pt-1 sm:flex sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={() => onCreateTask()}
                  className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Crear tarea</span>
                </button>

                <button
                  type="button"
                  onClick={onRequestDocument}
                  className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                >
                  <FilePlus2 className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Solicitar documentación</span>
                </button>

                {hasClient && (
                  <button
                    type="button"
                    onClick={() => onContactClient()}
                    className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>Contactar con el cliente</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onLogActivity}
                  className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                >
                  <History className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Registrar actuación</span>
                </button>

                <button
                  type="button"
                  onClick={() => onConsultDeadline()}
                  className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                >
                  <CalendarClock className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Consultar plazo</span>
                </button>

                {hasDocuments && (
                  <button
                    type="button"
                    onClick={onViewDocuments}
                    className="inline-flex w-full sm:w-auto items-center justify-center sm:justify-start gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>Ver documento</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
