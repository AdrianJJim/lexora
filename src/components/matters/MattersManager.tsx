"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, Pencil, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import type { Jurisdiction, Matter, MatterStatus } from "@/types/database";
import {
  ACTIVE_MATTER_STATUSES,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { MatterStatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { ConflictCheckModal } from "@/components/legal/ConflictCheckModal";
import { deleteMatterAction } from "@/app/actions/matters";
import type { SimpleClientOption } from "@/components/documents/DocumentUploadModal";

export interface MatterListItem extends Matter {
  client_name: string;
}

interface MattersManagerProps {
  matters: MatterListItem[];
  clients: SimpleClientOption[];
}

export function MattersManager({ matters, clients }: MattersManagerProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "in_progress" | "all" | MatterStatus
  >("in_progress");
  const [jurisdictionFilter, setJurisdictionFilter] = useState<
    "all" | Jurisdiction
  >("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingMatter, setEditingMatter] = useState<Matter | null>(null);
  const [deletingMatter, setDeletingMatter] = useState<MatterListItem | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  const hasCustomFilters =
    query.trim() !== "" ||
    statusFilter !== "in_progress" ||
    jurisdictionFilter !== "all";

  const filtered = useMemo(() => {
    const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);

    return matters.filter((m) => {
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
        jurisdictionFilter !== "all" &&
        m.jurisdiction !== jurisdictionFilter
      ) {
        return false;
      }
      if (tokens.length === 0) return true;

      const hay = normalizeSearchText(
        `${m.reference_number} ${m.title} ${m.client_name} ${m.court} ${m.case_number} ${m.opposing_party} ${m.procedural_phase}`
      );
      return tokens.every((token) => hay.includes(token));
    });
  }, [matters, query, statusFilter, jurisdictionFilter]);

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
    setJurisdictionFilter("all");
  }

  async function handleConfirmDelete() {
    if (!deletingMatter) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await deleteMatterAction(deletingMatter.id);
      if (!result.ok) {
        setDeleteError(result.error ?? "No se pudo eliminar el expediente.");
        return;
      }
      setDeletingMatter(null);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Expedientes
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Cada asunto centraliza cliente, órgano judicial, bitácora de actuaciones, archivos y plazos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConflictModalOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            <ShieldCheck className="h-4 w-4 text-[var(--dd-primary)]" aria-hidden="true" />
            <span>Comprobar conflictos</span>
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Abrir expediente</span>
          </button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1 max-w-[460px]">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Título, referencia, autos, juzgado, contrario o cliente..."
            aria-label="Buscar expedientes"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 min-h-[40px]">
            <span className="text-xs font-medium text-[var(--dd-text-muted)]">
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
              className="bg-transparent py-2 text-sm font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="in_progress" className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]">
                En curso
              </option>
              <option value="all" className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]">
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

          <label className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 min-h-[40px]">
            <span className="text-xs font-medium text-[var(--dd-text-muted)]">
              Jurisdicción:
            </span>
            <select
              value={jurisdictionFilter}
              onChange={(e) =>
                setJurisdictionFilter(e.target.value as "all" | Jurisdiction)
              }
              aria-label="Filtrar por jurisdicción"
              className="bg-transparent py-2 text-sm font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all" className="bg-[var(--dd-surface)] text-[var(--dd-text-primary)]">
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

          {hasCustomFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabla / Vacío */}
      {deleteError && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {deleteError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <Briefcase className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {matters.length === 0
                ? "Aún no tienes expedientes abiertos"
                : "No hay expedientes que coincidan con estos filtros"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {matters.length === 0
                ? "Abre tu primer expediente vinculado a un cliente existente o nuevo."
                : "Cambia el estado a «Todos los estados» o ajusta la búsqueda."}
            </p>
          </div>
          {matters.length === 0 && (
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
                    <th className="px-4 py-3">Referencia</th>
                    <th className="px-4 py-3">Asunto</th>
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">Órgano / Autos</th>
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
                        <Link href={`/app/expedientes/${matter.id}`}>
                          {matter.reference_number}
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
                      <td className="px-4 py-3.5">
                        <MatterStatusBadge status={matter.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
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
                            onClick={() => setDeletingMatter(matter)}
                            aria-label={`Eliminar ${matter.reference_number}`}
                            className="rounded-[var(--dd-radius-sm)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tarjetas móvil */}
          <div className="space-y-3 md:hidden">
            {filtered.map((matter) => (
              <div
                key={matter.id}
                className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link
                    href={`/app/expedientes/${matter.id}`}
                    className="min-w-0"
                  >
                    <p className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                      {matter.reference_number}
                    </p>
                    <p className="font-semibold text-[var(--dd-text-primary)]">
                      {matter.title}
                    </p>
                  </Link>
                  <MatterStatusBadge status={matter.status} />
                </div>

                <p className="text-xs text-[var(--dd-text-secondary)]">
                  {matter.client_name} · {JURISDICTION_LABELS[matter.jurisdiction]}
                </p>

                <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] pt-2.5 text-xs text-[var(--dd-text-muted)]">
                  <span className="tabular-nums">
                    Act. {formatShortDate(matter.updated_at)}
                  </span>
                  <Link
                    href={`/app/expedientes/${matter.id}`}
                    className="font-semibold text-[var(--dd-primary)]"
                  >
                    Abrir ficha
                  </Link>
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
        onClose={() => setDrawerOpen(false)}
        onSaved={(newMatterId) => {
          if (!editingMatter && newMatterId) {
            router.push(`/app/expedientes/${newMatterId}`);
          } else {
            router.refresh();
          }
        }}
      />

      <ConflictCheckModal
        open={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingMatter)}
        title={`¿Eliminar el expediente ${deletingMatter?.reference_number ?? ""}?`}
        description="Se eliminará el expediente y su bitácora de actuaciones. Los documentos asociados quedarán desvinculados. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingMatter(null)}
      />
    </div>
  );
}
