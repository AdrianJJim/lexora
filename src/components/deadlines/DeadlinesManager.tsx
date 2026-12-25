"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CalendarPlus,
  Check,
  Clock,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  Deadline,
  DeadlineType,
  Jurisdiction,
  Priority,
} from "@/types/database";
import { daysUntilDate } from "@/lib/legal/deadlines";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";
import { formatShortDate } from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { LecCalculatorCard } from "@/components/deadlines/LecCalculatorCard";
import { DeadlineFormDrawer } from "@/components/deadlines/DeadlineFormDrawer";
import { DeadlinesCalendarView } from "@/components/deadlines/DeadlinesCalendarView";
import {
  deleteDeadlineAction,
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
}

interface DeadlinesManagerProps {
  deadlines: DeadlineListItem[];
  matters: SimpleMatterOption[];
  clients?: SimpleClientOption[];
  todayIso: string;
}

type ViewTab = "overdue" | "week" | "pending" | "completed";

const PRIORITY_LABELS: Record<Priority, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
  urgente: "Urgente",
};

export function DeadlinesManager({
  deadlines,
  matters,
  clients = [],
  todayIso,
}: DeadlinesManagerProps) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<"all" | DeadlineType>("all");
  const [matterFilter, setMatterFilter] = useState<string>("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Deadline | null>(null);
  const [deleting, setDeleting] = useState<DeadlineListItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const overdueCount = useMemo(
    () =>
      deadlines.filter(
        (d) => d.status === "pendiente" && daysUntilDate(d.due_date, todayIso) < 0
      ).length,
    [deadlines, todayIso]
  );

  const weekCount = useMemo(
    () =>
      deadlines.filter((d) => {
        if (d.status !== "pendiente") return false;
        const delta = daysUntilDate(d.due_date, todayIso);
        return delta >= 0 && delta <= 7;
      }).length,
    [deadlines, todayIso]
  );

  const pendingCount = useMemo(
    () => deadlines.filter((d) => d.status === "pendiente").length,
    [deadlines]
  );

  const completedCount = useMemo(
    () => deadlines.filter((d) => d.status === "completado").length,
    [deadlines]
  );

  const [tab, setTab] = useState<ViewTab>(
    overdueCount > 0 ? "overdue" : "pending"
  );
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [defaultNewDate, setDefaultNewDate] = useState<string | undefined>(
    undefined
  );

  const filtered = useMemo(() => {
    return deadlines.filter((item) => {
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
      if (tab === "pending") {
        return item.status === "pendiente";
      }
      return item.status === "completado";
    });
  }, [deadlines, typeFilter, matterFilter, tab, todayIso]);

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

  function renderDueBadge(item: DeadlineListItem) {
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
    if (delta <= 7) {
      return (
        <Badge tone="warning">
          En {delta} {delta === 1 ? "día" : "días"}
        </Badge>
      );
    }
    return <Badge tone="neutral">En {delta} días</Badge>;
  }

  const tabs: Array<{ id: ViewTab; label: string; count: number; alert?: boolean }> =
    [
      { id: "overdue", label: "Vencidos", count: overdueCount, alert: overdueCount > 0 },
      { id: "week", label: "Próximos 7 días", count: weekCount },
      { id: "pending", label: "Todos pendientes", count: pendingCount },
      { id: "completed", label: "Cumplidos", count: completedCount },
    ];

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Plazos y tareas
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Calcula vencimientos procesales según la LEC y controla los plazos y tareas del despacho.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Modo de vista"
            className="inline-flex rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "list"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Lista y Calculadora</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "calendar"}
              onClick={() => setViewMode("calendar")}
              className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "calendar"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Calendario</span>
            </button>
          </div>

          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const pendingItems = deadlines.filter(
                  (d) => d.status === "pendiente"
                );
                downloadIcsContent(
                  `lexora-plazos-pendientes-${todayIso}`,
                  buildDeadlinesCalendarIcs(pendingItems)
                );
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
            >
              <CalendarPlus className="h-4 w-4 text-[var(--dd-primary)]" />
              <span>Exportar pendientes (.ics)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setDefaultNewDate(undefined);
              setDrawerOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nueva tarea / plazo</span>
          </button>
        </div>
      </div>

      {/* Aviso si hay vencidos */}
      {overdueCount > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-danger)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              Tienes {overdueCount}{" "}
              {overdueCount === 1
                ? "vencimiento pendiente"
                : "vencimientos pendientes"}{" "}
              sin marcar como cumplido.
            </span>
          </div>
          {tab !== "overdue" && (
            <button
              type="button"
              onClick={() => setTab("overdue")}
              className="text-xs font-semibold text-[var(--dd-danger)] underline"
            >
              Ver vencidos
            </button>
          )}
        </div>
      )}

      {/* Vista Calendario visual o Vista Lista + Calculadora */}
      {viewMode === "calendar" ? (
        <DeadlinesCalendarView
          deadlines={deadlines}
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
        <div className="lg:col-span-5">
          <LecCalculatorCard
            matters={matters}
            onSaved={() => router.refresh()}
          />
        </div>

        <div className="lg:col-span-7 space-y-4">
          {/* Pestañas */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--dd-border)] pb-2">
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border px-3 py-1.5 text-xs font-semibold transition-colors min-h-[36px] ${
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
          </div>

          {/* Filtros secundarios */}
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 min-h-[38px]">
              <span className="text-xs font-medium text-[var(--dd-text-muted)]">
                Tipo:
              </span>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as "all" | DeadlineType)
                }
                aria-label="Filtrar por tipo"
                className="bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
              >
                <option value="all">Todos</option>
                <option value="plazo">Solo plazos</option>
                <option value="tarea">Solo tareas</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 min-h-[38px]">
              <span className="text-xs font-medium text-[var(--dd-text-muted)]">
                Expediente:
              </span>
              <select
                value={matterFilter}
                onChange={(e) => setMatterFilter(e.target.value)}
                aria-label="Filtrar por expediente"
                className="max-w-[220px] bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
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
                return (
                  <div
                    key={item.id}
                    className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/40"
                  >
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

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p
                          className={`text-sm font-semibold ${
                            isDone
                              ? "line-through text-[var(--dd-text-muted)]"
                              : "text-[var(--dd-text-primary)]"
                          }`}
                        >
                          {item.title}
                        </p>
                        <Badge tone={item.item_type === "plazo" ? "info" : "neutral"}>
                          {item.item_type === "plazo" ? "Plazo" : "Tarea"}
                        </Badge>
                        {renderDueBadge(item)}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)]">
                        <span className="inline-flex items-center gap-1 tabular-nums text-[var(--dd-text-secondary)]">
                          <Clock className="h-3 w-3" />
                          Vence: {formatShortDate(item.due_date)}
                        </span>
                        {item.grace_date && (
                          <span className="tabular-nums">
                            · Gracia 15:00: {formatShortDate(item.grace_date)}
                          </span>
                        )}
                        <span>· Prioridad: {PRIORITY_LABELS[item.priority]}</span>
                        {item.matter_id && item.matter_ref && (
                          <Link
                            href={`/app/expedientes/${item.matter_id}`}
                            className="font-medium text-[var(--dd-primary)] hover:underline"
                          >
                            Exp. {item.matter_ref}
                            {item.matter_title ? ` · ${item.matter_title}` : ""}
                          </Link>
                        )}
                      </div>

                      {item.calculation_basis && (
                        <p className="text-[11px] text-[var(--dd-text-muted)] leading-relaxed">
                          {item.calculation_basis}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          downloadIcsContent(
                            `lexora-${item.matter_ref?.replace("/", "-") || "plazo"}-${item.due_date}`,
                            buildDeadlinesCalendarIcs([item])
                          )
                        }
                        title="Descargar evento para Google Calendar / Outlook (.ics)"
                        aria-label={`Exportar ${item.title} a calendario (.ics)`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-primary)]"
                      >
                        <CalendarPlus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(item);
                          setDrawerOpen(true);
                        }}
                        aria-label={`Editar ${item.title}`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(item)}
                        aria-label={`Eliminar ${item.title}`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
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
        title={`¿Eliminar "${deleting?.title ?? "este elemento"}"?`}
        description="El plazo o tarea se eliminará definitivamente de tu lista."
        confirmLabel="Sí, eliminar"
        loading={deleteBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
