"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  ChevronRight,
  Download,
  Eye,
  FileSearch,
  Folder,
  FolderInput,
  FolderPlus,
  LayoutGrid,
  Loader2,
  Lock,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  DocumentFolder,
  DocumentRecord,
  DocumentSortOption,
  FolderStructureMode,
} from "@/types/database";
import { formatBytes, formatShortDate } from "@/lib/crm/constants";
import {
  buildHighlightedSnippet,
  collectDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderDepth,
  getFolderPathString,
  matchesDocumentQuery,
  MAX_FOLDER_DEPTH,
  parseAdvancedDocumentQuery,
} from "@/lib/documents/search";
import { Badge, DocumentCategoryBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  applyMatterFolderStructureAction,
  createDocumentFolderAction,
  deleteDocumentFolderAction,
  moveDocumentFolderAction,
  moveDocumentsToFolderAction,
  renameDocumentFolderAction,
  trashDocumentAction,
} from "@/app/actions/documents";

interface MatterDocumentsExplorerProps {
  matterId: string;
  matterRef: string;
  documents: DocumentRecord[];
  folders: DocumentFolder[];
  initialFolderId?: string | null;
  defaultSort?: DocumentSortOption;
  onOpenUpload: (opts: { folderId: string | null; folderLabel: string }) => void;
  onOpenViewer: (doc: DocumentRecord) => void;
  onToggleShare: (doc: DocumentRecord) => Promise<void>;
  togglingPortalKey: string | null;
}

export function MatterDocumentsExplorer({
  matterId,
  matterRef,
  documents,
  folders,
  initialFolderId = null,
  defaultSort = "date_desc",
  onOpenUpload,
  onOpenViewer,
  onToggleShare,
  togglingPortalKey,
}: MatterDocumentsExplorerProps) {
  const router = useRouter();
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(
    initialFolderId && folders.some((f) => f.id === initialFolderId)
      ? initialFolderId
      : null
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<DocumentSortOption>(defaultSort);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [dragDocId, setDragDocId] = useState<string | null>(null);
  const [dragOverFolderKey, setDragOverFolderKey] = useState<string | null>(
    null
  );

  // Crear carpeta
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [trashingDoc, setTrashingDoc] = useState<DocumentRecord | null>(null);
  const [trashingBusy, setTrashingBusy] = useState(false);

  // Renombrar / Mover carpeta
  const [renamingFolder, setRenamingFolder] = useState<DocumentFolder | null>(
    null
  );
  const [renameText, setRenameText] = useState("");
  const [movingFolder, setMovingFolder] = useState<DocumentFolder | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] = useState<string>("");

  // Mover documentos seleccionados («Mover a…»)
  const [bulkMoveTarget, setBulkMoveTarget] = useState<string>("");
  const [movingDocs, setMovingDocs] = useState(false);

  // Aplicar estructura
  const [structureMenuOpen, setStructureMenuOpen] = useState(false);
  const [applyingStructure, setApplyingStructure] = useState(false);

  // ZIP download
  const [zipBusy, setZipBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const activeDocs = useMemo(
    () => documents.filter((d) => !d.deleted_at),
    [documents]
  );

  const breadcrumb = useMemo(
    () => getFolderBreadcrumb(currentFolderId, folders),
    [currentFolderId, folders]
  );

  const currentDepth = useMemo(
    () => getFolderDepth(currentFolderId, folders),
    [currentFolderId, folders]
  );

  const parsedQuery = useMemo(
    () => parseAdvancedDocumentQuery(searchQuery),
    [searchQuery]
  );
  const isSearching = parsedQuery.raw.length > 0;

  const childFolders = useMemo(
    () =>
      folders
        .filter((f) => (f.parent_id ?? null) === currentFolderId)
        .sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true })),
    [folders, currentFolderId]
  );

  const folderDocCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const f of folders) {
      const ids = collectDescendantFolderIds(f.id, folders);
      const count = activeDocs.filter(
        (d) => d.folder_id && ids.has(d.folder_id)
      ).length;
      map.set(f.id, count);
    }
    return map;
  }, [folders, activeDocs]);

  const visibleDocs = useMemo(() => {
    const source = isSearching
      ? activeDocs.filter((d) =>
          matchesDocumentQuery(
            `${d.name} ${d.folder ?? ""} ${d.extracted_text ?? ""}`,
            parsedQuery
          )
        )
      : activeDocs.filter((d) => (d.folder_id ?? null) === currentFolderId);

    return [...source].sort((a, b) => {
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
  }, [activeDocs, currentFolderId, isSearching, parsedQuery, sortBy]);

  const allFolderOptions = useMemo(() => {
    return folders
      .map((f) => ({
        id: f.id,
        path: getFolderPathString(f.id, folders) || f.name,
      }))
      .sort((a, b) => a.path.localeCompare(b.path, "es", { numeric: true }));
  }, [folders]);

  function toggleDocSelection(docId: string) {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
    );
  }

  async function triggerZipDownload(opts: {
    folderId?: string | null;
    documentIds?: string[];
    archiveName: string;
    busyKey: string;
  }) {
    setZipBusy(opts.busyKey);
    setError(null);
    try {
      const res = await fetch("/api/documents/zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          matterId,
          folderId: opts.folderId ?? null,
          documentIds: opts.documentIds,
          archiveName: opts.archiveName,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? "No se pudo generar el archivo ZIP.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${opts.archiveName}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError("Error de conexión al preparar el archivo ZIP.");
    } finally {
      setZipBusy(null);
    }
  }

  async function handleCreateFolder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    setFolderBusy(true);
    setError(null);
    try {
      const res = await createDocumentFolderAction(
        matterId,
        newFolderName.trim(),
        currentFolderId
      );
      if (!res.ok) {
        setError(res.error ?? "No se pudo crear la carpeta.");
        return;
      }
      setNewFolderName("");
      setCreatingFolder(false);
      router.refresh();
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleRenameFolder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!renamingFolder || !renameText.trim()) return;
    setFolderBusy(true);
    setError(null);
    try {
      const res = await renameDocumentFolderAction(
        renamingFolder.id,
        renameText.trim(),
        matterId
      );
      if (!res.ok) {
        setError(res.error ?? "No se pudo renombrar la carpeta.");
        return;
      }
      setRenamingFolder(null);
      router.refresh();
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleMoveFolderConfirm() {
    if (!movingFolder) return;
    setFolderBusy(true);
    setError(null);
    try {
      const res = await moveDocumentFolderAction(
        movingFolder.id,
        moveFolderTarget || null,
        matterId
      );
      if (!res.ok) {
        setError(res.error ?? "No se pudo mover la carpeta.");
        return;
      }
      setMovingFolder(null);
      router.refresh();
    } finally {
      setFolderBusy(false);
    }
  }

  async function handleRemoveFolder(folder: DocumentFolder) {
    setError(null);
    const res = await deleteDocumentFolderAction(folder.id, matterId);
    if (!res.ok) {
      setError(res.error ?? "No se pudo quitar la carpeta.");
      return;
    }
    if (currentFolderId === folder.id) {
      setCurrentFolderId(folder.parent_id ?? null);
    }
    setInfoMsg(
      `Carpeta «${folder.name}» retirada. Sus documentos han subido al nivel superior.`
    );
    router.refresh();
  }

  async function handleMoveDocs(
    docIds: string[],
    targetFolderId: string | null
  ) {
    setMovingDocs(true);
    setError(null);
    try {
      const res = await moveDocumentsToFolderAction(
        docIds,
        matterId,
        targetFolderId
      );
      if (!res.ok) {
        setError(res.error ?? "No se pudieron mover los documentos.");
        return;
      }
      setSelectedDocIds([]);
      setBulkMoveTarget("");
      router.refresh();
    } finally {
      setMovingDocs(false);
    }
  }

  async function handleApplyStructure(mode: FolderStructureMode) {
    setApplyingStructure(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await applyMatterFolderStructureAction(matterId, mode);
      if (!res.ok) {
        setError(res.error ?? "No se pudo aplicar la estructura.");
        return;
      }
      setStructureMenuOpen(false);
      if (mode === "numbered") {
        setInfoMsg(
          res.data?.created
            ? `Se crearon ${res.data.created} carpetas numeradas estándar.`
            : "Las carpetas numeradas estándar ya existían en este expediente."
        );
      } else {
        setInfoMsg(
          res.data?.removed
            ? `Se retiraron ${res.data.removed} carpeta(s) numerada(s) vacía(s).`
            : "Modo «Respetar mis carpetas» activo (no había carpetas numeradas vacías)."
        );
      }
      router.refresh();
    } finally {
      setApplyingStructure(false);
    }
  }

  async function handleConfirmTrashDoc() {
    if (!trashingDoc) return;
    setTrashingBusy(true);
    setError(null);
    try {
      const res = await trashDocumentAction(trashingDoc.id, matterId);
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar a la papelera.");
        return;
      }
      setSelectedDocIds((prev) => prev.filter((id) => id !== trashingDoc.id));
      setTrashingDoc(null);
      router.refresh();
    } finally {
      setTrashingBusy(false);
    }
  }

  const currentFolderLabel = currentFolderId
    ? getFolderPathString(currentFolderId, folders) || "General"
    : "General";
  const parentOfCurrent =
    breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1].parent_id : null;
  const safeMatterSlug = matterRef.replace(/[^a-zA-Z0-9_-]+/g, "-");

  return (
    <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
      {/* Cabecera de acciones */}
      <div className="space-y-3 border-b border-[var(--dd-border-subtle)] px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Documentos y carpetas del expediente
            </h2>
            <p className="text-xs text-[var(--dd-text-muted)]">
              Organiza en subcarpetas (hasta 8 niveles), arrastra archivos a una
              carpeta o descarga en ZIP.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenUpload({
                folderId: currentFolderId,
                folderLabel: currentFolderLabel,
              })
            }
            className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            <span>Subir aquí</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/app/revisor?matterId=${encodeURIComponent(matterId)}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[34px]"
          >
            <FileSearch className="h-3.5 w-3.5 shrink-0" />
            <span>Revisar escrito con IA</span>
          </Link>

          <button
            type="button"
            disabled={currentDepth >= MAX_FOLDER_DEPTH}
            onClick={() => setCreatingFolder((prev) => !prev)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-50 min-h-[34px]"
          >
            <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Nueva carpeta</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setStructureMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[var(--dd-text-muted)]" />
              <span>Aplicar estructura</span>
            </button>
            {structureMenuOpen && (
              <div className="absolute left-0 z-20 mt-1.5 w-64 max-w-[calc(100vw-2.5rem)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-2 shadow-lg space-y-1">
                <button
                  type="button"
                  disabled={applyingStructure}
                  onClick={() => handleApplyStructure("numbered")}
                  className="w-full rounded-[var(--dd-radius-sm)] px-3 py-2 text-left text-xs hover:bg-[var(--dd-surface-hover)]"
                >
                  <p className="font-semibold text-[var(--dd-text-primary)]">
                    Carpetas numeradas estándar
                  </p>
                  <p className="text-[11px] text-[var(--dd-text-muted)]">
                    Crea 01. Encargo… hasta 05. Comunicaciones.
                  </p>
                </button>
                <button
                  type="button"
                  disabled={applyingStructure}
                  onClick={() => handleApplyStructure("custom")}
                  className="w-full rounded-[var(--dd-radius-sm)] px-3 py-2 text-left text-xs hover:bg-[var(--dd-surface-hover)]"
                >
                  <p className="font-semibold text-[var(--dd-text-primary)]">
                    Respetar mis carpetas
                  </p>
                  <p className="text-[11px] text-[var(--dd-text-muted)]">
                    Quita las numeradas vacías y usa solo las tuyas.
                  </p>
                </button>
              </div>
            )}
          </div>

          {currentFolderId ? (
            <button
              type="button"
              disabled={zipBusy !== null}
              onClick={() =>
                triggerZipDownload({
                  folderId: currentFolderId,
                  archiveName: `lexora-${safeMatterSlug}-${breadcrumb[breadcrumb.length - 1]?.name ?? "carpeta"}`,
                  busyKey: "current-folder",
                })
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
            >
              {zipBusy === "current-folder" ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
              )}
              <span>Descargar carpeta</span>
            </button>
          ) : (
            activeDocs.length > 0 && (
              <button
                type="button"
                disabled={zipBusy !== null}
                onClick={() =>
                  triggerZipDownload({
                    archiveName: `lexora-${safeMatterSlug}-completo`,
                    busyKey: "all",
                  })
                }
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
              >
                {zipBusy === "all" ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                )}
                <span>Descargar todo (ZIP)</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Barra de búsqueda dentro del asunto + Orden */}
      <div className="flex flex-col gap-2.5 border-b border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]/40 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
        <div className="relative w-full min-w-0 flex-1 sm:min-w-[220px] sm:max-w-[440px]">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder='Buscar solo en este asunto ("frase", OR, -excluir)...'
            aria-label="Buscar dentro de los documentos del expediente"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-1.5 pl-9 pr-3 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Volver a las carpetas</span>
            </button>
          )}

          <label className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1">
            <ArrowUpDown className="h-3.5 w-3.5 text-[var(--dd-text-muted)]" />
            <span className="text-xs text-[var(--dd-text-muted)]">Orden:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DocumentSortOption)}
              aria-label="Ordenar documentos del expediente"
              className="bg-transparent text-xs font-semibold text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="date_desc">Más recientes</option>
              <option value="date_asc">Más antiguos</option>
              <option value="name_asc">Nombre (A-Z)</option>
            </select>
          </label>
        </div>
      </div>

      {/* Breadcrumb de carpetas */}
      {!isSearching && (
        <nav
          aria-label="Ruta de carpetas"
          className="flex flex-wrap items-center gap-1 border-b border-[var(--dd-border-subtle)] px-5 py-2.5 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              setCurrentFolderId(null);
              setSelectedDocIds([]);
            }}
            onDragOver={(e) => {
              if (dragDocId) {
                e.preventDefault();
                setDragOverFolderKey("root");
              }
            }}
            onDragLeave={() => setDragOverFolderKey(null)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOverFolderKey(null);
              if (dragDocId) {
                void handleMoveDocs([dragDocId], null);
                setDragDocId(null);
              }
            }}
            className={`rounded px-2 py-1 font-semibold transition-colors ${
              dragOverFolderKey === "root"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]"
                : currentFolderId === null
                ? "text-[var(--dd-text-primary)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
            }`}
          >
            Raíz del expediente
          </button>

          {breadcrumb.map((crumb) => (
            <div key={crumb.id} className="inline-flex items-center gap-1">
              <ChevronRight className="h-3.5 w-3.5 text-[var(--dd-text-muted)]" />
              <button
                type="button"
                onClick={() => {
                  setCurrentFolderId(crumb.id);
                  setSelectedDocIds([]);
                }}
                onDragOver={(e) => {
                  if (dragDocId) {
                    e.preventDefault();
                    setDragOverFolderKey(crumb.id);
                  }
                }}
                onDragLeave={() => setDragOverFolderKey(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverFolderKey(null);
                  if (dragDocId) {
                    void handleMoveDocs([dragDocId], crumb.id);
                    setDragDocId(null);
                  }
                }}
                className={`rounded px-2 py-1 font-semibold transition-colors ${
                  dragOverFolderKey === crumb.id
                    ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]"
                    : crumb.id === currentFolderId
                    ? "text-[var(--dd-primary)]"
                    : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                }`}
              >
                {crumb.name}
              </button>
            </div>
          ))}
        </nav>
      )}

      {/* Mensajes de error / info */}
      {error && (
        <div
          role="alert"
          className="mx-5 mt-4 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
        >
          {error}
        </div>
      )}
      {infoMsg && (
        <div
          role="status"
          className="mx-5 mt-4 flex items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-2 text-xs text-[var(--dd-success)]"
        >
          <span>{infoMsg}</span>
          <button
            type="button"
            onClick={() => setInfoMsg(null)}
            aria-label="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Formulario Nueva carpeta */}
      {creatingFolder && (
        <form
          onSubmit={handleCreateFolder}
          className="mx-5 mt-4 flex flex-wrap items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-3"
        >
          <FolderPlus className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
          <input
            type="text"
            autoFocus
            required
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={
              currentFolderId
                ? `Nueva subcarpeta dentro de «${breadcrumb[breadcrumb.length - 1]?.name}» *`
                : "Nombre de la nueva carpeta * (ej. Escritos, Pruebas)..."
            }
            className="flex-1 min-w-[200px] rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={folderBusy || !newFolderName.trim()}
            aria-busy={folderBusy}
            className="rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
          >
            Crear
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatingFolder(false);
              setNewFolderName("");
            }}
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-1.5 text-xs text-[var(--dd-text-secondary)]"
          >
            Cancelar
          </button>
        </form>
      )}

      {/* Barra de acciones sobre documentos seleccionados («Mover a…» + «Descargar en ZIP») */}
      {selectedDocIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/60 px-5 py-2.5 text-xs">
          <span className="font-semibold text-[var(--dd-text-primary)]">
            {selectedDocIds.length}{" "}
            {selectedDocIds.length === 1
              ? "documento seleccionado"
              : "documentos seleccionados"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5">
              <select
                value={bulkMoveTarget}
                onChange={(e) => setBulkMoveTarget(e.target.value)}
                aria-label="Carpeta de destino"
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                <option value="">Mover a… (Raíz del expediente)</option>
                {allFolderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.path}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={movingDocs}
                onClick={() =>
                  handleMoveDocs(selectedDocIds, bulkMoveTarget || null)
                }
                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1 font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                <FolderInput className="h-3.5 w-3.5" />
                <span>Mover</span>
              </button>
            </div>

            <button
              type="button"
              disabled={zipBusy !== null}
              onClick={() =>
                triggerZipDownload({
                  documentIds: selectedDocIds,
                  archiveName: `lexora-${safeMatterSlug}-seleccion`,
                  busyKey: "selected",
                })
              }
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1 font-semibold text-[var(--dd-text-on-primary)]"
            >
              {zipBusy === "selected" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              <span>Descargar en ZIP</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedDocIds([])}
              className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            >
              Limpiar
            </button>
          </div>
        </div>
      )}

      {/* Lista de subcarpetas (cuando no se está buscando) */}
      {!isSearching && (currentFolderId !== null || childFolders.length > 0) && (
        <div className="divide-y divide-[var(--dd-border-subtle)] border-b border-[var(--dd-border-subtle)]">
          {currentFolderId !== null && (
            <button
              type="button"
              onClick={() => {
                setCurrentFolderId(parentOfCurrent ?? null);
                setSelectedDocIds([]);
              }}
              onDragOver={(e) => {
                if (dragDocId) {
                  e.preventDefault();
                  setDragOverFolderKey("up");
                }
              }}
              onDragLeave={() => setDragOverFolderKey(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverFolderKey(null);
                if (dragDocId) {
                  void handleMoveDocs([dragDocId], parentOfCurrent ?? null);
                  setDragDocId(null);
                }
              }}
              className={`flex w-full items-center gap-2.5 px-5 py-2.5 text-left text-xs font-semibold transition-colors ${
                dragOverFolderKey === "up"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]"
                  : "text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]/40"
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Subir un nivel (suelta aquí para mover arriba)</span>
            </button>
          )}

          {childFolders.map((folder) => {
            const count = folderDocCounts.get(folder.id) ?? 0;
            const isRenaming = renamingFolder?.id === folder.id;
            const isMoving = movingFolder?.id === folder.id;

            return (
              <div
                key={folder.id}
                onDragOver={(e) => {
                  if (dragDocId) {
                    e.preventDefault();
                    setDragOverFolderKey(folder.id);
                  }
                }}
                onDragLeave={() => setDragOverFolderKey(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverFolderKey(null);
                  if (dragDocId) {
                    void handleMoveDocs([dragDocId], folder.id);
                    setDragDocId(null);
                  }
                }}
                className={`group flex flex-wrap items-center justify-between gap-2 px-5 py-3 transition-colors ${
                  dragOverFolderKey === folder.id
                    ? "bg-[var(--dd-primary-soft)]"
                    : "hover:bg-[var(--dd-surface-hover)]/50"
                }`}
              >
                {isRenaming ? (
                  <form
                    onSubmit={handleRenameFolder}
                    className="flex flex-1 items-center gap-2"
                  >
                    <input
                      type="text"
                      autoFocus
                      required
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      className="flex-1 max-w-[280px] rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs text-[var(--dd-text-primary)]"
                    />
                    <button
                      type="submit"
                      disabled={folderBusy || !renameText.trim()}
                      aria-busy={folderBusy}
                      className="rounded bg-[var(--dd-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingFolder(null)}
                      className="text-xs text-[var(--dd-text-muted)]"
                    >
                      Cancelar
                    </button>
                  </form>
                ) : isMoving ? (
                  <div className="flex flex-1 flex-wrap items-center gap-2 text-xs">
                    <span className="text-[var(--dd-text-secondary)]">
                      Mover «{folder.name}» a:
                    </span>
                    <select
                      value={moveFolderTarget}
                      onChange={(e) => setMoveFolderTarget(e.target.value)}
                      className="rounded border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-1 text-xs text-[var(--dd-text-primary)]"
                    >
                      <option value="">Raíz del expediente</option>
                      {allFolderOptions
                        .filter((opt) => opt.id !== folder.id)
                        .map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.path}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={folderBusy}
                      onClick={handleMoveFolderConfirm}
                      className="rounded bg-[var(--dd-primary)] px-2.5 py-1 font-semibold text-[var(--dd-text-on-primary)]"
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingFolder(null)}
                      className="text-[var(--dd-text-muted)]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentFolderId(folder.id);
                        setSelectedDocIds([]);
                      }}
                      className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                    >
                      <Folder className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                      <span className="truncate text-sm font-semibold text-[var(--dd-text-primary)] group-hover:text-[var(--dd-primary)]">
                        {folder.name}
                      </span>
                      <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        ({count})
                      </span>
                    </button>

                    <div className="flex items-center gap-1 opacity-100 sm:opacity-75 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        disabled={zipBusy !== null || count === 0}
                        onClick={() =>
                          triggerZipDownload({
                            folderId: folder.id,
                            archiveName: `lexora-${safeMatterSlug}-${folder.name}`,
                            busyKey: `folder-${folder.id}`,
                          })
                        }
                        title="Descargar carpeta en ZIP"
                        aria-label={`Descargar carpeta ${folder.name} en ZIP`}
                        className="rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-primary)] disabled:opacity-40"
                      >
                        {zipBusy === `folder-${folder.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingFolder(folder);
                          setRenameText(folder.name);
                          setMovingFolder(null);
                        }}
                        title="Renombrar carpeta"
                        aria-label={`Renombrar ${folder.name}`}
                        className="rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMovingFolder(folder);
                          setMoveFolderTarget(folder.parent_id ?? "");
                          setRenamingFolder(null);
                        }}
                        title="Mover carpeta"
                        aria-label={`Mover ${folder.name}`}
                        className="rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                      >
                        <FolderInput className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFolder(folder)}
                        title="Quitar carpeta (los documentos suben un nivel)"
                        aria-label={`Quitar carpeta ${folder.name}`}
                        className="rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Documentos en esta carpeta / búsqueda */}
      {visibleDocs.length === 0 ? (
        <div className="px-6 py-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
            {isSearching
              ? `Sin coincidencias para «${searchQuery}» en este expediente`
              : childFolders.length > 0
              ? "Sin documentos sueltos en este nivel"
              : "Esta carpeta está vacía"}
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            {isSearching
              ? "Prueba con otras palabras o pulsa «Volver a las carpetas»."
              : "Pulsa «Subir aquí» para guardar un archivo directamente en esta ubicación."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--dd-border-subtle)]">
          {visibleDocs.map((doc) => {
            const checked = selectedDocIds.includes(doc.id);
            const snippetSegments = isSearching
              ? buildHighlightedSnippet(doc.extracted_text || "", parsedQuery)
              : [];

            return (
              <div
                key={doc.id}
                draggable
                onDragStart={() => setDragDocId(doc.id)}
                onDragEnd={() => {
                  setDragDocId(null);
                  setDragOverFolderKey(null);
                }}
                className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between hover:bg-[var(--dd-surface-hover)]/50"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleDocSelection(doc.id)}
                    aria-label={`Seleccionar ${doc.name}`}
                    className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--dd-primary)] cursor-pointer"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenViewer(doc)}
                        className="text-left text-sm font-semibold leading-snug text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] break-words"
                      >
                        {doc.name}
                      </button>
                      <DocumentCategoryBadge category={doc.category} />
                      {doc.is_duplicate && (
                        <Badge tone="warning">Ya estaba subido</Badge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                      {formatShortDate(
                        doc.original_modified_at || doc.created_at
                      )}{" "}
                      · {formatBytes(doc.size_bytes)}
                      {isSearching && doc.folder
                        ? ` · Carpeta: ${doc.folder}`
                        : ""}
                      {doc.extracted_text.length > 0 ? " · Texto indexado" : ""}
                    </p>
                    {isSearching && snippetSegments.length > 0 && (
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

                {(() => {
                  const canReview =
                    doc.mime_type === "application/pdf" ||
                    doc.mime_type ===
                      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
                    doc.name.toLowerCase().endsWith(".pdf") ||
                    doc.name.toLowerCase().endsWith(".docx");

                  return (
                    <div className="grid grid-cols-[1fr_auto] items-center gap-2.5 border-t border-[var(--dd-border-subtle)] pt-3 sm:flex sm:items-center sm:justify-end sm:gap-2 lg:border-t-0 lg:pt-0 shrink-0">
                      <div className="order-1 sm:order-1">
                        <button
                          type="button"
                          disabled={togglingPortalKey === `doc-${doc.id}`}
                          onClick={() => onToggleShare(doc)}
                          title={
                            doc.shared_with_client
                              ? "Compartido en el portal del cliente (clic para pasar a Interno)"
                              : "Interno del despacho (clic para compartir con el cliente)"
                          }
                          className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors min-h-[36px] sm:min-h-[34px] sm:min-w-[108px] ${
                            doc.shared_with_client
                              ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                              : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                          }`}
                        >
                          {doc.shared_with_client ? (
                            <>
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span>Compartido</span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5 shrink-0" />
                              <span>Interno</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="order-2 justify-self-end sm:order-3">
                        <button
                          type="button"
                          onClick={() => setTrashingDoc(doc)}
                          title="Borrar documento (enviar a la papelera)"
                          aria-label={`Borrar ${doc.name}`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div
                        className={`order-3 col-span-2 grid gap-2 sm:order-2 sm:flex sm:items-center ${
                          canReview ? "grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        {canReview && (
                          <Link
                            href={`/app/revisor?documentId=${encodeURIComponent(
                              doc.id
                            )}&matterId=${encodeURIComponent(matterId)}`}
                            title="Revisar escrito con IA contrastando con este expediente"
                            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2 sm:py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[40px] sm:min-h-[34px]"
                          >
                            <FileSearch className="h-3.5 w-3.5 shrink-0" />
                            <span>Revisar con IA</span>
                          </Link>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenViewer(doc)}
                          className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 sm:py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px] sm:min-h-[34px]"
                        >
                          <Eye className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                          <span>Abrir</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(trashingDoc)}
        title={`¿Seguro que quieres borrar "${trashingDoc?.name ?? ""}"?`}
        description="El documento se enviará a la papelera durante 30 días. Podrás recuperarlo desde Documentos → Papelera antes de que se elimine definitivamente."
        confirmLabel="Sí, borrar documento"
        loadingLabel="Borrando..."
        loading={trashingBusy}
        onConfirm={handleConfirmTrashDoc}
        onCancel={() => {
          if (!trashingBusy) setTrashingDoc(null);
        }}
      />
    </div>
  );
}
