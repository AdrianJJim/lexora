"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  Download,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  Jurisdiction,
  Matter,
  MatterCustomFieldDefinition,
  MatterStatus,
} from "@/types/database";
import {
  ACTIVE_MATTER_STATUSES,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { buildMattersExcelCsv, downloadCsvFile } from "@/lib/crm/csv";
import type { MatterHealthStatus } from "@/lib/legal/matter-health";
import { MatterHealthBadge, MatterStatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { MatterCustomFieldsModal } from "@/components/matters/MatterCustomFieldsModal";
import {
  MatterCleanupModal,
  type CleanupMatterSource,
} from "@/components/matters/MatterCleanupModal";
import {
  deleteMatterAction,
  restoreMatterAction,
  trashMatterAction,
} from "@/app/actions/matters";
import type { SimpleClientOption } from "@/components/documents/DocumentUploadModal";

export interface MatterListItem extends CleanupMatterSource {
  archived_cases_search?: string;
  health_status?: MatterHealthStatus;
  health_primary_reason?: string;
}

interface MattersManagerProps {
  matters: MatterListItem[];
  clients: SimpleClientOption[];
  customFieldDefs?: MatterCustomFieldDefinition[];
  defaultResponsibleName?: string;
  initialQuery?: string;
  initialHealthFilter?: "all" | MatterHealthStatus;
}

export function MattersManager({
  matters,
  clients,
  customFieldDefs = [],
  defaultResponsibleName = "",
  initialQuery = "",
  initialHealthFilter = "all",
}: MattersManagerProps) {
  const router = useRouter();
  const [primaryTab, setPrimaryTab] = useState<"active" | "trash">("active");
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<
    "in_progress" | "all" | MatterStatus
  >("in_progress");
  const [healthFilter, setHealthFilter] = useState<"all" | MatterHealthStatus>(
    initialHealthFilter
  );
  const [jurisdictionFilter, setJurisdictionFilter] = useState<
    "all" | Jurisdiction
  >("all");
  const [customFieldKey, setCustomFieldKey] = useState("");
  const [customFieldValue, setCustomFieldValue] = useState("");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMatter, setEditingMatter] = useState<Matter | null>(null);
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);
  const [cleanupOpen, setCleanupOpen] = useState(false);

  const [trashingMatter, setTrashingMatter] = useState<MatterListItem | null>(
    null
  );
  const [permanentDeletingMatter, setPermanentDeletingMatter] =
    useState<MatterListItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { activeMatters, trashedMatters } = useMemo(() => {
    const active: MatterListItem[] = [];
    const trashed: MatterListItem[] = [];
    for (const m of matters) {
      if (m.deleted_at) trashed.push(m);
      else active.push(m);
    }
    return { activeMatters: active, trashedMatters: trashed };
  }, [matters]);

  const hasCustomFilters =
    query.trim() !== "" ||
    statusFilter !== "in_progress" ||
    healthFilter !== "all" ||
    jurisdictionFilter !== "all" ||
    (customFieldKey !== "" && customFieldValue.trim() !== "");

  const healthCounts = useMemo(() => {
    const counts = { all: 0, red: 0, yellow: 0, green: 0, neutral: 0 };
    for (const m of activeMatters) {
      if (
        statusFilter === "in_progress" &&
        !ACTIVE_MATTER_STATUSES.includes(m.status)
      ) {
        continue;
      }
      if (
        statusFilter !== "in_progress" &&
        statusFilter !== "all" &&
        m.status !== statusFilter
      ) {
        continue;
      }
      counts.all++;
      const hs = m.health_status ?? "neutral";
      counts[hs]++;
    }
    return counts;
  }, [activeMatters, statusFilter]);

  const filtered = useMemo(() => {
    const source = primaryTab === "trash" ? trashedMatters : activeMatters;
    const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);

    return source.filter((m) => {
      if (primaryTab === "active") {
        if (
          statusFilter === "in_progress" &&
          !ACTIVE_MATTER_STATUSES.includes(m.status)
        ) {
          return false;
        }
        if (
          statusFilter !== "in_progress" &&
          statusFilter !== "all" &&
          m.status !== statusFilter
        ) {
          return false;
        }
        if (
          healthFilter !== "all" &&
          (m.health_status ?? "neutral") !== healthFilter
        ) {
          return false;
        }
      }

      if (
        jurisdictionFilter !== "all" &&
        m.jurisdiction !== jurisdictionFilter
      ) {
        return false;
      }

      if (customFieldKey && customFieldValue.trim() !== "") {
        const rawVal = m.custom_fields?.[customFieldKey];
        const normExpected = normalizeSearchText(customFieldValue);
        if (typeof rawVal === "boolean") {
          const boolStr = rawVal ? "si" : "no";
          if (boolStr !== normExpected) return false;
        } else {
          if (!normalizeSearchText(String(rawVal ?? "")).includes(normExpected)) {
            return false;
          }
        }
      }

      if (tokens.length === 0) return true;

      const hay = normalizeSearchText(
        `${m.reference_number} ${m.title} ${m.client_name} ${m.court} ${
          m.case_number
        } ${m.nig} ${m.opposing_party} ${m.procedural_phase} ${
          m.subject_area ?? ""
        } ${m.responsible_name ?? ""} ${m.archived_cases_search ?? ""}`
      );
      return tokens.every((token) => hay.includes(token));
    });
  }, [
    primaryTab,
    activeMatters,
    trashedMatters,
    query,
    statusFilter,
    healthFilter,
    jurisdictionFilter,
    customFieldKey,
    customFieldValue,
  ]);

  function openNew() {
    setEditingMatter(null);
    setDrawerOpen(true);
  }

  function openEdit(matter: Matter) {
    setEditingMatter(matter);
    setDrawerOpen(true);
  }

  function resetFilters() {
    setQuery("");
    setStatusFilter("in_progress");
    setHealthFilter("all");
    setJurisdictionFilter("all");
    setCustomFieldKey("");
    setCustomFieldValue("");
  }

  function handleExportExcel() {
    const csv = buildMattersExcelCsv(activeMatters, customFieldDefs);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`lexora-expedientes-${stamp}.csv`, csv);
  }

  async function handleConfirmTrash() {
    if (!trashingMatter) return;
    setBusyId(trashingMatter.id);
    setActionError(null);
    try {
      const result = await trashMatterAction(trashingMatter.id);
      if (!result.ok) {
        setActionError(
          result.error ?? "No se pudo enviar el expediente a la papelera."
        );
        return;
      }
      setTrashingMatter(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(matterId: string) {
    setBusyId(matterId);
    setActionError(null);
    try {
      const result = await restoreMatterAction(matterId);
      if (!result.ok) {
        setActionError(result.error ?? "No se pudo restaurar el expediente.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!permanentDeletingMatter) return;
    setBusyId(permanentDeletingMatter.id);
    setActionError(null);
    try {
      const result = await deleteMatterAction(permanentDeletingMatter.id);
      if (!result.ok) {
        setActionError(result.error ?? "No se pudo eliminar definitivamente.");
        return;
      }
      setPermanentDeletingMatter(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 max-w-2xl space-y-1">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Expedientes
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Por defecto muestra asuntos en curso. Cada ficha reúne partes,
              instancias, bitácora, plazos, documentos, economía y mensajes.
            </p>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={openNew}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Abrir expediente</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Exportar a Excel</span>
          </button>

          <button
            type="button"
            onClick={() => setCustomFieldsOpen(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
            <span>Campos propios</span>
          </button>

          <button
            type="button"
            onClick={() => setCleanupOpen(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Limpiar expedientes</span>
          </button>
        </div>
      </div>

      {/* Pestañas Expedientes / Papelera (30 días) */}
      <HorizontalTabStrip
        ariaLabel="Vistas de expedientes"
        listClassName="gap-1 border-b border-[var(--dd-border)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === "active"}
          onClick={() => setPrimaryTab("active")}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            primaryTab === "active"
              ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
              : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <span>Expedientes</span>
          <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
            {activeMatters.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === "trash"}
          onClick={() => setPrimaryTab("trash")}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
            primaryTab === "trash"
              ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
              : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Papelera (30 días)</span>
          <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
            {trashedMatters.length}
          </span>
        </button>
      </HorizontalTabStrip>

      {/* Filtros */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:flex-wrap">
        <div className="relative w-full flex-1 lg:min-w-[260px] lg:max-w-[460px]">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Título, número, autos, contrario o cliente..."
            aria-label="Buscar expedientes"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:items-center lg:w-auto">
          {primaryTab === "active" && (
            <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
              <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
                Estado:
              </span>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "in_progress" | "all" | MatterStatus
                  )
                }
                aria-label="Filtrar por estado"
                className="w-full min-w-0 flex-1 bg-transparent py-2 text-xs sm:text-sm font-medium text-[var(--dd-text-primary)] focus:outline-none"
              >
                <option
                  value="in_progress"
                  className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]"
                >
                  En curso
                </option>
                <option
                  value="all"
                  className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]"
                >
                  Todos los estados
                </option>
                {Object.entries(MATTER_STATUS_LABELS).map(([key, label]) => (
                  <option
                    key={key}
                    value={key}
                    className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]"
                  >
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Jurisd.:
            </span>
            <select
              value={jurisdictionFilter}
              onChange={(e) =>
                setJurisdictionFilter(e.target.value as "all" | Jurisdiction)
              }
              aria-label="Filtrar por jurisdicción"
              className="w-full min-w-0 flex-1 bg-transparent py-2 text-xs sm:text-sm font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option
                value="all"
                className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]"
              >
                Todas
              </option>
              {Object.entries(JURISDICTION_LABELS).map(([key, label]) => (
                <option
                  key={key}
                  value={key}
                  className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]"
                >
                  {label}
                </option>
              ))}
            </select>
          </label>

          {customFieldDefs.length > 0 && (
            <div className="col-span-2 flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
              <select
                value={customFieldKey}
                onChange={(e) => {
                  setCustomFieldKey(e.target.value);
                  setCustomFieldValue("");
                }}
                aria-label="Filtrar por campo propio"
                className="w-full min-w-0 flex-1 sm:w-auto bg-transparent py-2 text-xs font-medium text-[var(--dd-text-secondary)] focus:outline-none"
              >
                <option value="">Campo propio...</option>
                {customFieldDefs.map((f) => (
                  <option key={f.id} value={f.field_key}>
                    {f.label}
                  </option>
                ))}
              </select>
              {customFieldKey && (
                <input
                  type="text"
                  value={customFieldValue}
                  onChange={(e) => setCustomFieldValue(e.target.value)}
                  placeholder="Valor..."
                  className="w-28 border-l border-[var(--dd-border-subtle)] bg-transparent pl-2 text-xs text-[var(--dd-text-primary)] focus:outline-none"
                />
              )}
            </div>
          )}

          {hasCustomFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 sm:col-span-1 inline-flex w-full sm:w-auto items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>
      </div>

      {/* Filtro rápido por salud del expediente (semáforo) */}
      {primaryTab === "active" && activeMatters.length > 0 && (
        <div
          role="tablist"
          aria-label="Filtrar expedientes por salud"
          className="flex flex-wrap items-center gap-1.5"
        >
          <span className="mr-1 text-xs font-medium text-[var(--dd-text-muted)]">
            Salud:
          </span>
          {(
            [
              { id: "all", label: "Todos", count: healthCounts.all, dot: null },
              {
                id: "red",
                label: "Urgentes",
                count: healthCounts.red,
                dot: "bg-[var(--dd-danger)]",
              },
              {
                id: "yellow",
                label: "Requieren atención",
                count: healthCounts.yellow,
                dot: "bg-[var(--dd-warning)]",
              },
              {
                id: "green",
                label: "En orden",
                count: healthCounts.green,
                dot: "bg-[var(--dd-success)]",
              },
              ...(healthCounts.neutral > 0
                ? [
                    {
                      id: "neutral" as const,
                      label: "Cerrados",
                      count: healthCounts.neutral,
                      dot: "bg-[var(--dd-text-muted)]",
                    },
                  ]
                : []),
            ] as Array<{
              id: "all" | MatterHealthStatus;
              label: string;
              count: number;
              dot: string | null;
            }>
          ).map((btn) => {
            const active = healthFilter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setHealthFilter(btn.id)}
                className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  active
                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                }`}
              >
                {btn.dot && (
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${btn.dot}`}
                  />
                )}
                <span>{btn.label}</span>
                <span className="tabular-nums opacity-80">({btn.count})</span>
              </button>
            );
          })}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {actionError}
        </div>
      )}

      {primaryTab === "trash" && trashedMatters.length > 0 && (
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-2.5 text-xs text-[var(--dd-warning)]">
          Los expedientes eliminados permanecen aquí durante 30 días con su
          bitácora y documentos antes de su borrado definitivo.
        </div>
      )}

      {/* Tabla / Vacío */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <Briefcase className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {primaryTab === "trash"
                ? "La papelera de expedientes está vacía"
                : activeMatters.length === 0
                ? "Aún no tienes expedientes abiertos"
                : "No hay expedientes que coincidan con estos filtros"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {primaryTab === "trash"
                ? "Cuando envíes un expediente a la papelera podrás recuperarlo aquí durante 30 días."
                : activeMatters.length === 0
                ? "Abre tu primer expediente vinculado a un cliente existente o nuevo."
                : "Si buscas un asunto cerrado o archivado, cambia el estado a «Todos los estados»."}
            </p>
          </div>
          {primaryTab === "active" && activeMatters.length === 0 && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Abrir primer expediente</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Tabla escritorio */}
          <div className="hidden md:block overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                    <th className="px-4 py-3">Número</th>
                    <th className="px-4 py-3">Asunto</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Órgano y autos</th>
                    <th className="px-4 py-3">Responsable</th>
                    <th className="px-4 py-3">Salud</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--dd-border-subtle)]">
                  {filtered.map((matter) => (
                    <tr
                      key={matter.id}
                      className="transition-colors hover:bg-[var(--dd-surface-hover)]/60"
                    >
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums whitespace-nowrap">
                        <Link
                          href={`/app/expedientes/${matter.id}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          <span>{matter.reference_number}</span>
                          {matter.access_level === "reservado" && (
                            <span title="Expediente reservado">
                              <Lock className="h-3 w-3 text-[var(--dd-warning)]" />
                            </span>
                          )}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/app/expedientes/${matter.id}`}
                          className="group block"
                        >
                          <p className="font-semibold text-[var(--dd-text-primary)] group-hover:text-[var(--dd-primary)] transition-colors">
                            {matter.title}
                          </p>
                          <p className="text-xs text-[var(--dd-text-muted)]">
                            {JURISDICTION_LABELS[matter.jurisdiction]}
                            {matter.subject_area
                              ? ` · ${matter.subject_area}`
                              : ""}
                            {matter.procedural_phase
                              ? ` · ${matter.procedural_phase}`
                              : ""}
                          </p>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/app/clientes/${matter.client_id}`}
                          className="text-sm text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                        >
                          {matter.client_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)]">
                        <p className="truncate max-w-[220px]">
                          {matter.court || "—"}
                        </p>
                        {matter.case_number && (
                          <p className="text-[var(--dd-text-muted)] tabular-nums">
                            Autos {matter.case_number}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)] whitespace-nowrap">
                        {matter.responsible_name || defaultResponsibleName || "—"}
                      </td>
                      <td className="px-4 py-3.5">
                        <div
                          className="space-y-1 max-w-[200px]"
                          title={matter.health_primary_reason || undefined}
                        >
                          <MatterHealthBadge
                            status={matter.health_status ?? "neutral"}
                            compact
                          />
                          {(matter.health_status === "red" ||
                            matter.health_status === "yellow") &&
                            matter.health_primary_reason && (
                              <p className="truncate text-[11px] text-[var(--dd-text-muted)]">
                                {matter.health_primary_reason}
                              </p>
                            )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <MatterStatusBadge status={matter.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {primaryTab === "trash" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === matter.id}
                              onClick={() => handleRestore(matter.id)}
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-success)] hover:bg-[var(--dd-success)] hover:text-white"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Restaurar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPermanentDeletingMatter(matter)}
                              aria-label={`Eliminar definitivamente ${matter.reference_number}`}
                              className="rounded-[var(--dd-radius-sm)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(matter)}
                              aria-label={`Editar ${matter.reference_number}`}
                              className="rounded-[var(--dd-radius-sm)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setTrashingMatter(matter)}
                              aria-label={`Enviar a papelera ${matter.reference_number}`}
                              className="rounded-[var(--dd-radius-sm)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas móvil */}
          <div className="space-y-3.5 md:hidden">
            {filtered.map((matter) => (
              <div
                key={matter.id}
                className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link
                      href={`/app/expedientes/${matter.id}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums"
                    >
                      <span>{matter.reference_number}</span>
                      {matter.access_level === "reservado" && (
                        <Lock className="h-3 w-3 text-[var(--dd-warning)]" />
                      )}
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <MatterHealthBadge
                        status={matter.health_status ?? "neutral"}
                        compact
                      />
                      <MatterStatusBadge status={matter.status} />
                    </div>
                  </div>
                  <Link
                    href={`/app/expedientes/${matter.id}`}
                    className="block text-sm font-semibold leading-snug text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] break-words"
                  >
                    {matter.title}
                  </Link>
                </div>

                {(matter.health_status === "red" ||
                  matter.health_status === "yellow") &&
                  matter.health_primary_reason && (
                    <p
                      className={`rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs leading-relaxed break-words ${
                        matter.health_status === "red"
                          ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]/60"
                          : "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)]/60"
                      } ${
                        matter.health_status === "red"
                          ? "font-medium text-[var(--dd-danger)]"
                          : "font-medium text-[var(--dd-warning)]"
                      }`}
                    >
                      {matter.health_primary_reason}
                    </p>
                  )}

                <p className="text-xs text-[var(--dd-text-secondary)]">
                  {matter.client_name} · {JURISDICTION_LABELS[matter.jurisdiction]}
                  {matter.responsible_name
                    ? ` · ${matter.responsible_name}`
                    : ""}
                </p>

                <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] pt-2.5 text-xs text-[var(--dd-text-muted)]">
                  <span className="tabular-nums">
                    Act. {formatShortDate(matter.updated_at)}
                  </span>
                  {primaryTab === "trash" ? (
                    <button
                      type="button"
                      onClick={() => handleRestore(matter.id)}
                      className="font-semibold text-[var(--dd-success)]"
                    >
                      Restaurar
                    </button>
                  ) : (
                    <Link
                      href={`/app/expedientes/${matter.id}`}
                      className="font-semibold text-[var(--dd-primary)]"
                    >
                      Abrir ficha
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <MatterFormDrawer
        open={drawerOpen}
        matter={editingMatter}
        clients={clients}
        defaultResponsibleName={defaultResponsibleName}
        customFieldDefs={customFieldDefs}
        onClose={() => setDrawerOpen(false)}
        onSaved={(newMatterId) => {
          if (!editingMatter && newMatterId) {
            router.push(`/app/expedientes/${newMatterId}`);
          } else {
            router.refresh();
          }
        }}
      />

      <MatterCustomFieldsModal
        open={customFieldsOpen}
        onClose={() => setCustomFieldsOpen(false)}
        fields={customFieldDefs}
      />

      <MatterCleanupModal
        open={cleanupOpen}
        onClose={() => setCleanupOpen(false)}
        matters={activeMatters}
      />

      <ConfirmDialog
        open={Boolean(trashingMatter)}
        title={`¿Enviar el expediente ${trashingMatter?.reference_number ?? ""} a la papelera?`}
        description="El expediente y toda su documentación pasarán a la Papelera y podrás recuperarlos durante 30 días."
        confirmLabel="Enviar a papelera"
        loading={Boolean(busyId)}
        onConfirm={handleConfirmTrash}
        onCancel={() => setTrashingMatter(null)}
      />

      <ConfirmDialog
        open={Boolean(permanentDeletingMatter)}
        title={`¿Eliminar definitivamente ${permanentDeletingMatter?.reference_number ?? ""}?`}
        description="Se borrará permanentemente el expediente y su bitácora. Esta acción no se puede deshacer."
        confirmLabel="Sí, borrar definitivamente"
        loading={Boolean(busyId)}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setPermanentDeletingMatter(null)}
      />
    </div>
  );
}
