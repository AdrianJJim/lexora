"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  CalendarArrowDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Search,
  User,
  X,
} from "lucide-react";
import type { DeadlineListItem } from "@/components/deadlines/DeadlinesManager";
import type {
  SimpleClientOption,
  SimpleMatterOption,
} from "@/components/documents/DocumentUploadModal";
import { JURISDICTION_LABELS, normalizeSearchText } from "@/lib/crm/constants";
import { daysUntilDate, formatSpanishLongDate } from "@/lib/legal/deadlines";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";
import { Badge } from "@/components/ui/StatusBadge";
import type { Jurisdiction, Priority } from "@/types/database";

interface CalendarEventPill {
  id: string;
  date: string;
  kind: "due" | "grace";
  item: DeadlineListItem;
}

type SelectedCalendarEntity =
  | { kind: "client"; id: string; label: string }
  | { kind: "matter"; id: string; label: string; sublabel?: string };

interface EntitySuggestion {
  key: string;
  kind: "client" | "matter";
  id: string;
  label: string;
  sublabel?: string;
  eventsCount: number;
}

interface DeadlinesCalendarViewProps {
  deadlines: DeadlineListItem[];
  clients?: SimpleClientOption[];
  matters?: SimpleMatterOption[];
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
  clients = [],
  matters = [],
  todayIso,
  togglingId,
  onToggleStatus,
  onNewForDate,
}: DeadlinesCalendarViewProps) {
  const [todayY, todayM] = todayIso.split("-").map(Number);
  const [viewYear, setViewYear] = useState(todayY);
  const [viewMonth, setViewMonth] = useState((todayM ?? 1) - 1);
  const [selectedDate, setSelectedDate] = useState(todayIso);

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedEntity, setSelectedEntity] =
    useState<SelectedCalendarEntity | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [typeFilter, setTypeFilter] = useState<"all" | "plazo" | "tarea" | "grace">("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "overdue" | "completed"
  >("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | Priority>("all");
  const [jurisdictionFilter, setJurisdictionFilter] = useState<
    "all" | Jurisdiction
  >("all");

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setSuggestionsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const entityCatalog = useMemo(() => {
    const clientNames = new Map<string, string>();
    const clientCounts = new Map<string, number>();
    const matterInfo = new Map<
      string,
      { ref: string; title: string; clientId?: string }
    >();
    const matterCounts = new Map<string, number>();

    for (const c of clients) {
      clientNames.set(c.id, c.full_name);
    }
    for (const m of matters) {
      matterInfo.set(m.id, {
        ref: m.reference_number,
        title: m.title,
        clientId: m.client_id,
      });
    }
    for (const d of deadlines) {
      if (d.client_id) {
        if (d.client_name && !clientNames.has(d.client_id)) {
          clientNames.set(d.client_id, d.client_name);
        }
        clientCounts.set(d.client_id, (clientCounts.get(d.client_id) ?? 0) + 1);
      }
      if (d.matter_id) {
        if (d.matter_ref && !matterInfo.has(d.matter_id)) {
          matterInfo.set(d.matter_id, {
            ref: d.matter_ref,
            title: d.matter_title ?? "",
            clientId: d.client_id,
          });
        }
        matterCounts.set(d.matter_id, (matterCounts.get(d.matter_id) ?? 0) + 1);
      }
    }

    const allClients: EntitySuggestion[] = Array.from(clientNames.entries()).map(
      ([id, name]) => ({
        key: `client:${id}`,
        kind: "client",
        id,
        label: name,
        eventsCount: clientCounts.get(id) ?? 0,
      })
    );

    const allMatters: EntitySuggestion[] = Array.from(matterInfo.entries()).map(
      ([id, info]) => {
        const cName = info.clientId ? clientNames.get(info.clientId) : undefined;
        return {
          key: `matter:${id}`,
          kind: "matter",
          id,
          label: `${info.ref}${info.title ? ` · ${info.title}` : ""}`,
          sublabel: cName ? `Cliente: ${cName}` : undefined,
          eventsCount: matterCounts.get(id) ?? 0,
        };
      }
    );

    return { allClients, allMatters };
  }, [clients, matters, deadlines]);

  const entitySuggestions = useMemo(() => {
    const tokens = normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];

    const sortByRelevance = (a: EntitySuggestion, b: EntitySuggestion) => {
      if (a.eventsCount > 0 && b.eventsCount === 0) return -1;
      if (a.eventsCount === 0 && b.eventsCount > 0) return 1;
      return a.label.localeCompare(b.label, "es");
    };

    const matchedClients = entityCatalog.allClients
      .filter((c) => {
        if (
          selectedEntity?.kind === "client" &&
          selectedEntity.id === c.id
        ) {
          return false;
        }
        const hay = normalizeSearchText(c.label);
        return tokens.every((t) => hay.includes(t));
      })
      .sort(sortByRelevance)
      .slice(0, 5);

    const matchedMatters = entityCatalog.allMatters
      .filter((m) => {
        if (
          selectedEntity?.kind === "matter" &&
          selectedEntity.id === m.id
        ) {
          return false;
        }
        const hay = normalizeSearchText(`${m.label} ${m.sublabel ?? ""}`);
        return tokens.every((t) => hay.includes(t));
      })
      .sort(sortByRelevance)
      .slice(0, 5);

    return [...matchedClients, ...matchedMatters];
  }, [searchQuery, entityCatalog, selectedEntity]);

  const jurisdictionOptions = useMemo(() => {
    const set = new Set<Jurisdiction>();
    for (const d of deadlines) {
      if (d.matter_jurisdiction) set.add(d.matter_jurisdiction);
    }
    return Array.from(set).sort((a, b) =>
      (JURISDICTION_LABELS[a] ?? a).localeCompare(JURISDICTION_LABELS[b] ?? b, "es")
    );
  }, [deadlines]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedEntity !== null ||
    typeFilter !== "all" ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    jurisdictionFilter !== "all";

  function applyEntitySelection(suggestion: EntitySuggestion) {
    setSelectedEntity({
      kind: suggestion.kind,
      id: suggestion.id,
      label: suggestion.label,
      sublabel: suggestion.sublabel,
    });
    setSearchQuery("");
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);

    // Si el mes visible no tiene eventos de esta selección pero otro mes sí, saltar al más próximo
    const entityDeadlines = deadlines.filter((d) =>
      suggestion.kind === "client"
        ? d.client_id === suggestion.id
        : d.matter_id === suggestion.id
    );
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;
    const hasInCurrentMonth = entityDeadlines.some(
      (d) =>
        d.due_date.startsWith(monthPrefix) ||
        (d.grace_date?.startsWith(monthPrefix) && d.status === "pendiente")
    );

    if (!hasInCurrentMonth && entityDeadlines.length > 0) {
      const upcomingPending = entityDeadlines
        .filter((d) => d.status === "pendiente" && d.due_date >= todayIso)
        .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
      const target =
        upcomingPending ??
        [...entityDeadlines].sort((a, b) =>
          b.due_date.localeCompare(a.due_date)
        )[0];

      if (target) {
        const [y, m] = target.due_date.split("-").map(Number);
        if (y && m) {
          setViewYear(y);
          setViewMonth(m - 1);
          setSelectedDate(target.due_date);
        }
      }
    }
  }

  function resetFilters() {
    setSearchQuery("");
    setSelectedEntity(null);
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);
    setTypeFilter("all");
    setStatusFilter("all");
    setPriorityFilter("all");
    setJurisdictionFilter("all");
  }

  const filteredDeadlines = useMemo(() => {
    const tokens = normalizeSearchText(searchQuery).split(/\s+/).filter(Boolean);

    return deadlines.filter((item) => {
      if (selectedEntity?.kind === "client") {
        if (item.client_id !== selectedEntity.id) return false;
      } else if (selectedEntity?.kind === "matter") {
        if (item.matter_id !== selectedEntity.id) return false;
      }

      if (
        jurisdictionFilter !== "all" &&
        item.matter_jurisdiction !== jurisdictionFilter
      ) {
        return false;
      }

      if (typeFilter === "plazo" && item.item_type !== "plazo") return false;
      if (typeFilter === "tarea" && item.item_type !== "tarea") return false;
      if (
        typeFilter === "grace" &&
        (!item.grace_date || item.status !== "pendiente")
      ) {
        return false;
      }

      if (statusFilter === "pending" && item.status !== "pendiente") {
        return false;
      }
      if (statusFilter === "completed" && item.status !== "completado") {
        return false;
      }
      if (statusFilter === "overdue") {
        if (
          item.status !== "pendiente" ||
          daysUntilDate(item.due_date, todayIso) >= 0
        ) {
          return false;
        }
      }

      if (priorityFilter !== "all" && item.priority !== priorityFilter) {
        return false;
      }

      if (tokens.length > 0) {
        const hay = normalizeSearchText(
          `${item.title} ${item.matter_ref ?? ""} ${item.matter_title ?? ""} ${item.client_name ?? ""} ${item.notes ?? ""}`
        );
        if (!tokens.every((t) => hay.includes(t))) return false;
      }

      return true;
    });
  }, [
    deadlines,
    searchQuery,
    selectedEntity,
    jurisdictionFilter,
    typeFilter,
    statusFilter,
    priorityFilter,
    todayIso,
  ]);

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

    for (const item of filteredDeadlines) {
      if (typeFilter !== "grace") {
        add(item.due_date, {
          id: `due-${item.id}`,
          date: item.due_date,
          kind: "due",
          item,
        });
      }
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
  }, [filteredDeadlines, typeFilter]);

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

  const filteredPendingCount = useMemo(
    () => filteredDeadlines.filter((d) => d.status === "pendiente").length,
    [filteredDeadlines]
  );

  return (
    <div className="space-y-4">
      {/* Barra de filtros del calendario */}
      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div ref={searchBoxRef} className="relative flex-1 max-w-[480px]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => {
                if (searchQuery.trim().length > 0) setSuggestionsOpen(true);
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSuggestionsOpen(e.target.value.trim().length > 0);
                setHighlightedIndex(-1);
              }}
              onKeyDown={(e) => {
                if (!suggestionsOpen || entitySuggestions.length === 0) {
                  if (e.key === "Escape") setSuggestionsOpen(false);
                  return;
                }
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev < entitySuggestions.length - 1 ? prev + 1 : 0
                  );
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlightedIndex((prev) =>
                    prev > 0 ? prev - 1 : entitySuggestions.length - 1
                  );
                } else if (e.key === "Enter" && highlightedIndex >= 0) {
                  e.preventDefault();
                  const chosen = entitySuggestions[highlightedIndex];
                  if (chosen) applyEntitySelection(chosen);
                } else if (e.key === "Escape") {
                  setSuggestionsOpen(false);
                }
              }}
              placeholder={
                selectedEntity
                  ? "Buscar dentro de la selección o cambiar cliente/expediente..."
                  : "Buscar cliente, expediente o evento..."
              }
              role="combobox"
              aria-label="Buscar cliente, expediente o evento en el calendario"
              aria-expanded={suggestionsOpen && entitySuggestions.length > 0}
              aria-controls="calendar-entity-listbox"
              aria-autocomplete="list"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] py-2 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />

            {suggestionsOpen && searchQuery.trim().length > 0 && (
              <div
                id="calendar-entity-listbox"
                role="listbox"
                aria-label="Clientes y expedientes coincidentes"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[300px] overflow-y-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1.5 shadow-[var(--dd-shadow-modal)]"
              >
                {entitySuggestions.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-[var(--dd-text-muted)]">
                    No coinciden clientes ni expedientes. Se filtra por texto libre en los eventos.
                  </p>
                ) : (
                  <ul className="space-y-0.5">
                    {entitySuggestions.map((s, idx) => {
                      const active = idx === highlightedIndex;
                      return (
                        <li key={s.key}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={active}
                            onMouseEnter={() => setHighlightedIndex(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              applyEntitySelection(s);
                            }}
                            className={`flex w-full items-center justify-between gap-2.5 rounded-[var(--dd-radius-sm)] px-2.5 py-2 text-left transition-colors ${
                              active
                                ? "bg-[var(--dd-primary-soft)]"
                                : "hover:bg-[var(--dd-surface-hover)]"
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] border ${
                                  s.kind === "client"
                                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]"
                                    : "border-[var(--dd-info-border)] bg-[var(--dd-info-soft)] text-[var(--dd-info)]"
                                }`}
                              >
                                {s.kind === "client" ? (
                                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <Briefcase
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-[var(--dd-text-primary)]">
                                  {s.label}
                                </p>
                                {s.sublabel && (
                                  <p className="truncate text-[11px] text-[var(--dd-text-secondary)]">
                                    {s.sublabel}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <Badge
                                tone={s.kind === "client" ? "primary" : "info"}
                              >
                                {s.kind === "client" ? "Cliente" : "Expediente"}
                              </Badge>
                              <span className="text-[11px] font-medium text-[var(--dd-text-muted)] tabular-nums">
                                {s.eventsCount}{" "}
                                {s.eventsCount === 1 ? "evento" : "eventos"}
                              </span>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
              {filteredDeadlines.length} de {deadlines.length}{" "}
              {deadlines.length === 1 ? "registro" : "registros"}
            </span>

            {hasActiveFilters && filteredPendingCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadIcsContent(
                    `lexora-calendario-filtrado-${todayIso}`,
                    buildDeadlinesCalendarIcs(
                      filteredDeadlines.filter((d) => d.status === "pendiente")
                    )
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors"
              >
                <CalendarArrowDown className="h-3.5 w-3.5" />
                <span>Descargar filtro (.ics)</span>
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)] transition-colors"
              >
                <X className="h-3.5 w-3.5" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        </div>

        {selectedEntity && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
              {selectedEntity.kind === "client" ? (
                <User className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
              ) : (
                <Briefcase className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
              )}
              <span>
                {selectedEntity.kind === "client" ? "Cliente:" : "Expediente:"}{" "}
                {selectedEntity.label}
              </span>
              <button
                type="button"
                onClick={() => setSelectedEntity(null)}
                aria-label="Quitar filtro de cliente o expediente"
                className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Tipo:
            </span>
            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(
                  e.target.value as "all" | "plazo" | "tarea" | "grace"
                )
              }
              aria-label="Filtrar calendario por tipo"
              className="w-full min-w-0 flex-1 bg-transparent py-1 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todos</option>
              <option value="plazo">Solo plazos LEC</option>
              <option value="tarea">Solo tareas</option>
              <option value="grace">Solo días de gracia (15:00)</option>
            </select>
          </label>

          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Estado:
            </span>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "pending" | "overdue" | "completed"
                )
              }
              aria-label="Filtrar calendario por estado"
              className="w-full min-w-0 flex-1 bg-transparent py-1 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todos</option>
              <option value="pending">Pendientes</option>
              <option value="overdue">Vencidos</option>
              <option value="completed">Cumplidos</option>
            </select>
          </label>

          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Prioridad:
            </span>
            <select
              value={priorityFilter}
              onChange={(e) =>
                setPriorityFilter(e.target.value as "all" | Priority)
              }
              aria-label="Filtrar calendario por prioridad"
              className="w-full min-w-0 flex-1 bg-transparent py-1 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todas</option>
              <option value="urgente">Urgente</option>
              <option value="alta">Alta</option>
              <option value="media">Media</option>
              <option value="baja">Baja</option>
            </select>
          </label>

          {jurisdictionOptions.length > 0 && (
            <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
              <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
                Jurisd.:
              </span>
              <select
                value={jurisdictionFilter}
                onChange={(e) =>
                  setJurisdictionFilter(e.target.value as "all" | Jurisdiction)
                }
                aria-label="Filtrar calendario por jurisdicción"
                className="w-full min-w-0 flex-1 bg-transparent py-1 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
              >
                <option value="all">Todas</option>
                {jurisdictionOptions.map((j) => (
                  <option key={j} value={j}>
                    {JURISDICTION_LABELS[j] ?? j}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
      {/* Rejilla mensual */}
      <div className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dd-border)] px-4 sm:px-5 py-3.5">
          <h2 className="text-base font-semibold capitalize text-[var(--dd-text-primary)]">
            {monthTitle}
          </h2>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Mes anterior"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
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
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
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
                className={`min-h-[58px] sm:min-h-[96px] min-w-0 overflow-hidden p-1 sm:p-1.5 text-left align-top transition-colors flex flex-col gap-1 ${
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

                {/* Móvil: puntos de estado compactos */}
                {dayEvents.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 px-0.5 sm:hidden">
                    {dayEvents.slice(0, 4).map((ev) => {
                      const isDone = ev.item.status === "completado";
                      const delta = daysUntilDate(ev.item.due_date, todayIso);
                      let dotCls = "bg-[var(--dd-primary)]";
                      if (isDone) dotCls = "bg-[var(--dd-success)]";
                      else if (ev.kind === "grace") dotCls = "bg-[var(--dd-warning)]";
                      else if (delta < 0) dotCls = "bg-[var(--dd-danger)]";
                      else if (ev.item.item_type === "tarea") dotCls = "bg-[var(--dd-info)]";
                      return (
                        <span
                          key={ev.id}
                          className={`h-1.5 w-1.5 rounded-full ${dotCls}`}
                          aria-hidden="true"
                        />
                      );
                    })}
                    {dayEvents.length > 4 && (
                      <span className="text-[9px] font-semibold text-[var(--dd-text-muted)] leading-none">
                        +{dayEvents.length - 4}
                      </span>
                    )}
                  </div>
                )}

                {/* Tablet / Escritorio: etiquetas detalladas */}
                <div className="hidden sm:block space-y-1 w-full overflow-hidden">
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
                        title={`${ev.item.client_name ? `${ev.item.client_name} · ` : ""}${ev.item.matter_ref ? `Exp. ${ev.item.matter_ref} · ` : ""}${ev.item.title}`}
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
      <aside className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 lg:col-span-4 space-y-4 h-fit">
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
                      {ev.item.client_name && (
                        <p className="text-xs text-[var(--dd-text-secondary)]">
                          Cliente: {ev.item.client_name}
                        </p>
                      )}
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
                      <CalendarArrowDown className="h-3.5 w-3.5" />
                      <span>Descargar .ics</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
      </div>
    </div>
  );
}
