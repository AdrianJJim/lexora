"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowUpDown,
  Eye,
  FileSearch,
  FileText,
  Folder,
  HardDrive,
  Loader2,
  Lock,
  RotateCcw,
  ScanLine,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  DocumentCategory,
  DocumentRecord,
  DocumentSortOption,
  Profile,
} from "@/types/database";
import {
  DOCUMENT_CATEGORY_LABELS,
  FIRM_STORAGE_QUOTA_BYTES,
  formatBytes,
  formatShortDate,
  normalizeSearchText,
} from "@/lib/crm/constants";
import {
  buildHighlightedSnippet,
  matchesDocumentQuery,
  parseAdvancedDocumentQuery,
} from "@/lib/documents/search";
import { Badge, DocumentCategoryBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import {
  DocumentUploadModal,
  type SimpleClientOption,
  type SimpleMatterOption,
} from "@/components/documents/DocumentUploadModal";
import {
  deleteDocumentPermanentlyAction,
  emptyDocumentTrashAction,
  restoreDocumentAction,
  trashDocumentAction,
} from "@/app/actions/documents";

export interface DocumentListItem extends DocumentRecord {
  client_name?: string;
  matter_ref?: string;
  matter_title?: string;
}

interface DocumentsManagerProps {
  documents: DocumentListItem[];
  clients: SimpleClientOption[];
  matters: SimpleMatterOption[];
  firmProfile?: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
  defaultSort?: DocumentSortOption;
}

export function DocumentsManager({
  documents,
  clients,
  matters,
  firmProfile = null,
  defaultSort = "date_desc",
}: DocumentsManagerProps) {
  const router = useRouter();
  const [primaryTab, setPrimaryTab] = useState<"active" | "trash">("active");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    DocumentCategory | "all"
  >("all");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [matterFilter, setMatterFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<DocumentSortOption>(defaultSort);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [trashingDoc, setTrashingDoc] = useState<DocumentListItem | null>(null);
  const [permanentDeletingDoc, setPermanentDeletingDoc] =
    useState<DocumentListItem | null>(null);
  const [emptyTrashOpen, setEmptyTrashOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState(false);

  const { activeDocs, trashedDocs, totalStorageBytes } = useMemo(() => {
    const active: DocumentListItem[] = [];
    const trashed: DocumentListItem[] = [];
    let bytes = 0;
    for (const doc of documents) {
      // Mientras está en la papelera sigue ocupando espacio
      bytes += doc.size_bytes || 0;
      if (doc.deleted_at) trashed.push(doc);
      else active.push(doc);
    }
    return {
      activeDocs: active,
      trashedDocs: trashed,
      totalStorageBytes: bytes,
    };
  }, [documents]);

  const storagePercent = Math.min(
    100,
    Math.round((totalStorageBytes / FIRM_STORAGE_QUOTA_BYTES) * 1000) / 10
  );

  const parsedQuery = useMemo(
    () => parseAdvancedDocumentQuery(query),
    [query]
  );

  const hasActiveFilters =
    query.trim() !== "" ||
    categoryFilter !== "all" ||
    clientFilter !== "all" ||
    matterFilter !== "all";

  const filtered = useMemo(() => {
    const base = primaryTab === "trash" ? trashedDocs : activeDocs;

    const matches = base.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) {
        return false;
      }
      if (clientFilter !== "all" && (doc.client_id ?? "") !== clientFilter) {
        return false;
      }
      if (matterFilter !== "all" && (doc.matter_id ?? "") !== matterFilter) {
        return false;
      }

      if (!query.trim()) return true;

      // Regla de Despachator: en la papelera solo se busca por nombre
      if (primaryTab === "trash") {
        return normalizeSearchText(doc.name).includes(
          normalizeSearchText(query)
        );
      }

      const hay = `${doc.name} ${doc.client_name ?? ""} ${
        doc.matter_ref ?? ""
      } ${doc.matter_title ?? ""} ${doc.folder ?? ""} ${
        doc.extracted_text ?? ""
      }`;
      return matchesDocumentQuery(hay, parsedQuery);
    });

    return [...matches].sort((a, b) => {
      if (sortBy === "name_asc") {
        return a.name.localeCompare(b.name, "es", { sensitivity: "base" });
      }
      const dateA = new Date(
        a.original_modified_at || a.created_at
      ).getTime();
      const dateB = new Date(
        b.original_modified_at || b.created_at
      ).getTime();
      return sortBy === "date_asc" ? dateA - dateB : dateB - dateA;
    });
  }, [
    primaryTab,
    activeDocs,
    trashedDocs,
    query,
    parsedQuery,
    categoryFilter,
    clientFilter,
    matterFilter,
    sortBy,
  ]);

  function resetFilters() {
    setQuery("");
    setCategoryFilter("all");
    setClientFilter("all");
    setMatterFilter("all");
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleDownloadSelectedZip() {
    if (selectedIds.length === 0) return;
    setZipBusy(true);
    setActionError(null);
    try {
      const res = await fetch("/api/documents/zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentIds: selectedIds,
          archiveName: `lexora-documentos-${new Date().toISOString().slice(0, 10)}`,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setActionError(data.error ?? "No se pudo generar el ZIP.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lexora-documentos-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setSelectedIds([]);
    } catch {
      setActionError("Error de conexión al generar el archivo ZIP.");
    } finally {
      setZipBusy(false);
    }
  }

  async function handleConfirmTrashDoc() {
    if (!trashingDoc) return;
    setBusyId(trashingDoc.id);
    setActionError(null);
    try {
      const res = await trashDocumentAction(trashingDoc.id, trashingDoc.matter_id);
      if (!res.ok) {
        setActionError(res.error ?? "No se pudo enviar a la papelera.");
        return;
      }
      setSelectedIds((prev) => prev.filter((id) => id !== trashingDoc.id));
      setTrashingDoc(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestoreDoc(doc: DocumentListItem) {
    setBusyId(doc.id);
    setActionError(null);
    try {
      const res = await restoreDocumentAction(doc.id, doc.matter_id);
      if (!res.ok) {
        setActionError(res.error ?? "No se pudo recuperar el documento.");
        return;
      }
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmPermanentDelete() {
    if (!permanentDeletingDoc) return;
    setBusyId(permanentDeletingDoc.id);
    setActionError(null);
    try {
      const res = await deleteDocumentPermanentlyAction(
        permanentDeletingDoc.id,
        permanentDeletingDoc.matter_id
      );
      if (!res.ok) {
        setActionError(res.error ?? "No se pudo eliminar definitivamente.");
        return;
      }
      setPermanentDeletingDoc(null);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmEmptyTrash() {
    setBusyId("empty-trash");
    setActionError(null);
    try {
      const res = await emptyDocumentTrashAction();
      if (!res.ok) {
        setActionError(res.error ?? "No se pudo vaciar la papelera.");
        return;
      }
      setEmptyTrashOpen(false);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera + cuota de almacenamiento (10 GB) */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Documentos
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--dd-text-secondary)]">
            <span>
              Archivo del despacho con búsqueda dentro del texto, vista previa y
              carpetas por expediente.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--dd-text-muted)] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
              <span>
                {formatBytes(totalStorageBytes)} de 10 GB ({storagePercent}%) ·{" "}
                {activeDocs.length} activos
                {trashedDocs.length > 0
                  ? `, ${trashedDocs.length} en papelera`
                  : ""}
              </span>
            </span>
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-[var(--dd-surface-raised)] border border-[var(--dd-border-subtle)]">
              <div
                className="h-full bg-[var(--dd-primary)]"
                style={{ width: `${Math.max(1, storagePercent)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          <Link
            href="/app/revisor"
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[42px]"
          >
            <FileSearch className="h-4 w-4 shrink-0" />
            <span>Revisar escrito con IA</span>
          </Link>

          <Link
            href="/app/escaner"
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            <ScanLine className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
            <span>Escáner</span>
          </Link>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Subir documento</span>
          </button>
        </div>
      </div>

      {/* Pestañas: Archivo / Papelera (30 días) */}
      <div className="flex flex-col gap-2 border-b border-[var(--dd-border)] sm:flex-row sm:items-center sm:justify-between">
        <HorizontalTabStrip
          ariaLabel="Secciones de documentos"
          className="flex-1"
          listClassName="gap-1"
          indicatorClassName="mb-1.5 mt-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={primaryTab === "active"}
            onClick={() => {
              setPrimaryTab("active");
              setSelectedIds([]);
            }}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              primaryTab === "active"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <span>Todos los documentos</span>
            <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
              {activeDocs.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={primaryTab === "trash"}
            onClick={() => {
              setPrimaryTab("trash");
              setSelectedIds([]);
            }}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
              primaryTab === "trash"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            <span>Papelera (30 días)</span>
            <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
              {trashedDocs.length}
            </span>
          </button>
        </HorizontalTabStrip>

        {primaryTab === "trash" && trashedDocs.length > 0 && (
          <button
            type="button"
            onClick={() => setEmptyTrashOpen(true)}
            className="mb-1.5 inline-flex shrink-0 self-start sm:self-auto items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-danger)] hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Vaciar papelera</span>
          </button>
        )}
      </div>

      {/* Buscador avanzado y filtros */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="relative max-w-[600px]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                primaryTab === "trash"
                  ? "En la papelera se busca solo por nombre del archivo..."
                  : 'Buscar en el nombre y el texto (admite "frase exacta", OR, -excluir)...'
              }
              aria-label="Buscar en el nombre y el texto"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
          {primaryTab === "active" && (
            <p className="text-[11px] text-[var(--dd-text-muted)]">
              Sin tildes ni plurales obligatorios · Operadores:{" "}
              <code className="rounded bg-[var(--dd-surface-raised)] px-1">
                &quot;frase exacta&quot;
              </code>{" "}
              ·{" "}
              <code className="rounded bg-[var(--dd-surface-raised)] px-1">
                OR
              </code>{" "}
              ·{" "}
              <code className="rounded bg-[var(--dd-surface-raised)] px-1">
                -excluir
              </code>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Cliente:
            </span>
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              aria-label="Filtrar por cliente"
              className="w-full min-w-0 flex-1 sm:max-w-[190px] bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todos</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Exp.:
            </span>
            <select
              value={matterFilter}
              onChange={(e) => setMatterFilter(e.target.value)}
              aria-label="Filtrar por expediente"
              className="w-full min-w-0 flex-1 sm:max-w-[210px] bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todos</option>
              {matters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.reference_number} · {m.title}
                </option>
              ))}
            </select>
          </label>

          <label className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Tipo:
            </span>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as DocumentCategory | "all")
              }
              aria-label="Filtrar por categoría"
              className="w-full min-w-0 flex-1 bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todas</option>
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex w-full min-w-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto min-h-[40px]">
            <ArrowUpDown
              className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]"
              aria-hidden="true"
            />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DocumentSortOption)}
              aria-label="Ordenar documentos"
              className="w-full min-w-0 flex-1 bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="date_desc">Más recientes</option>
              <option value="date_asc">Más antiguos</option>
              <option value="name_asc">Nombre (A - Z)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="col-span-2 sm:col-span-1 inline-flex w-full sm:w-auto items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Quitar filtros</span>
            </button>
          )}
        </div>
      </div>

      {/* Avisos */}
      {duplicateNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-2.5 text-xs text-[var(--dd-warning)]"
        >
          <span>
            Aviso: ese mismo archivo ya existía en el archivo del despacho
            (marcado con «Ya estaba subido»).
          </span>
          <button
            type="button"
            onClick={() => setDuplicateNotice(false)}
            aria-label="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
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

      {primaryTab === "trash" && trashedDocs.length > 0 && (
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-2.5 text-xs text-[var(--dd-warning)]">
          Los archivos borrados uno a uno permanecen 30 días en la papelera (y
          siguen contando en la cuota de 10 GB) hasta que los recuperes o vacíes
          la papelera.
        </div>
      )}

      {/* Barra de selección múltiple (Descargar en ZIP) */}
      {primaryTab === "active" && selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-4 py-2.5 text-xs">
          <span className="font-semibold text-[var(--dd-text-primary)]">
            {selectedIds.length}{" "}
            {selectedIds.length === 1
              ? "archivo seleccionado"
              : "archivos seleccionados"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={zipBusy}
              onClick={handleDownloadSelectedZip}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 font-semibold text-[var(--dd-text-on-primary)]"
            >
              {zipBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              <span>Descargar en ZIP</span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {primaryTab === "trash"
                ? "La papelera de documentos está vacía"
                : activeDocs.length === 0
                ? "Todavía no hay documentos archivados"
                : "No hay documentos que coincidan con la búsqueda"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {primaryTab === "trash"
                ? "Cuando borres un archivo individual podrás recuperarlo aquí durante 30 días."
                : activeDocs.length === 0
                ? "Sube PDF, Word, fotos o correos .eml y encuéntralos buscando dentro de su texto."
                : "Prueba con otra palabra clave, operadores OR / -excluir o quita filtros."}
            </p>
          </div>
          {primaryTab === "active" && activeDocs.length === 0 && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Subir primer documento</span>
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
          <div className="divide-y divide-[var(--dd-border-subtle)]">
            {filtered.map((doc) => {
              const snippetSegments =
                primaryTab === "active" && parsedQuery.raw.length > 0
                  ? buildHighlightedSnippet(
                      doc.extracted_text || "",
                      parsedQuery
                    )
                  : [];

              const matterDocsHref = doc.matter_id
                ? `/app/expedientes/${doc.matter_id}?tab=documentos${
                    doc.folder_id
                      ? `&folder=${encodeURIComponent(doc.folder_id)}`
                      : ""
                  }`
                : null;

              return (
                <div
                  key={doc.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--dd-surface-hover)]/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {primaryTab === "active" && (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(doc.id)}
                        onChange={() => toggleSelect(doc.id)}
                        aria-label={`Seleccionar ${doc.name}`}
                        className="mt-1 h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {(doc.mime_type === "application/pdf" ||
                          doc.mime_type ===
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                          doc.name.toLowerCase().endsWith(".pdf") ||
                          doc.name.toLowerCase().endsWith(".docx")) && (
                          <Link
                            href={`/app/revisor?documentId=${encodeURIComponent(
                              doc.id
                            )}${
                              doc.matter_id
                                ? `&matterId=${encodeURIComponent(doc.matter_id)}`
                                : ""
                            }`}
                            title={
                              doc.matter_id
                                ? "Revisar escrito con IA usando el contexto del expediente"
                                : "Iniciar revisión individual con IA"
                            }
                            className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[34px]"
                          >
                            <FileSearch className="h-3.5 w-3.5" />
                            <span>Revisar con IA</span>
                          </Link>
                        )}

                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="text-left text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] transition-colors truncate max-w-full"
                        >
                          {doc.name}
                        </button>
                        <DocumentCategoryBadge category={doc.category} />
                        {doc.is_duplicate && (
                          <Badge tone="warning">Ya estaba subido</Badge>
                        )}
                        {doc.extracted_text.length > 0 && (
                          <span className="text-[11px] text-[var(--dd-success)]">
                            · Texto indexado
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)]">
                        <span className="tabular-nums">
                          {formatShortDate(
                            doc.original_modified_at || doc.created_at
                          )}
                        </span>
                        <span className="tabular-nums">
                          {formatBytes(doc.size_bytes)}
                        </span>
                        {matterDocsHref && doc.matter_ref && (
                          <Link
                            href={matterDocsHref}
                            className="inline-flex items-center gap-1 text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                          >
                            <span className="font-mono font-semibold text-[var(--dd-primary)]">
                              {doc.matter_ref}
                            </span>
                            {doc.matter_title ? (
                              <span>· {doc.matter_title}</span>
                            ) : null}
                            {doc.folder && (
                              <span className="inline-flex items-center gap-1 text-[var(--dd-text-muted)]">
                                <Folder className="h-3 w-3" />
                                {doc.folder}
                              </span>
                            )}
                          </Link>
                        )}
                        {doc.client_id && doc.client_name && (
                          <Link
                            href={`/app/clientes/${doc.client_id}`}
                            className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                          >
                            {doc.client_name}
                          </Link>
                        )}
                      </div>

                      {snippetSegments.length > 0 && (
                        <p className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 px-2.5 py-1.5 text-xs text-[var(--dd-text-secondary)]">
                          {snippetSegments.map((seg, i) =>
                            seg.highlight ? (
                              <mark
                                key={i}
                                className="rounded bg-[var(--dd-primary)]/30 px-0.5 font-semibold text-[var(--dd-text-primary)]"
                              >
                                {seg.text}
                              </mark>
                            ) : (
                              <span key={i}>{seg.text}</span>
                            )
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {primaryTab === "trash" ? (
                      <>
                        <button
                          type="button"
                          disabled={busyId === doc.id}
                          onClick={() => handleRestoreDoc(doc)}
                          className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-success)] hover:bg-[var(--dd-success)] hover:text-white min-h-[34px]"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Recuperar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPermanentDeletingDoc(doc)}
                          aria-label={`Borrar definitivamente ${doc.name}`}
                          className="rounded-[var(--dd-radius-md)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    ) : (
                      <>
                        {/* En la lista general se muestra la etiqueta Interno / Compartido (se cambia en el explorador del expediente) */}
                        {matterDocsHref ? (
                          <Link
                            href={matterDocsHref}
                            title="Abrir en el explorador del expediente para cambiar visibilidad"
                            className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                              doc.shared_with_client
                                ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]"
                            }`}
                          >
                            {doc.shared_with_client ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Compartido</span>
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>Interno</span>
                              </>
                            )}
                          </Link>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                              doc.shared_with_client
                                ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]"
                            }`}
                          >
                            {doc.shared_with_client ? (
                              <>
                                <Eye className="h-3.5 w-3.5" />
                                <span>Compartido</span>
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>Interno</span>
                              </>
                            )}
                          </span>
                        )}

                        {(doc.mime_type === "application/pdf" ||
                          doc.mime_type ===
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                          doc.name.toLowerCase().endsWith(".pdf") ||
                          doc.name.toLowerCase().endsWith(".docx")) && (
                          <Link
                            href={`/app/revisor?documentId=${encodeURIComponent(
                              doc.id
                            )}${
                              doc.matter_id
                                ? `&matterId=${encodeURIComponent(doc.matter_id)}`
                                : ""
                            }`}
                            title={
                              doc.matter_id
                                ? "Revisar escrito con IA usando el contexto del expediente"
                                : "Iniciar revisión individual con IA"
                            }
                            className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[34px]"
                          >
                            <FileSearch className="h-3.5 w-3.5" />
                            <span>Revisar con IA</span>
                          </Link>
                        )}

                        <button
                          type="button"
                          onClick={() => setViewingDoc(doc)}
                          className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
                        >
                          <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                          <span>Abrir</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === doc.id}
                          onClick={() => setTrashingDoc(doc)}
                          title="Borrar documento (enviar a la papelera)"
                          aria-label={`Borrar ${doc.name}`}
                          className="rounded-[var(--dd-radius-md)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(info) => {
          if (info?.isDuplicate) setDuplicateNotice(true);
          router.refresh();
        }}
        clients={clients}
        matters={matters}
      />

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        firmProfile={firmProfile}
      />

      <ConfirmDialog
        open={Boolean(trashingDoc)}
        title={`¿Seguro que quieres borrar "${trashingDoc?.name ?? ""}"?`}
        description="El documento se enviará a la papelera durante 30 días. Podrás recuperarlo desde la pestaña Papelera antes de que se elimine definitivamente."
        confirmLabel="Sí, borrar documento"
        loadingLabel="Borrando..."
        loading={Boolean(trashingDoc && busyId === trashingDoc.id)}
        onConfirm={handleConfirmTrashDoc}
        onCancel={() => {
          if (!busyId) setTrashingDoc(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(permanentDeletingDoc)}
        title={`¿Borrar definitivamente "${permanentDeletingDoc?.name ?? ""}"?`}
        description="El archivo se eliminará permanentemente del almacenamiento del despacho y no podrá recuperarse."
        confirmLabel="Sí, borrar definitivamente"
        loading={Boolean(busyId)}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setPermanentDeletingDoc(null)}
      />

      <ConfirmDialog
        open={emptyTrashOpen}
        title={`¿Vaciar la papelera (${trashedDocs.length} archivos)?`}
        description="Todos los documentos en la papelera se borrarán de forma permanente y liberarán su espacio."
        confirmLabel="Vaciar papelera"
        loading={busyId === "empty-trash"}
        onConfirm={handleConfirmEmptyTrash}
        onCancel={() => setEmptyTrashOpen(false)}
      />
    </div>
  );
}
