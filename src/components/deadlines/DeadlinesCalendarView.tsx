"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
} from "lucide-react";
import type { DeadlineListItem } from "@/components/deadlines/DeadlinesManager";
import { daysUntilDate, formatSpanishLongDate } from "@/lib/legal/deadlines";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";
import { Badge } from "@/components/ui/StatusBadge";

interface CalendarEventPill {
  id: string;
  date: string;
  kind: "due" | "grace";
  item: DeadlineListItem;
}

interface DeadlinesCalendarViewProps {
  deadlines: DeadlineListItem[];
  todayIso: string;
  togglingId: string | null;
  onToggleStatus: (item: DeadlineListItem) => void;
  onNewForDate: (isoDate: string) => void;
}

const WEEKDAYS_ES = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

function buildMonthGrid(year: number, monthIndex: number): string[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const dow = (firstDay.getUTCDay() + 6) % 7; // 0 = Lunes .. 6 = Domingo
  const start = new Date(Date.UTC(year, monthIndex, 1 - dow));

  const cells: string[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    cells.push(d.toISOString().slice(0, 10));
  }
  return cells;
}

export function DeadlinesCalendarView({
  deadlines,
  todayIso,
  togglingId,
  onToggleStatus,
  onNewForDate,
}: DeadlinesCalendarViewProps) {
  const [todayY, todayM] = todayIso.split("-").map(Number);
  const [viewYear, setViewYear] = useState(todayY);
  const [viewMonth, setViewMonth] = useState((todayM ?? 1) - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const monthTitle = useMemo(() => {
    return new Intl.DateTimeFormat("es-ES", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(viewYear, viewMonth, 1)));
  }, [viewYear, viewMonth]);

  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventPill[]>();
    const add = (date: string, pill: CalendarEventPill) => {
      const list = map.get(date) ?? [];
      list.push(pill);
      map.set(date, list);
    };

    for (const item of deadlines) {
      add(item.due_date, {
        id: `due-${item.id}`,
        date: item.due_date,
        kind: "due",
        item,
      });
      if (item.grace_date && item.status === "pendiente") {
        add(item.grace_date, {
          id: `grace-${item.id}`,
          date: item.grace_date,
          kind: "grace",
          item,
        });
      }
    }
    return map;
  }, [deadlines]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToday() {
    const [y, m] = todayIso.split("-").map(Number);
    setViewYear(y);
    setViewMonth((m ?? 1) - 1);
    setSelectedDate(todayIso);
  }

  const currentMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(
    2,
    "0"
  )}-`;
  const selectedEvents = eventsByDate.get(selectedDate) ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Rejilla mensual */}
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dd-border)] px-5 py-3.5">
          <h2 className="text-base font-semibold capitalize text-[var(--dd-text-primary)]">
            {monthTitle}
          </h2>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Mes anterior"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[32px]"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Mes siguiente"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Cabecera días */}
        <div className="grid grid-cols-7 border-b border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] text-center text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
          {WEEKDAYS_ES.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>

        {/* Celdas */}
        <div className="grid grid-cols-7 divide-x divide-y divide-[var(--dd-border-subtle)]">
          {cells.map((iso) => {
            const inCurrentMonth = iso.startsWith(currentMonthPrefix);
            const isToday = iso === todayIso;
            const isSelected = iso === selectedDate;
            const dayNum = Number(iso.slice(8, 10));
            const dayEvents = eventsByDate.get(iso) ?? [];

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                className={`min-h-[84px] sm:min-h-[96px] p-1.5 text-left align-top transition-colors flex flex-col gap-1 ${
                  isSelected
                    ? "bg-[var(--dd-primary-soft)]/50 ring-1 ring-inset ring-[var(--dd-primary)]"
                    : inCurrentMonth
                    ? "bg-[var(--dd-surface)] hover:bg-[var(--dd-surface-hover)]/40"
                    : "bg-[var(--dd-bg)]/60 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]/30"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${
                      isToday
                        ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)]"
                        : inCurrentMonth
                        ? "text-[var(--dd-text-primary)]"
                        : "text-[var(--dd-text-muted)]"
                    }`}
                  >
                    {dayNum}
                  </span>
                </div>

                <div className="space-y-1 w-full overflow-hidden">
                  {dayEvents.slice(0, 2).map((ev) => {
                    const isDone = ev.item.status === "completado";
                    const delta = daysUntilDate(ev.item.due_date, todayIso);
                    let cls =
                      "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]";

                    if (isDone) {
                      cls =
                        "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)] opacity-75 line-through";
                    } else if (ev.kind === "grace") {
                      cls =
                        "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] text-[var(--dd-warning)]";
                    } else if (delta < 0) {
                      cls =
                        "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]";
                    } else if (ev.item.item_type === "tarea") {
                      cls =
                        "border-[var(--dd-info-border)] bg-[var(--dd-info-soft)] text-[var(--dd-info)]";
                    }

                    return (
                      <div
                        key={ev.id}
                        className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium border ${cls}`}
                      >
                        {ev.kind === "grace" ? "15h Gracia · " : ""}
                        {ev.item.title}
                      </div>
                    );
                  })}
                  {dayEvents.length > 2 && (
                    <p className="px-1 text-[10px] font-semibold text-[var(--dd-text-muted)]">
                      +{dayEvents.length - 2} más
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Leyenda */}
        <div className="flex flex-wrap items-center gap-4 border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-5 py-2.5 text-[11px] text-[var(--dd-text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dd-danger)]" />
            Vencido
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dd-primary)]" />
            Plazo procesal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dd-warning)]" />
            Día de gracia (15:00 h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dd-info)]" />
            Tarea
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--dd-success)]" />
            Cumplido
          </span>
        </div>
      </div>

      {/* Panel lateral del día seleccionado */}
      <aside className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-4 space-y-4 h-fit">
        <div className="flex items-start justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
              Detalle del día
            </p>
            <h3 className="text-sm font-semibold capitalize text-[var(--dd-text-primary)]">
              {formatSpanishLongDate(selectedDate)}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onNewForDate(selectedDate)}
            className="inline-flex shrink-0 items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Añadir</span>
          </button>
        </div>

        {selectedEvents.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--dd-text-primary)]">
              Sin vencimientos ni tareas este día
            </p>
            <p className="text-xs text-[var(--dd-text-muted)]">
              Selecciona otra fecha marcada o pulsa «Añadir» para crear una cita
              o tarea.
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {selectedEvents.map((ev) => {
              const isDone = ev.item.status === "completado";
              return (
                <li
                  key={ev.id}
                  className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <button
                      type="button"
                      disabled={togglingId === ev.item.id}
                      onClick={() => onToggleStatus(ev.item)}
                      aria-label={
                        isDone ? "Reabrir" : "Marcar como cumplido"
                      }
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        isDone
                          ? "border-[var(--dd-success)] bg-[var(--dd-success)] text-white"
                          : "border-[var(--dd-border-strong)] bg-[var(--dd-surface)]"
                      }`}
                    >
                      {isDone && <Check className="h-3 w-3" />}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ev.kind === "grace" ? (
                          <Badge tone="warning">Gracia 15:00 h</Badge>
                        ) : (
                          <Badge
                            tone={
                              ev.item.item_type === "plazo" ? "info" : "neutral"
                            }
                          >
                            {ev.item.item_type === "plazo" ? "Plazo" : "Tarea"}
                          </Badge>
                        )}
                      </div>
                      <p
                        className={`text-sm font-semibold ${
                          isDone
                            ? "line-through text-[var(--dd-text-muted)]"
                            : "text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {ev.item.title}
                      </p>
                      {ev.item.matter_id && ev.item.matter_ref && (
                        <Link
                          href={`/app/expedientes/${ev.item.matter_id}`}
                          className="block text-xs font-medium text-[var(--dd-primary)] hover:underline"
                        >
                          Exp. {ev.item.matter_ref}
                          {ev.item.matter_title
                            ? ` · ${ev.item.matter_title}`
                            : ""}
                        </Link>
                      )}
                      {ev.item.grace_date && ev.kind === "due" && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                          <Clock className="h-3 w-3" />
                          Gracia hasta 15:00 el {ev.item.grace_date}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end border-t border-[var(--dd-border-subtle)] pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadIcsContent(
                          `lexora-${ev.item.matter_ref?.replace("/", "-") || "plazo"}-${ev.item.due_date}`,
                          buildDeadlinesCalendarIcs([ev.item])
                        )
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      <span>Exportar .ics</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
