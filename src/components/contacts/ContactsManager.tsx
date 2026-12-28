"use client";

import { useMemo, useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Contact2,
  Download,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { Contact, ContactType } from "@/types/database";
import {
  CONTACT_TYPE_LABELS,
  normalizePhone,
  normalizeSearchText,
} from "@/lib/crm/constants";
import {
  buildContactsExcelCsv,
  downloadCsvFile,
  mapCsvToContacts,
} from "@/lib/crm/csv";
import { Badge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { ContactFormDrawer } from "@/components/contacts/ContactFormDrawer";
import {
  deleteContactPermanentlyAction,
  importContactsBatchAction,
  restoreContactAction,
  trashContactAction,
} from "@/app/actions/contacts";

interface ContactsManagerProps {
  contacts: Contact[];
  initialQuery?: string;
  tableMissing?: boolean;
}

const CONTACT_TYPES = Object.keys(CONTACT_TYPE_LABELS) as ContactType[];

export function ContactsManager({
  contacts,
  initialQuery = "",
  tableMissing = false,
}: ContactsManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<"active" | "trash">("active");
  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState<ContactType | "all">("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [permanentDeleting, setPermanentDeleting] = useState<Contact | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { activeContacts, trashedContacts } = useMemo(() => {
    const act: Contact[] = [];
    const tr: Contact[] = [];
    for (const ct of contacts) {
      if (ct.deleted_at) tr.push(ct);
      else act.push(ct);
    }
    return { activeContacts: act, trashedContacts: tr };
  }, [contacts]);

  const filtered = useMemo(() => {
    const base = tab === "trash" ? trashedContacts : activeContacts;
    const q = normalizeSearchText(query);
    const qPhone = normalizePhone(query);

    return base.filter((ct) => {
      if (typeFilter !== "all" && ct.contact_type !== typeFilter) return false;
      if (!q) return true;

      const hay = normalizeSearchText(
        `${ct.full_name} ${ct.organization} ${ct.bar_number} ${ct.tax_id} ${ct.email} ${ct.city} ${ct.notes}`
      );
      if (hay.includes(q)) return true;
      if (qPhone.length >= 3 && normalizePhone(ct.phone).includes(qPhone)) {
        return true;
      }
      return false;
    });
  }, [tab, activeContacts, trashedContacts, query, typeFilter]);

  function handleExportExcel() {
    const list = typeFilter !== "all" || query.trim() ? filtered : activeContacts;
    const csv = buildContactsExcelCsv(list);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`lexora-contactos-${today}.csv`, csv);
  }

  async function handleImportCsv(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportBusy(true);
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const rows = mapCsvToContacts(text);
      if (rows.length === 0) {
        setError("No se encontraron contactos válidos en el CSV.");
        return;
      }
      const res = await importContactsBatchAction(rows);
      if (!res.ok || !res.data) {
        setError(res.error ?? "No se pudo importar el CSV.");
        return;
      }
      setNotice(
        `Importados ${res.data.imported} contacto(s) (${res.data.skippedDuplicates} duplicados omitidos).`
      );
      router.refresh();
    } finally {
      setImportBusy(false);
    }
  }

  async function handleTrash(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await trashContactAction(id);
      if (!res.ok) setError(res.error ?? "No se pudo enviar a la papelera.");
      else router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await restoreContactAction(id);
      if (!res.ok) setError(res.error ?? "No se pudo restaurar.");
      else router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!permanentDeleting) return;
    setBusyId(permanentDeleting.id);
    setError(null);
    try {
      const res = await deleteContactPermanentlyAction(permanentDeleting.id);
      if (!res.ok) setError(res.error ?? "No se pudo eliminar.");
      else {
        setPermanentDeleting(null);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  const toneForType = (t: ContactType) => {
    if (t === "procurador") return "primary" as const;
    if (t === "perito") return "info" as const;
    if (t === "abogado_contrario" || t === "parte_contraria")
      return "danger" as const;
    if (t === "juzgado") return "warning" as const;
    return "neutral" as const;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Contactos
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Procuradores, peritos, abogados contrarios, partes contrarias,
            juzgados y notarías con los que trabaja el despacho.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
          <label className="inline-flex flex-1 sm:flex-none cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]">
            {importBusy ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
            )}
            <span>Importar CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleImportCsv}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-secondary)]" />
            <span>Exportar a Excel</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setDrawerOpen(true);
            }}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Nuevo contacto</span>
          </button>
        </div>
      </div>

      {tableMissing && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-xs text-[var(--dd-text-primary)]">
          Para activar el directorio de Contactos en tu base de datos, ejecuta la
          migración{" "}
          <code className="font-mono font-semibold">
            supabase/migrations/005_clients_complete.sql
          </code>{" "}
          en Supabase → SQL Editor.
        </div>
      )}

      {/* Pestañas Contactos / Papelera */}
      <HorizontalTabStrip
        ariaLabel="Secciones de contactos"
        listClassName="gap-2 border-b border-[var(--dd-border)] pb-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "active"}
          onClick={() => setTab("active")}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-sm font-semibold min-h-[38px] ${
            tab === "active"
              ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
              : "border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          }`}
        >
          <span>Directorio</span>
          <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-xs tabular-nums">
            {activeContacts.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "trash"}
          onClick={() => setTab("trash")}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-sm font-semibold min-h-[38px] ${
            tab === "trash"
              ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
              : "border-transparent text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]"
          }`}
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" />
          <span>Papelera (30 días)</span>
          {trashedContacts.length > 0 && (
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-danger-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-xs tabular-nums text-[var(--dd-danger)]">
              {trashedContacts.length}
            </span>
          )}
        </button>
      </HorizontalTabStrip>

      {/* Buscador y filtro por tipo */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="relative w-full flex-1 lg:max-w-[440px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, despacho, colegiado, NIF, correo o teléfono..."
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as ContactType | "all")
            }
            aria-label="Filtrar por tipo de contacto"
            className="w-full flex-1 sm:w-auto sm:flex-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="all">Todos los tipos</option>
            {CONTACT_TYPES.map((t) => (
              <option key={t} value={t}>
                {CONTACT_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          {(query.trim() || typeFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setTypeFilter("all");
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-2.5 text-xs font-medium text-[var(--dd-success)]">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-2.5 text-xs text-[var(--dd-danger)]">
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <Contact2 className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {tab === "trash"
                ? "La papelera de contactos está vacía"
                : "No se encontraron contactos"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {tab === "trash"
                ? "Los contactos eliminados se conservan 30 días por si necesitas restaurarlos."
                : "Añade procuradores, peritos, juzgados o contrarios; también se enlazan al guardarlos en tus expedientes."}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((ct) => (
            <div
              key={ct.id}
              className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <Badge tone={toneForType(ct.contact_type)}>
                      {CONTACT_TYPE_LABELS[ct.contact_type]}
                    </Badge>
                    <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                      {ct.full_name}
                    </h2>
                  </div>

                  {tab === "active" ? (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(ct);
                          setDrawerOpen(true);
                        }}
                        aria-label={`Editar ${ct.full_name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === ct.id}
                        onClick={() => handleTrash(ct.id)}
                        aria-label={`Enviar a papelera ${ct.full_name}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === ct.id}
                        onClick={() => handleRestore(ct.id)}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-1 text-xs font-semibold text-[var(--dd-primary)]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPermanentDeleting(ct)}
                        className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-2 py-1 text-xs font-semibold text-[var(--dd-danger)]"
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </div>

                <ul className="space-y-1 text-xs text-[var(--dd-text-secondary)]">
                  {ct.organization && (
                    <li className="flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
                      <span className="truncate">{ct.organization}</span>
                    </li>
                  )}
                  {(ct.bar_number || ct.tax_id) && (
                    <li className="font-mono text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                      {[
                        ct.bar_number ? `Col. ${ct.bar_number}` : "",
                        ct.tax_id ? `NIF ${ct.tax_id}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </li>
                  )}
                  {ct.phone && (
                    <li className="flex items-center gap-1.5 tabular-nums">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
                      <span>{ct.phone}</span>
                    </li>
                  )}
                  {ct.email && (
                    <li className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
                      <span className="truncate">{ct.email}</span>
                    </li>
                  )}
                  {ct.city && (
                    <li className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
                      <span>{ct.city}</span>
                    </li>
                  )}
                </ul>

                {ct.notes && (
                  <p className="border-t border-[var(--dd-border-subtle)] pt-2 text-xs text-[var(--dd-text-muted)] line-clamp-2">
                    {ct.notes}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ContactFormDrawer
        open={drawerOpen}
        contact={editing}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => router.refresh()}
      />

      <ConfirmDialog
        open={Boolean(permanentDeleting)}
        title={`¿Eliminar definitivamente a ${permanentDeleting?.full_name ?? "este contacto"}?`}
        description="Esta acción no se puede deshacer."
        confirmLabel="Eliminar definitivamente"
        loading={Boolean(
          permanentDeleting && busyId === permanentDeleting.id
        )}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPermanentDeleting(null)}
      />
    </div>
  );
}
