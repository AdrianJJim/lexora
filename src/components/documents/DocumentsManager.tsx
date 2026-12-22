"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Eye,
  FileText,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import type { DocumentCategory, DocumentRecord } from "@/types/database";
import {
  buildTextSnippet,
  DOCUMENT_CATEGORY_LABELS,
  formatBytes,
  formatShortDate,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { DocumentCategoryBadge } from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import {
  DocumentUploadModal,
  type SimpleClientOption,
  type SimpleMatterOption,
} from "@/components/documents/DocumentUploadModal";

export interface DocumentListItem extends DocumentRecord {
  client_name?: string;
  matter_ref?: string;
  matter_title?: string;
}

interface DocumentsManagerProps {
  documents: DocumentListItem[];
  clients: SimpleClientOption[];
  matters: SimpleMatterOption[];
}

export function DocumentsManager({
  documents,
  clients,
  matters,
}: DocumentsManagerProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | "all">(
    "all"
  );
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [deletingDoc, setDeletingDoc] = useState<DocumentListItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    return documents.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const hay = normalizeSearchText(
        `${doc.name} ${doc.client_name ?? ""} ${doc.matter_ref ?? ""} ${doc.matter_title ?? ""} ${doc.extracted_text ?? ""}`
      );
      return hay.includes(q);
    });
  }, [documents, query, categoryFilter]);

  async function handleConfirmDelete() {
    if (!deletingDoc) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/documents/${deletingDoc.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeletingDoc(null);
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
            Documentos
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Archivo del despacho con vista previa integrada y búsqueda por contenido del texto.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Subir documento</span>
        </button>
      </div>

      {/* Buscador y filtro */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 max-w-[460px]">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, expediente o texto dentro del archivo..."
            aria-label="Buscar documentos"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(e.target.value as DocumentCategory | "all")
          }
          aria-label="Filtrar por categoría"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
        >
          <option value="all">Todas las categorías</option>
          {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-semibold text-[var(--dd-text-primary)]">
              {documents.length === 0
                ? "Todavía no hay documentos archivados"
                : "No hay documentos que coincidan con la búsqueda"}
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              {documents.length === 0
                ? "Sube escritos, resoluciones o contratos y encuéntralos buscando dentro de su texto."
                : "Prueba con otra palabra clave o cambia la categoría."}
            </p>
          </div>
          {documents.length === 0 && (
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
              const matchedInText =
                query.trim().length > 0 &&
                !normalizeSearchText(doc.name).includes(
                  normalizeSearchText(query)
                ) &&
                normalizeSearchText(doc.extracted_text || "").includes(
                  normalizeSearchText(query)
                );

              return (
                <div
                  key={doc.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--dd-surface-hover)]/50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="text-left text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] transition-colors truncate max-w-full"
                      >
                        {doc.name}
                      </button>
                      <DocumentCategoryBadge category={doc.category} />
                      {doc.extracted_text.length > 0 && (
                        <span className="text-[11px] text-[var(--dd-success)]">
                          · Texto indexado
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)]">
                      <span className="tabular-nums">
                        {formatShortDate(doc.created_at)}
                      </span>
                      <span className="tabular-nums">
                        {formatBytes(doc.size_bytes)}
                      </span>
                      {doc.matter_id && doc.matter_ref && (
                        <Link
                          href={`/app/expedientes/${doc.matter_id}`}
                          className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                        >
                          Exp. {doc.matter_ref}
                          {doc.matter_title ? ` · ${doc.matter_title}` : ""}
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

                    {matchedInText && (
                      <p className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1.5 text-xs text-[var(--dd-text-secondary)]">
                        {buildTextSnippet(doc.extracted_text, query)}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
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
                      onClick={() => setDeletingDoc(doc)}
                      aria-label={`Eliminar ${doc.name}`}
                      className="rounded-[var(--dd-radius-md)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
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
        onUploaded={() => router.refresh()}
        clients={clients}
        matters={matters}
      />

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        title={`¿Eliminar "${deletingDoc?.name ?? "este documento"}"?`}
        description="El archivo se borrará definitivamente del almacenamiento del despacho."
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingDoc(null)}
      />
    </div>
  );
}
