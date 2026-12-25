"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Building2,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShieldX,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import type { Client, ClientStatus, ClientType } from "@/types/database";
import {
  CLIENT_TYPE_LABELS,
  formatShortDate,
  normalizePhone,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { ClientStatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ClientFormDrawer } from "@/components/clients/ClientFormDrawer";
import { ConflictCheckModal } from "@/components/legal/ConflictCheckModal";
import { deleteClientAction } from "@/app/actions/clients";

export interface ClientWithCounts extends Client {
  matters_count: number;
}

type RgpdFilter = "all" | "signed" | "unsigned";
type SortOption =
  | "date_desc"
  | "date_asc"
  | "name_asc"
  | "name_desc"
  | "matters_desc"
  | "matters_asc";

interface ClientsManagerProps {
  clients: ClientWithCounts[];
}

export function ClientsManager({ clients }: ClientsManagerProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<ClientStatus | "all">("all");
  const [typeFilter, setTypeFilter] = useState<ClientType | "all">("all");
  const [rgpdFilter, setRgpdFilter] = useState<RgpdFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("date_desc");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<ClientWithCounts | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  const hasActiveFilters =
    query.trim() !== "" ||
    statusFilter !== "all" ||
    typeFilter !== "all" ||
    rgpdFilter !== "all";

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    const qPhone = normalizePhone(query);

    const matching = clients.filter((client) => {
      if (statusFilter !== "all" && client.status !== statusFilter) {
        return false;
      }
      if (typeFilter !== "all" && client.client_type !== typeFilter) {
        return false;
      }
      if (rgpdFilter === "signed" && !client.rgpd_consent) {
        return false;
      }
      if (rgpdFilter === "unsigned" && client.rgpd_consent) {
        return false;
      }
      if (!q) return true;

      const haystack = normalizeSearchText(
        `${client.full_name} ${client.tax_id} ${client.email} ${client.city}`
      );
      if (haystack.includes(q)) return true;

      if (qPhone.length >= 3 && normalizePhone(client.phone).includes(qPhone)) {
        return true;
      }

      return false;
    });

    return [...matching].sort((a, b) => {
      switch (sortBy) {
        case "date_asc":
          return (
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
        case "date_desc":
          return (
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        case "name_asc":
          return a.full_name.localeCompare(b.full_name, "es", {
            sensitivity: "base",
          });
        case "name_desc":
          return b.full_name.localeCompare(a.full_name, "es", {
            sensitivity: "base",
          });
        case "matters_desc":
          return b.matters_count - a.matters_count;
        case "matters_asc":
          return a.matters_count - b.matters_count;
      }
    });
  }, [clients, query, statusFilter, typeFilter, rgpdFilter, sortBy]);

  function openNew() {
    setEditingClient(null);
    setDrawerOpen(true);
  }

  function openEdit(client: Client) {
    setEditingClient(client);
    setDrawerOpen(true);
  }

  function resetFilters() {
    setQuery("");
    setStatusFilter("all");
    setTypeFilter("all");
    setRgpdFilter("all");
  }

  async function handleConfirmDelete() {
    if (!deletingClient) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await deleteClientAction(deletingClient.id);
      if (!result.ok) {
        setError(result.error ?? "No se pudo eliminar el cliente.");
      } else {
        setDeletingClient(null);
        router.refresh();
      }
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
            Clientes
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Fichas de particulares y empresas vinculadas a sus expedientes y archivos.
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
            <span>Nuevo cliente</span>
          </button>
        </div>
      </div>

      {/* Barra de búsqueda, filtros y ordenación */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-[440px]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, NIF, correo, teléfono o ciudad..."
              aria-label="Buscar clientes"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ["all", "Todos"],
                ["active", "Activos"],
                ["potential", "Potenciales"],
                ["inactive", "Inactivos"],
              ] as const
            ).map(([value, label]) => {
              const selected = statusFilter === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStatusFilter(value)}
                  className={`rounded-[var(--dd-radius-md)] border px-3 py-1.5 text-xs font-medium transition-colors min-h-[36px] ${
                    selected
                      ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Fila de filtros de tipo, RGPD y ordenación */}
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as ClientType | "all")
            }
            aria-label="Filtrar por tipo de cliente"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[38px]"
          >
            <option value="all">Tipo: Todos</option>
            <option value="individual">Solo particulares</option>
            <option value="company">Solo empresas</option>
          </select>

          <select
            value={rgpdFilter}
            onChange={(e) => setRgpdFilter(e.target.value as RgpdFilter)}
            aria-label="Filtrar por estado de RGPD"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[38px]"
          >
            <option value="all">RGPD: Todos</option>
            <option value="signed">RGPD firmado</option>
            <option value="unsigned">RGPD pendiente</option>
          </select>

          <div className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 min-h-[38px]">
            <ArrowUpDown
              className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Ordenar clientes"
              className="bg-transparent py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="date_desc">Fecha de alta (más recientes)</option>
              <option value="date_asc">Fecha de alta (más antiguos)</option>
              <option value="name_asc">Nombre (A - Z)</option>
              <option value="name_desc">Nombre (Z - A)</option>
              <option value="matters_desc">Expedientes (mayor a menor)</option>
              <option value="matters_asc">Expedientes (menor a mayor)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[38px]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {error}
        </div>
      )}

      {/* Lista / Tabla */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {clients.length === 0
                ? "Aún no tienes clientes registrados"
                : "No se encontraron clientes con ese filtro"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {clients.length === 0
                ? "Crea tu primera ficha de cliente para vincularle expedientes y documentación."
                : "Prueba con otro nombre, teléfono o limpia los filtros activos."}
            </p>
          </div>
          {clients.length === 0 && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Crear primer cliente</span>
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
                    <th className="px-4 py-3">Cliente</th>
                    <th className="px-4 py-3">NIF / CIF</th>
                    <th className="px-4 py-3">Contacto</th>
                    <th className="px-4 py-3">Alta</th>
                    <th className="px-4 py-3">Expedientes</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--dd-border-subtle)]">
                  {filtered.map((client) => (
                    <tr
                      key={client.id}
                      className="transition-colors hover:bg-[var(--dd-surface-hover)]/60"
                    >
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/app/clientes/${client.id}`}
                          className="group flex items-center gap-3"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
                            {client.client_type === "company" ? (
                              <Building2 className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <User className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--dd-text-primary)] group-hover:text-[var(--dd-primary)] transition-colors">
                              {client.full_name}
                            </p>
                            <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
                              <span>{CLIENT_TYPE_LABELS[client.client_type]}</span>
                              {client.city && <span>· {client.city}</span>}
                              {client.rgpd_consent ? (
                                <span
                                  title="RGPD firmado"
                                  className="inline-flex items-center gap-0.5 text-[var(--dd-success)]"
                                >
                                  · <ShieldCheck className="h-3 w-3" /> RGPD
                                </span>
                              ) : (
                                <span
                                  title="RGPD pendiente de firma"
                                  className="inline-flex items-center gap-0.5 text-[var(--dd-danger)]"
                                >
                                  · <ShieldX className="h-3 w-3" /> RGPD
                                </span>
                              )}
                              {client.portal_user_id && client.portal_enabled ? (
                                <span
                                  title="Portal de cliente activo"
                                  className="inline-flex items-center gap-0.5 text-[var(--dd-primary)]"
                                >
                                  · <KeyRound className="h-3 w-3" /> Portal
                                </span>
                              ) : client.portal_invite_code &&
                                client.portal_enabled ? (
                                <span
                                  title="Invitación al portal pendiente"
                                  className="inline-flex items-center gap-0.5 text-[var(--dd-warning)]"
                                >
                                  · <KeyRound className="h-3 w-3" /> Invitado
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-[var(--dd-text-secondary)] tabular-nums">
                        {client.tax_id || "—"}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)] space-y-0.5">
                        {client.phone && (
                          <p className="flex items-center gap-1.5 tabular-nums">
                            <Phone className="h-3 w-3 text-[var(--dd-text-muted)]" />
                            <span>{client.phone}</span>
                          </p>
                        )}
                        {client.email && (
                          <p className="flex items-center gap-1.5">
                            <Mail className="h-3 w-3 text-[var(--dd-text-muted)]" />
                            <span className="truncate max-w-[200px]">
                              {client.email}
                            </span>
                          </p>
                        )}
                        {!client.phone && !client.email && <span>—</span>}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)] tabular-nums whitespace-nowrap">
                        {formatShortDate(client.created_at)}
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">
                        <Link
                          href={`/app/clientes/${client.id}`}
                          className="inline-flex items-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)]"
                        >
                          {client.matters_count}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <ClientStatusBadge status={client.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(client)}
                            aria-label={`Editar ${client.full_name}`}
                            className="rounded-[var(--dd-radius-sm)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingClient(client)}
                            aria-label={`Eliminar ${client.full_name}`}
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
            {filtered.map((client) => (
              <div
                key={client.id}
                className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/app/clientes/${client.id}`} className="min-w-0">
                    <p className="font-semibold text-[var(--dd-text-primary)] truncate">
                      {client.full_name}
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
                      <span>{CLIENT_TYPE_LABELS[client.client_type]}</span>
                      {client.tax_id && <span>· {client.tax_id}</span>}
                      {client.rgpd_consent ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--dd-success)]">
                          · <ShieldCheck className="h-3 w-3" /> RGPD
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[var(--dd-danger)]">
                          · <ShieldX className="h-3 w-3" /> RGPD
                        </span>
                      )}
                      {client.portal_user_id && client.portal_enabled ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--dd-primary)]">
                          · <KeyRound className="h-3 w-3" /> Portal
                        </span>
                      ) : client.portal_invite_code && client.portal_enabled ? (
                        <span className="inline-flex items-center gap-0.5 text-[var(--dd-warning)]">
                          · <KeyRound className="h-3 w-3" /> Invitado
                        </span>
                      ) : null}
                    </p>
                  </Link>
                  <ClientStatusBadge status={client.status} />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--dd-text-secondary)]">
                  {client.phone && (
                    <span className="tabular-nums">{client.phone}</span>
                  )}
                  {client.email && (
                    <span className="truncate">{client.email}</span>
                  )}
                  <span className="text-[var(--dd-text-muted)] tabular-nums">
                    Alta: {formatShortDate(client.created_at)}
                  </span>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] pt-2.5 text-xs">
                  <Link
                    href={`/app/clientes/${client.id}`}
                    className="font-semibold text-[var(--dd-primary)]"
                  >
                    Ver ficha ({client.matters_count} expedientes)
                  </Link>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(client)}
                      className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingClient(client)}
                      className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <ClientFormDrawer
        open={drawerOpen}
        client={editingClient}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => router.refresh()}
      />

      <ConflictCheckModal
        open={conflictModalOpen}
        onClose={() => setConflictModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingClient)}
        title={`¿Eliminar a ${deletingClient?.full_name ?? "este cliente"}?`}
        description="Se eliminarán también los expedientes vinculados a este cliente. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingClient(null)}
      />
    </div>
  );
}
