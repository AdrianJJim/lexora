"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpDown,
  Bookmark,
  BookmarkPlus,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Scale,
  Search,
  ShieldCheck,
  ShieldX,
  SlidersHorizontal,
  Tag,
  Trash2,
  Upload,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type {
  Client,
  ClientCustomFieldDefinition,
  ClientSavedFilter,
  ClientStatus,
  ClientType,
} from "@/types/database";
import {
  CLIENT_TYPE_LABELS,
  formatShortDate,
  normalizePhone,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { buildClientsExcelCsv, downloadCsvFile } from "@/lib/crm/csv";
import { ClientStatusBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { ClientFormDrawer } from "@/components/clients/ClientFormDrawer";
import { ClientCustomFieldsModal } from "@/components/clients/ClientCustomFieldsModal";
import { ClientImportModal } from "@/components/clients/ClientImportModal";
import { ConflictCheckerModal } from "@/components/legal/ConflictResultsGrid";
import {
  createClientSavedFilterAction,
  deleteClientAction,
  deleteClientSavedFilterAction,
  restoreClientAction,
  trashClientAction,
  updateClientStatusAction,
} from "@/app/actions/clients";

export interface ClientWithCounts extends Client {
  matters_count: number;
  unread_messages_count?: number;
}

type PrimaryTab = "clients" | "potential" | "trash";
type ClientSubStatus = "active" | "inactive" | "both";
type RgpdFilter = "all" | "signed" | "unsigned";
type SortOption =
  | "date_desc"
  | "date_asc"
  | "name_asc"
  | "name_desc"
  | "matters_desc"
  | "matters_asc";

const PAGE_SIZE = 50;

interface ClientsManagerProps {
  clients: ClientWithCounts[];
  customFieldDefs?: ClientCustomFieldDefinition[];
  savedFilters?: ClientSavedFilter[];
}

export function ClientsManager({
  clients,
  customFieldDefs = [],
  savedFilters = [],
}: ClientsManagerProps) {
  const router = useRouter();
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>("clients");
  const [query, setQuery] = useState("");
  const [subStatusFilter, setSubStatusFilter] =
    useState<ClientSubStatus>("both");
  const [typeFilter, setTypeFilter] = useState<ClientType | "all">("all");
  const [rgpdFilter, setRgpdFilter] = useState<RgpdFilter>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [customFieldKey, setCustomFieldKey] = useState<string>("");
  const [customFieldValue, setCustomFieldValue] = useState<string>("");
  const [sortBy, setSortBy] = useState<SortOption>("date_desc");
  const [page, setPage] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDefaultStatus, setDrawerDefaultStatus] =
    useState<ClientStatus>("active");
  const [editingClient, setEditingClient] = useState<Client | null>(null);

  const [trashingClient, setTrashingClient] = useState<ClientWithCounts | null>(
    null
  );
  const [permanentDeletingClient, setPermanentDeletingClient] =
    useState<ClientWithCounts | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [conflictOpen, setConflictOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [customFieldsOpen, setCustomFieldsOpen] = useState(false);

  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState("");
  const [savingFilter, setSavingFilter] = useState(false);

  const { regularClients, potentialClients, trashedClients, allTags } =
    useMemo(() => {
      const regular: ClientWithCounts[] = [];
      const potential: ClientWithCounts[] = [];
      const trashed: ClientWithCounts[] = [];
      const tagSet = new Set<string>();

      for (const c of clients) {
        if (c.deleted_at) {
          trashed.push(c);
          continue;
        }
        for (const t of c.tags ?? []) {
          if (t) tagSet.add(t);
        }
        if (c.status === "potential") {
          potential.push(c);
        } else {
          regular.push(c);
        }
      }

      return {
        regularClients: regular,
        potentialClients: potential,
        trashedClients: trashed,
        allTags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, "es")),
      };
    }, [clients]);

  const hasActiveFilters =
    query.trim() !== "" ||
    (primaryTab === "clients" && subStatusFilter !== "both") ||
    typeFilter !== "all" ||
    rgpdFilter !== "all" ||
    tagFilter !== "all" ||
    (customFieldKey !== "" && customFieldValue.trim() !== "");

  const filtered = useMemo(() => {
    const baseList =
      primaryTab === "trash"
        ? trashedClients
        : primaryTab === "potential"
        ? potentialClients
        : regularClients;

    const q = normalizeSearchText(query);
    const qPhone = normalizePhone(query);

    const matching = baseList.filter((client) => {
      if (primaryTab === "clients") {
        if (subStatusFilter === "active" && client.status !== "active") {
          return false;
        }
        if (subStatusFilter === "inactive" && client.status !== "inactive") {
          return false;
        }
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
      if (
        tagFilter !== "all" &&
        !(client.tags ?? []).some(
          (t) => t.toLowerCase() === tagFilter.toLowerCase()
        )
      ) {
        return false;
      }

      if (customFieldKey && customFieldValue.trim() !== "") {
        const rawVal = client.custom_fields?.[customFieldKey];
        const normExpected = normalizeSearchText(customFieldValue);
        if (typeof rawVal === "boolean") {
          const boolStr = rawVal ? "si" : "no";
          if (boolStr !== normExpected) return false;
        } else {
          const normActual = normalizeSearchText(String(rawVal ?? ""));
          if (!normActual.includes(normExpected)) return false;
        }
      }

      if (!q) return true;

      const haystack = normalizeSearchText(
        `${client.full_name} ${client.tax_id} ${client.email} ${client.city} ${
          client.referral_source ?? ""
        } ${(client.tags ?? []).join(" ")}`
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
  }, [
    primaryTab,
    regularClients,
    potentialClients,
    trashedClients,
    query,
    subStatusFilter,
    typeFilter,
    rgpdFilter,
    tagFilter,
    customFieldKey,
    customFieldValue,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  function openNew(defaultStatus: ClientStatus) {
    setEditingClient(null);
    setDrawerDefaultStatus(defaultStatus);
    setDrawerOpen(true);
  }

  function openEdit(client: Client) {
    setEditingClient(client);
    setDrawerDefaultStatus(client.status);
    setDrawerOpen(true);
  }

  function resetFilters() {
    setQuery("");
    setSubStatusFilter("both");
    setTypeFilter("all");
    setRgpdFilter("all");
    setTagFilter("all");
    setCustomFieldKey("");
    setCustomFieldValue("");
    setPage(1);
  }

  function applySavedFilter(sf: ClientSavedFilter) {
    const p = sf.filter_payload ?? {};
    if (p.tab === "potential" || p.tab === "clients") {
      setPrimaryTab(p.tab);
    }
    setQuery(p.query ?? "");
    setSubStatusFilter(
      (p.statusFilter as ClientSubStatus | undefined) ?? "both"
    );
    setTypeFilter((p.typeFilter as ClientType | "all" | undefined) ?? "all");
    setRgpdFilter((p.rgpdFilter as RgpdFilter | undefined) ?? "all");
    setTagFilter(p.tagFilter ?? "all");
    setCustomFieldKey(p.customFieldKey ?? "");
    setCustomFieldValue(p.customFieldValue ?? "");
    setPage(1);
  }

  async function handleSaveCurrentFilter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!saveFilterName.trim()) return;
    setSavingFilter(true);
    setError(null);
    try {
      const res = await createClientSavedFilterAction(saveFilterName, {
        tab: primaryTab === "potential" ? "potential" : "clients",
        query,
        statusFilter: subStatusFilter,
        typeFilter,
        rgpdFilter,
        tagFilter,
        customFieldKey,
        customFieldValue,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo guardar el filtro.");
        return;
      }
      setSaveFilterName("");
      setSaveFilterOpen(false);
      router.refresh();
    } finally {
      setSavingFilter(false);
    }
  }

  async function handleDeleteSavedFilter(id: string) {
    await deleteClientSavedFilterAction(id);
    router.refresh();
  }

  async function handleConvertPotential(clientId: string) {
    setBusyId(clientId);
    setError(null);
    try {
      const res = await updateClientStatusAction(clientId, "active");
      if (!res.ok) {
        setError(res.error ?? "No se pudo pasar a cliente activo.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmTrash() {
    if (!trashingClient) return;
    setBusyId(trashingClient.id);
    setError(null);
    try {
      const res = await trashClientAction(trashingClient.id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar a la papelera.");
      } else {
        setTrashingClient(null);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(clientId: string) {
    setBusyId(clientId);
    setError(null);
    try {
      const res = await restoreClientAction(clientId);
      if (!res.ok) {
        setError(res.error ?? "No se pudo restaurar el cliente.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!permanentDeletingClient) return;
    setBusyId(permanentDeletingClient.id);
    setError(null);
    try {
      const res = await deleteClientAction(permanentDeletingClient.id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo eliminar definitivamente.");
      } else {
        setPermanentDeletingClient(null);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  function handleExportExcel() {
    const exportList =
      hasActiveFilters || primaryTab === "potential"
        ? filtered
        : [...regularClients, ...potentialClients];
    const csv = buildClientsExcelCsv(exportList, customFieldDefs);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`lexora-clientes-${today}.csv`, csv);
  }

  const selectedCustomDef = customFieldDefs.find(
    (f) => f.field_key === customFieldKey
  );

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 max-w-2xl space-y-1">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Clientes
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Fichas de clientes, consultas potenciales, etiquetas, campos del
              despacho y comprobación de conflictos.
            </p>
          </div>

          <div className="shrink-0">
            {primaryTab === "potential" ? (
              <button
                type="button"
                onClick={() => openNew("potential")}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nuevo cliente potencial</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openNew("active")}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Nuevo cliente</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <button
            type="button"
            onClick={() => setConflictOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Scale className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span className="truncate">Comprobar conflicto</span>
          </button>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
            <span className="truncate">Importar CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
            <span className="truncate">Exportar a Excel</span>
          </button>

          <button
            type="button"
            onClick={() => setCustomFieldsOpen(true)}
            title="Campos propios del despacho"
            className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
            <span className="truncate">Campos propios</span>
          </button>
        </div>
      </div>

      {/* Pestañas principales: Clientes / Clientes potenciales / Papelera */}
      <HorizontalTabStrip
        ariaLabel="Secciones de clientes"
        listClassName="gap-2 border-b border-[var(--dd-border)] pb-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === "clients"}
          onClick={() => {
            setPrimaryTab("clients");
            setPage(1);
          }}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-sm font-semibold transition-colors min-h-[38px] ${
            primaryTab === "clients"
              ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
              : "border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <span>Clientes</span>
          <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--dd-text-secondary)]">
            {regularClients.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === "potential"}
          onClick={() => {
            setPrimaryTab("potential");
            setPage(1);
          }}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-sm font-semibold transition-colors min-h-[38px] ${
            primaryTab === "potential"
              ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
              : "border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <span>Clientes potenciales</span>
          <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--dd-text-secondary)]">
            {potentialClients.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={primaryTab === "trash"}
          onClick={() => {
            setPrimaryTab("trash");
            setPage(1);
          }}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-sm font-semibold transition-colors min-h-[38px] ${
            primaryTab === "trash"
              ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
              : "border-transparent text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" />
          <span>Papelera (30 días)</span>
          {trashedClients.length > 0 && (
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-danger-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--dd-danger)]">
              {trashedClients.length}
            </span>
          )}
        </button>
      </HorizontalTabStrip>

      {/* Filtros guardados a 1 clic */}
      {savedFilters.length > 0 && primaryTab !== "trash" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--dd-text-muted)]">
            <Bookmark className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
            <span>Filtros guardados:</span>
          </span>
          {savedFilters.map((sf) => (
            <span
              key={sf.id}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1 text-xs font-medium text-[var(--dd-text-primary)]"
            >
              <button
                type="button"
                onClick={() => applySavedFilter(sf)}
                className="hover:text-[var(--dd-primary)] font-semibold"
              >
                {sf.name}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteSavedFilter(sf.id)}
                aria-label={`Eliminar filtro guardado ${sf.name}`}
                className="ml-0.5 rounded-full p-0.5 text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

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
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar por nombre, NIF, correo, teléfono, etiqueta o ciudad..."
              aria-label="Buscar clientes"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          {primaryTab === "clients" && (
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              {(
                [
                  ["both", "Todos"],
                  ["active", "Activos"],
                  ["inactive", "Inactivos"],
                ] as const
              ).map(([value, label]) => {
                const selected = subStatusFilter === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setSubStatusFilter(value);
                      setPage(1);
                    }}
                    className={`rounded-[var(--dd-radius-md)] border px-2.5 sm:px-3 py-1.5 text-center text-xs font-medium transition-colors min-h-[38px] ${
                      selected
                        ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                        : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                    }`}
                  >
                    {value === "both" ? (
                      <>
                        <span className="sm:hidden">Todos</span>
                        <span className="hidden sm:inline">Activos e inactivos</span>
                      </>
                    ) : (
                      label
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Fila de filtros de tipo, RGPD, etiquetas, campos propios y ordenación */}
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as ClientType | "all");
              setPage(1);
            }}
            aria-label="Filtrar por tipo de cliente"
            className="w-full min-w-0 sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="all">Tipo: Todos</option>
            <option value="individual">Solo particulares</option>
            <option value="company">Solo empresas</option>
          </select>

          <select
            value={rgpdFilter}
            onChange={(e) => {
              setRgpdFilter(e.target.value as RgpdFilter);
              setPage(1);
            }}
            aria-label="Filtrar por estado de RGPD"
            className="w-full min-w-0 sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="all">RGPD: Todos</option>
            <option value="signed">RGPD firmado</option>
            <option value="unsigned">RGPD pendiente</option>
          </select>

          <select
            value={tagFilter}
            onChange={(e) => {
              setTagFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filtrar por etiqueta"
            className="col-span-2 sm:col-span-1 w-full min-w-0 sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="all">Todas las etiquetas</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                Etiqueta: {t}
              </option>
            ))}
          </select>

          {customFieldDefs.length > 0 && (
            <div className="col-span-2 sm:col-span-1 flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
              <select
                value={customFieldKey}
                onChange={(e) => {
                  setCustomFieldKey(e.target.value);
                  setCustomFieldValue("");
                  setPage(1);
                }}
                aria-label="Filtrar por campo propio"
                className="w-full min-w-0 flex-1 sm:w-auto bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
              >
                <option value="">Campo propio: Todos</option>
                {customFieldDefs.map((f) => (
                  <option key={f.id} value={f.field_key}>
                    {f.label}
                  </option>
                ))}
              </select>

              {selectedCustomDef && (
                <>
                  <span className="text-[var(--dd-border-strong)]">·</span>
                  {selectedCustomDef.field_type === "boolean" ? (
                    <select
                      value={customFieldValue}
                      onChange={(e) => {
                        setCustomFieldValue(e.target.value);
                        setPage(1);
                      }}
                      className="bg-transparent py-1.5 text-xs font-semibold text-[var(--dd-primary)] focus:outline-none"
                    >
                      <option value="">Cualquiera</option>
                      <option value="si">Sí</option>
                      <option value="no">No</option>
                    </select>
                  ) : selectedCustomDef.field_type === "select" ? (
                    <select
                      value={customFieldValue}
                      onChange={(e) => {
                        setCustomFieldValue(e.target.value);
                        setPage(1);
                      }}
                      className="bg-transparent py-1.5 text-xs font-semibold text-[var(--dd-primary)] focus:outline-none"
                    >
                      <option value="">Cualquiera</option>
                      {selectedCustomDef.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={customFieldValue}
                      onChange={(e) => {
                        setCustomFieldValue(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Valor..."
                      className="w-24 bg-transparent py-1 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:outline-none"
                    />
                  )}
                </>
              )}
            </div>
          )}

          <div className="col-span-2 sm:col-span-1 flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <ArrowUpDown
              className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              aria-label="Ordenar clientes"
              className="w-full min-w-0 flex-1 sm:w-auto bg-transparent py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="date_desc">Fecha de alta (más recientes)</option>
              <option value="date_asc">Fecha de alta (más antiguos)</option>
              <option value="name_asc">Nombre (A - Z)</option>
              <option value="name_desc">Nombre (Z - A)</option>
              <option value="matters_desc">Expedientes (mayor a menor)</option>
              <option value="matters_asc">Expedientes (menor a mayor)</option>
            </select>
          </div>

          {hasActiveFilters && primaryTab !== "trash" && (
            <button
              type="button"
              onClick={() => setSaveFilterOpen((v) => !v)}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] transition-colors min-h-[40px]"
            >
              <BookmarkPlus className="h-3.5 w-3.5 shrink-0" />
              <span>Guardar filtro</span>
            </button>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex w-full sm:w-auto items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>

        {saveFilterOpen && (
          <form
            onSubmit={handleSaveCurrentFilter}
            className="flex flex-wrap items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface)] p-3"
          >
            <input
              type="text"
              required
              value={saveFilterName}
              onChange={(e) => setSaveFilterName(e.target.value)}
              placeholder="Nombre del filtro * (ej. Clientes VIP, Empresas sin RGPD...)"
              aria-label="Nombre del filtro"
              className="w-full min-w-0 sm:w-auto sm:min-w-[240px] flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={savingFilter || !saveFilterName.trim()}
              aria-busy={savingFilter}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
            >
              {savingFilter && <Loader2 className="h-3 w-3 animate-spin" />}
              <span>Guardar</span>
            </button>
            <button
              type="button"
              onClick={() => setSaveFilterOpen(false)}
              className="rounded-[var(--dd-radius-md)] px-2.5 py-1.5 text-xs text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
            >
              Cancelar
            </button>
          </form>
        )}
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
      {paginated.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {primaryTab === "trash"
                ? "La papelera de clientes está vacía"
                : primaryTab === "potential"
                ? hasActiveFilters
                  ? "Ningún cliente potencial coincide con este filtro"
                  : "Aún no tienes clientes potenciales en consulta"
                : clients.length === 0
                ? "Aún no tienes clientes registrados"
                : "No se encontraron clientes con ese filtro"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {primaryTab === "trash"
                ? "Los clientes eliminados permanecen aquí durante 30 días por si necesitas recuperarlos."
                : primaryTab === "potential"
                ? "Registra a quienes te consultan antes de contratar; al abrirles expediente o contratar pasan a Clientes."
                : "Prueba con otro criterio o limpia los filtros activos."}
            </p>
          </div>
          {primaryTab !== "trash" && !hasActiveFilters && (
            <button
              type="button"
              onClick={() =>
                openNew(primaryTab === "potential" ? "potential" : "active")
              }
              className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>
                {primaryTab === "potential"
                  ? "Nuevo cliente potencial"
                  : "Crear primer cliente"}
              </span>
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
                    {primaryTab === "potential" ? (
                      <th className="px-4 py-3">Cómo nos conoció</th>
                    ) : (
                      <th className="px-4 py-3">Expedientes</th>
                    )}
                    <th className="px-4 py-3">Alta</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--dd-border-subtle)]">
                  {paginated.map((client) => (
                    <tr
                      key={client.id}
                      className="transition-colors hover:bg-[var(--dd-surface-hover)]/60"
                    >
                      <td className="px-4 py-3.5">
                        <div className="space-y-1.5">
                          <Link
                            href={`/app/clientes/${client.id}`}
                            className="group flex items-center gap-3"
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
                              {client.client_type === "company" ? (
                                <Building2
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                              ) : (
                                <User className="h-4 w-4" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="font-semibold text-[var(--dd-text-primary)] group-hover:text-[var(--dd-primary)] transition-colors">
                                  {client.full_name}
                                </p>
                                {(client.unread_messages_count ?? 0) > 0 && (
                                  <span
                                    title="Mensajes nuevos en el portal"
                                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums"
                                  >
                                    <MessageSquare className="h-2.5 w-2.5 text-[var(--dd-primary)]" />
                                    {client.unread_messages_count}
                                  </span>
                                )}
                              </div>
                              <p className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
                                <span>
                                  {CLIENT_TYPE_LABELS[client.client_type]}
                                </span>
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
                                {client.portal_user_id &&
                                client.portal_enabled ? (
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

                          {(client.tags ?? []).length > 0 && (
                            <div className="flex flex-wrap gap-1 pl-11">
                              {(client.tags ?? []).map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => {
                                    setTagFilter(t);
                                    setPage(1);
                                  }}
                                  title={`Filtrar por etiqueta «${t}»`}
                                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-secondary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)]"
                                >
                                  <Tag className="h-2.5 w-2.5 text-[var(--dd-primary)]" />
                                  <span>{t}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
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
                            <span className="truncate max-w-[190px]">
                              {client.email}
                            </span>
                          </p>
                        )}
                        {!client.phone && !client.email && <span>—</span>}
                      </td>

                      {primaryTab === "potential" ? (
                        <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)]">
                          {client.referral_source || "—"}
                        </td>
                      ) : (
                        <td className="px-4 py-3.5 tabular-nums">
                          <Link
                            href={`/app/clientes/${client.id}`}
                            className="inline-flex items-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)]"
                          >
                            {client.matters_count}
                          </Link>
                        </td>
                      )}

                      <td className="px-4 py-3.5 text-xs text-[var(--dd-text-secondary)] tabular-nums whitespace-nowrap">
                        {formatShortDate(client.created_at)}
                      </td>

                      <td className="px-4 py-3.5">
                        {client.deleted_at ? (
                          <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-danger)]">
                            En papelera
                          </span>
                        ) : (
                          <ClientStatusBadge status={client.status} />
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right">
                        {primaryTab === "trash" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === client.id}
                              onClick={() => handleRestore(client.id)}
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)]"
                            >
                              <RotateCcw className="h-3 w-3 text-[var(--dd-primary)]" />
                              <span>Restaurar</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === client.id}
                              onClick={() => setPermanentDeletingClient(client)}
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-danger)]"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {client.status === "potential" && (
                              <button
                                type="button"
                                disabled={busyId === client.id}
                                onClick={() =>
                                  handleConvertPotential(client.id)
                                }
                                title="Convertir en cliente activo"
                                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--dd-success)] hover:opacity-90 mr-1"
                              >
                                <UserCheck className="h-3 w-3" />
                                <span>Pasar a activo</span>
                              </button>
                            )}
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
                              onClick={() => setTrashingClient(client)}
                              aria-label={`Enviar a papelera ${client.full_name}`}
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
          <div className="space-y-3 md:hidden">
            {paginated.map((client) => (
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
                    </p>
                  </Link>
                  <div className="shrink-0">
                    <ClientStatusBadge status={client.status} />
                  </div>
                </div>

                {(client.tags ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {(client.tags ?? []).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTagFilter(t)}
                        className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] text-[var(--dd-text-secondary)]"
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                )}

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
                  {primaryTab === "trash" ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRestore(client.id)}
                        className="font-semibold text-[var(--dd-primary)]"
                      >
                        Restaurar
                      </button>
                      <button
                        type="button"
                        onClick={() => setPermanentDeletingClient(client)}
                        className="font-semibold text-[var(--dd-danger)]"
                      >
                        Eliminar definitivo
                      </button>
                    </div>
                  ) : (
                    <>
                      <Link
                        href={`/app/clientes/${client.id}`}
                        className="font-semibold text-[var(--dd-primary)]"
                      >
                        Ver ficha ({client.matters_count} expedientes)
                      </Link>
                      <div className="flex items-center gap-1">
                        {client.status === "potential" && (
                          <button
                            type="button"
                            onClick={() => handleConvertPotential(client.id)}
                            className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--dd-success)]"
                          >
                            Pasar a activo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(client)}
                          aria-label={`Editar ${client.full_name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrashingClient(client)}
                          aria-label={`Enviar a papelera ${client.full_name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Paginación (50 por página) */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--dd-text-secondary)]">
              <span className="tabular-nums">
                Mostrando {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filtered.length)} de{" "}
                {filtered.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Anterior</span>
                </button>
                <span className="px-2 font-semibold tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 disabled:opacity-40"
                >
                  <span>Siguiente</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <ClientFormDrawer
        open={drawerOpen}
        client={editingClient}
        defaultStatus={drawerDefaultStatus}
        customFieldDefs={customFieldDefs}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => router.refresh()}
      />

      <ConflictCheckerModal
        open={conflictOpen}
        onClose={() => setConflictOpen(false)}
      />

      <ClientImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
      />

      <ClientCustomFieldsModal
        open={customFieldsOpen}
        onClose={() => setCustomFieldsOpen(false)}
        fields={customFieldDefs}
      />

      <ConfirmDialog
        open={Boolean(trashingClient)}
        title={`¿Enviar a ${trashingClient?.full_name ?? "este cliente"} a la papelera?`}
        description="Podrás restaurar su ficha desde la pestaña «Papelera (30 días)». Si solo ha dejado de trabajar con el despacho, basta con marcarlo como Inactivo."
        confirmLabel="Enviar a papelera"
        loading={Boolean(trashingClient && busyId === trashingClient.id)}
        onConfirm={handleConfirmTrash}
        onCancel={() => setTrashingClient(null)}
      />

      <ConfirmDialog
        open={Boolean(permanentDeletingClient)}
        title={`¿Eliminar definitivamente a ${permanentDeletingClient?.full_name ?? "este cliente"}?`}
        description="Se eliminarán de forma permanente el cliente y todos sus expedientes y mensajes asociados. Esta acción no se puede deshacer."
        confirmLabel="Eliminar definitivamente"
        loading={Boolean(
          permanentDeletingClient && busyId === permanentDeletingClient.id
        )}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setPermanentDeletingClient(null)}
      />
    </div>
  );
}
