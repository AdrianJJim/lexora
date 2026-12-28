"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarArrowDown,
  CalendarClock,
  CalendarCog,
  Check,
  CheckCircle2,
  Clock,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  User,
} from "lucide-react";
import type {
  Deadline,
  DeadlineReminderConfig,
  DeadlineType,
  FirmHoliday,
  Jurisdiction,
  Priority,
} from "@/types/database";
import { daysUntilDate } from "@/lib/legal/deadlines";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";
import { formatShortDate } from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { LecCalculatorCard } from "@/components/deadlines/LecCalculatorCard";
import { DeadlineFormDrawer } from "@/components/deadlines/DeadlineFormDrawer";
import { DeadlinesCalendarView } from "@/components/deadlines/DeadlinesCalendarView";
import {
  deleteDeadlineAction,
  emptyDeadlinesTrashAction,
  permanentlyDeleteDeadlineAction,
  restoreDeadlineAction,
  toggleDeadlineStatusAction,
} from "@/app/actions/deadlines";
import type {
  SimpleClientOption,
  SimpleMatterOption,
} from "@/components/documents/DocumentUploadModal";

export interface DeadlineListItem extends Deadline {
  matter_ref?: string;
  matter_title?: string;
  matter_jurisdiction?: Jurisdiction;
  client_id?: string;
  client_name?: string;
  responsible_name?: string;
}

interface DeadlinesManagerProps {
  deadlines: DeadlineListItem[];
  matters: SimpleMatterOption[];
  activeMatters?: SimpleMatterOption[];
  clients?: SimpleClientOption[];
  autonomousCommunity?: string;
  firmHolidays?: FirmHoliday[];
  reminderConfig?: DeadlineReminderConfig;
  initialTab?: string;
  todayIso: string;
}

type ViewTab = "upcoming" | "week" | "overdue" | "completed" | "trash";

const PRIORITY_LABELS: Record<Priority, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
  urgente: "Urgente",
};

function daysLeftInTrash(deletedAt: string, todayIso: string): number {
  const deletedIso = deletedAt.slice(0, 10);
  const elapsed = Math.max(0, -daysUntilDate(deletedIso, todayIso));
  return Math.max(0, 30 - elapsed);
}

export function DeadlinesManager({
  deadlines,
  matters,
  activeMatters,
  clients = [],
  autonomousCommunity = "",
  firmHolidays = [],
  reminderConfig,
  initialTab,
  todayIso,
}: DeadlinesManagerProps) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<"all" | DeadlineType>("all");
  const [matterFilter, setMatterFilter] = useState<string>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Deadline | null>(null);
  const [deleting, setDeleting] = useState<DeadlineListItem | null>(null);
  const [permanentDeleting, setPermanentDeleting] =
    useState<DeadlineListItem | null>(null);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const activeDeadlines = useMemo(
    () => deadlines.filter((d) => !d.deleted_at),
    [deadlines]
  );

  const trashedDeadlines = useMemo(
    () =>
      deadlines.filter(
        (d) => d.deleted_at && daysLeftInTrash(d.deleted_at, todayIso) > 0
      ),
    [deadlines, todayIso]
  );

  const overdueCount = useMemo(
    () =>
      activeDeadlines.filter(
        (d) => d.status === "pendiente" && daysUntilDate(d.due_date, todayIso) < 0
      ).length,
    [activeDeadlines, todayIso]
  );

  const upcomingCount = useMemo(
    () =>
      activeDeadlines.filter(
        (d) =>
          d.status === "pendiente" && daysUntilDate(d.due_date, todayIso) >= 0
      ).length,
    [activeDeadlines, todayIso]
  );

  const weekCount = useMemo(
    () =>
      activeDeadlines.filter((d) => {
        if (d.status !== "pendiente") return false;
        const delta = daysUntilDate(d.due_date, todayIso);
        return delta >= 0 && delta <= 7;
      }).length,
    [activeDeadlines, todayIso]
  );

  const todayOrTomorrowItems = useMemo(
    () =>
      activeDeadlines.filter((d) => {
        if (d.status !== "pendiente") return false;
        const delta = daysUntilDate(d.due_date, todayIso);
        return delta === 0 || delta === 1;
      }),
    [activeDeadlines, todayIso]
  );

  const pendingCount = overdueCount + upcomingCount;

  const completedCount = useMemo(
    () => activeDeadlines.filter((d) => d.status === "completado").length,
    [activeDeadlines]
  );

  const validInitialTab = ((): ViewTab => {
    if (
      initialTab === "overdue" ||
      initialTab === "upcoming" ||
      initialTab === "week" ||
      initialTab === "completed" ||
      initialTab === "trash"
    ) {
      return initialTab;
    }
    return overdueCount > 0 ? "overdue" : "upcoming";
  })();

  const [tab, setTab] = useState<ViewTab>(validInitialTab);
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [defaultNewDate, setDefaultNewDate] = useState<string | undefined>(
    undefined
  );

  const filtered = useMemo(() => {
    if (tab === "trash") {
      return trashedDeadlines.filter((item) => {
        if (typeFilter !== "all" && item.item_type !== typeFilter) return false;
        if (matterFilter !== "all" && (item.matter_id ?? "") !== matterFilter) {
          return false;
        }
        return true;
      });
    }

    return activeDeadlines.filter((item) => {
      if (typeFilter !== "all" && item.item_type !== typeFilter) return false;
      if (matterFilter !== "all" && (item.matter_id ?? "") !== matterFilter) {
        return false;
      }

      const delta = daysUntilDate(item.due_date, todayIso);
      if (tab === "overdue") {
        return item.status === "pendiente" && delta < 0;
      }
      if (tab === "week") {
        return item.status === "pendiente" && delta >= 0 && delta <= 7;
      }
      if (tab === "upcoming") {
        return item.status === "pendiente" && delta >= 0;
      }
      return item.status === "completado";
    });
  }, [activeDeadlines, trashedDeadlines, typeFilter, matterFilter, tab, todayIso]);

  async function handleToggle(item: DeadlineListItem) {
    setTogglingId(item.id);
    try {
      const nextStatus =
        item.status === "completado" ? "pendiente" : "completado";
      await toggleDeadlineStatusAction(item.id, nextStatus, item.matter_id);
      router.refresh();
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const res = await deleteDeadlineAction(deleting.id, deleting.matter_id);
      if (res.ok) {
        setDeleting(null);
        router.refresh();
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleRestore(item: DeadlineListItem) {
    setRestoringId(item.id);
    try {
      const res = await restoreDeadlineAction(item.id, item.matter_id);
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setRestoringId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!permanentDeleting) return;
    setDeleteBusy(true);
    try {
      const res = await permanentlyDeleteDeadlineAction(
        permanentDeleting.id,
        permanentDeleting.matter_id
      );
      if (res.ok) {
        setPermanentDeleting(null);
        router.refresh();
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  async function handleEmptyTrash() {
    setDeleteBusy(true);
    try {
      const res = await emptyDeadlinesTrashAction();
      if (res.ok) {
        setEmptyTrashOpen(false);
        router.refresh();
      }
    } finally {
      setDeleteBusy(false);
    }
  }

  function renderDueBadge(item: DeadlineListItem) {
    if (item.deleted_at) {
      const remaining = daysLeftInTrash(item.deleted_at, todayIso);
      return (
        <Badge tone="neutral">
          En papelera ({remaining} {remaining === 1 ? "día" : "días"})
        </Badge>
      );
    }
    if (item.status === "completado") {
      return <Badge tone="success">Cumplido</Badge>;
    }
    const delta = daysUntilDate(item.due_date, todayIso);
    if (delta < 0) {
      const abs = Math.abs(delta);
      return (
        <Badge tone="danger">
          Vencido hace {abs} {abs === 1 ? "día" : "días"}
        </Badge>
      );
    }
    if (delta === 0) {
      return <Badge tone="danger">Vence hoy</Badge>;
    }
    if (delta === 1) {
      return <Badge tone="warning">Vence mañana</Badge>;
    }
    if (delta <= 7) {
      return <Badge tone="warning">En {delta} días</Badge>;
    }
    return <Badge tone="neutral">En {delta} días</Badge>;
  }

  const tabs: Array<{
    id: ViewTab;
    label: string;
    count: number;
    alert?: boolean;
  }> = [
    { id: "upcoming", label: "Próximos", count: upcomingCount },
    {
      id: "overdue",
      label: "Vencidos sin cumplir",
      count: overdueCount,
      alert: overdueCount > 0,
    },
    { id: "week", label: "Esta semana", count: weekCount },
    { id: "completed", label: "Cumplidos", count: completedCount },
    ...(trashedDeadlines.length > 0
      ? [{ id: "trash" as ViewTab, label: "Papelera", count: trashedDeadlines.length }]
      : []),
  ];

  const calculatorMatters = activeMatters ?? matters;

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 max-w-2xl space-y-1">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Plazos y tareas
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Calcula vencimientos procesales con el calendario oficial, controla los próximos y gestiona los festivos del despacho.
            </p>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setDefaultNewDate(undefined);
                setDrawerOpen(true);
              }}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nueva tarea / plazo</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Modo de vista"
            className="grid grid-cols-2 sm:inline-flex rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors min-h-[36px] ${
                viewMode === "list"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Lista y Calculadora</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
              className={`inline-flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors min-h-[36px] ${
                viewMode === "calendar"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Calendario</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/app/perfil?tab=festivos"
              className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              <CalendarCog className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
              <span>Festivos</span>
            </Link>

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const pendingItems = activeDeadlines.filter(
                    (d) => d.status === "pendiente"
                  );
                  downloadIcsContent(
                    `lexora-plazos-pendientes-${todayIso}`,
                    buildDeadlinesCalendarIcs(pendingItems)
                  );
                }}
                title="Descarga un archivo de calendario (.ics) con todos los plazos pendientes y avisos 3 días y 1 día antes para Google Calendar, Apple Calendar u Outlook"
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
              >
                <CalendarArrowDown className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                <span>Descargar calendario (.ics)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Aviso rojo si hay vencidos */}
      {overdueCount > 0 && (reminderConfig?.overdue_alert_enabled ?? true) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-danger)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              Tienes {overdueCount}{" "}
              {overdueCount === 1
                ? "vencimiento sin marcar como cumplido"
                : "vencimientos sin marcar como cumplidos"}
              .
            </span>
          </div>
          {tab !== "overdue" && (
            <button
              type="button"
              onClick={() => setTab("overdue")}
              className="text-xs font-semibold text-[var(--dd-danger)] underline"
            >
              Ver vencidos sin cumplir
            </button>
          )}
        </div>
      )}

      {/* Aviso diario de plazos que vencen hoy o mañana */}
      {(reminderConfig?.morning_digest_enabled ?? true) &&
        todayOrTomorrowItems.length > 0 && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-2.5 text-xs"
          >
            <div className="flex items-center gap-2 text-[var(--dd-warning)]">
              <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="font-medium">
                <strong>Aviso diario:</strong>{" "}
                {todayOrTomorrowItems.length === 1
                  ? `«${todayOrTomorrowItems[0].title}» vence ${
                      daysUntilDate(todayOrTomorrowItems[0].due_date, todayIso) === 0
                        ? "hoy"
                        : "mañana"
                    }.`
                  : `${todayOrTomorrowItems.length} plazos vencen entre hoy y mañana.`}
              </span>
            </div>
            <Link
              href="/app/perfil?tab=festivos#recordatorios"
              className="font-semibold text-[var(--dd-warning)] underline"
            >
              Ajustar recordatorios
            </Link>
          </div>
        )}

      {/* Vista Calendario visual o Vista Lista + Calculadora */}
      {viewMode === "calendar" ? (
        <DeadlinesCalendarView
          deadlines={activeDeadlines}
          clients={clients}
          matters={matters}
          todayIso={todayIso}
          togglingId={togglingId}
          onToggleStatus={handleToggle}
          onNewForDate={(isoDate) => {
            setEditing(null);
            setDefaultNewDate(isoDate);
            setDrawerOpen(true);
          }}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-5">
            <LecCalculatorCard
              matters={calculatorMatters}
              autonomousCommunity={autonomousCommunity}
              firmHolidays={firmHolidays}
              onSaved={() => router.refresh()}
            />
          </div>

          <div className="min-w-0 lg:col-span-7 space-y-4">
            {/* Pestañas */}
            <div className="flex flex-col gap-2 border-b border-[var(--dd-border)] pb-2 sm:flex-row sm:items-center sm:justify-between">
              <HorizontalTabStrip
                ariaLabel="Filtros de plazos y tareas"
                className="flex-1"
                listClassName="gap-1.5"
              >
                {tabs.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(item.id)}
                      className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3 py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
                        active
                          ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                          : "border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                      }`}
                    >
                      <span>{item.label}</span>
                      <span
                        className={`rounded-[var(--dd-radius-full)] px-1.5 py-0.5 text-[11px] tabular-nums ${
                          item.alert
                            ? "bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
                            : "bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]"
                        }`}
                      >
                        {item.count}
                      </span>
                    </button>
                  );
                })}
              </HorizontalTabStrip>

              {tab === "trash" && trashedDeadlines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEmptyTrashOpen(true)}
                  className="shrink-0 self-start sm:self-auto text-xs font-semibold text-[var(--dd-danger)] hover:underline"
                >
                  Vaciar papelera
                </button>
              )}
            </div>

            {tab === "trash" && (
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Los plazos eliminados se conservan en la papelera durante 30 días por si necesitas recuperarlos. Si ya presentaste el escrito, márcalo como «Cumplido» en lugar de eliminarlo.
              </p>
            )}

            {/* Filtros secundarios */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
              <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 lg:inline-flex lg:w-auto min-h-[42px]">
                <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
                  Tipo:
                </span>
                <select
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as "all" | DeadlineType)
                  }
                  aria-label="Filtrar por tipo"
                  className="w-full min-w-0 flex-1 bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
                >
                  <option value="all">Todos</option>
                  <option value="plazo">Solo plazos</option>
                  <option value="tarea">Solo tareas</option>
                </select>
              </label>

              <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 lg:inline-flex lg:w-auto min-h-[42px]">
                <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
                  Exp.:
                </span>
                <select
                  value={matterFilter}
                  onChange={(e) => setMatterFilter(e.target.value)}
                  aria-label="Filtrar por expediente"
                  className="w-full min-w-0 flex-1 lg:max-w-[220px] bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
                >
                  <option value="all">Todos</option>
                  {matters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.reference_number} · {m.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Lista */}
            {filtered.length === 0 ? (
              <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-2">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
                  <CalendarClock className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  No hay elementos en esta vista
                </p>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Calcula un plazo con la calculadora de la izquierda o crea una nueva tarea.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] divide-y divide-[var(--dd-border-subtle)]">
                {filtered.map((item) => {
                  const isDone = item.status === "completado";
                  const isTrashed = Boolean(item.deleted_at);
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3.5 p-4 sm:px-5 sm:py-4 transition-colors hover:bg-[var(--dd-surface-hover)]/40 xl:flex-row xl:items-start xl:justify-between"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                      {!isTrashed && (
                        <button
                          type="button"
                          disabled={togglingId === item.id}
                          onClick={() => handleToggle(item)}
                          aria-label={
                            isDone
                              ? `Reabrir ${item.title}`
                              : `Marcar como cumplido ${item.title}`
                          }
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] border transition-colors ${
                            isDone
                              ? "border-[var(--dd-success)] bg-[var(--dd-success)] text-white"
                              : "border-[var(--dd-border-strong)] bg-[var(--dd-surface-raised)] hover:border-[var(--dd-primary)]"
                          }`}
                        >
                          {isDone && <Check className="h-3.5 w-3.5" />}
                        </button>
                      )}

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className={`text-sm font-semibold leading-snug break-words ${
                              isDone || isTrashed
                                ? "line-through text-[var(--dd-text-muted)]"
                                : "text-[var(--dd-text-primary)]"
                            }`}
                          >
                            {item.title}
                          </p>
                          <Badge
                            tone={item.item_type === "plazo" ? "info" : "neutral"}
                          >
                            {item.item_type === "plazo" ? "Plazo" : "Tarea"}
                          </Badge>
                          {renderDueBadge(item)}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--dd-text-muted)]">
                          <span className="inline-flex items-center gap-1 tabular-nums text-[var(--dd-text-secondary)]">
                            <Clock className="h-3 w-3 shrink-0" />
                            Vence: {formatShortDate(item.due_date)}
                          </span>
                          {item.grace_date && (
                            <span className="tabular-nums">
                              Gracia 15:00: {formatShortDate(item.grace_date)}
                            </span>
                          )}
                          {item.responsible_name && (
                            <span className="inline-flex items-center gap-1">
                              <User className="h-3 w-3 shrink-0" />
                              {item.responsible_name}
                            </span>
                          )}
                          <span>Prioridad: {PRIORITY_LABELS[item.priority]}</span>
                          {item.matter_id && item.matter_ref && (
                            <Link
                              href={`/app/expedientes/${item.matter_id}?tab=plazos`}
                              className="font-medium text-[var(--dd-primary)] hover:underline break-words"
                            >
                              Exp. {item.matter_ref}
                              {item.matter_title ? ` · ${item.matter_title}` : ""}
                            </Link>
                          )}
                        </div>

                        {item.calculation_basis && (
                          <p className="text-[11px] text-[var(--dd-text-muted)] leading-relaxed break-words">
                            {item.calculation_basis}
                          </p>
                        )}
                      </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dd-border-subtle)] pt-3 xl:border-t-0 xl:pt-0 xl:justify-end shrink-0">
                        {isTrashed ? (
                          <>
                            <button
                              type="button"
                              disabled={restoringId === item.id}
                              onClick={() => handleRestore(item)}
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors min-h-[36px]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restaurar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPermanentDeleting(item)}
                              aria-label={`Eliminar definitivamente ${item.title}`}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            {!isDone && (
                              <button
                                type="button"
                                disabled={togglingId === item.id}
                                onClick={() => handleToggle(item)}
                                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90 transition-opacity min-h-[36px]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Cumplido</span>
                              </button>
                            )}
                            <div className="flex items-center gap-1.5 ml-auto xl:ml-0">
                              <button
                                type="button"
                                onClick={() =>
                                  downloadIcsContent(
                                    `lexora-${
                                      item.matter_ref?.replace("/", "-") || "plazo"
                                    }-${item.due_date}`,
                                    buildDeadlinesCalendarIcs([item])
                                  )
                                }
                                title="Descargar archivo de calendario (.ics) para Google Calendar, Apple Calendar u Outlook"
                                aria-label={`Descargar calendario (.ics) de ${item.title}`}
                                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-secondary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[36px]"
                              >
                                <CalendarArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                                <span>.ics</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditing(item);
                                  setDrawerOpen(true);
                                }}
                                aria-label={`Editar ${item.title}`}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleting(item)}
                                aria-label={`Enviar a papelera ${item.title}`}
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <DeadlineFormDrawer
        open={drawerOpen}
        deadline={editing}
        matters={matters}
        defaultDueDate={defaultNewDate}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => router.refresh()}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`¿Enviar "${deleting?.title ?? "este plazo"}" a la papelera?`}
        description="Si ya presentaste el escrito, no lo elimines: márcalo como «Cumplido». Si lo envías a la papelera, podrás recuperarlo durante 30 días."
        confirmLabel="Enviar a la papelera"
        loading={deleteBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleting(null)}
      />

      <ConfirmDialog
        open={Boolean(permanentDeleting)}
        title={`¿Eliminar definitivamente "${permanentDeleting?.title ?? "este elemento"}"?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar definitivamente"
        loading={deleteBusy}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setPermanentDeleting(null)}
      />

      <ConfirmDialog
        open={emptyTrashOpen}
        title="¿Vaciar la papelera de plazos?"
        description="Se eliminarán definitivamente todos los plazos y tareas que están en la papelera."
        confirmLabel="Vaciar papelera"
        loading={deleteBusy}
        onConfirm={handleEmptyTrash}
        onCancel={() => setEmptyTrashOpen(false)}
      />
    </div>
  );
}
