"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Eye, FileText, Search, X } from "lucide-react";
import type { DocumentCategory, DocumentRecord } from "@/types/database";
import {
  DOCUMENT_CATEGORY_LABELS,
  formatBytes,
  formatShortDate,
  normalizeSearchText,
} from "@/lib/crm/constants";
import { DocumentCategoryBadge } from "@/components/ui/StatusBadge";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";

export interface PortalDocItem extends DocumentRecord {
  matter_ref?: string;
  matter_title?: string;
}

interface PortalDocumentsViewProps {
  documents: PortalDocItem[];
}

export function PortalDocumentsView({ documents }: PortalDocumentsViewProps) {
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<
    DocumentCategory | "all"
  >("all");
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(query);
    return documents.filter((doc) => {
      if (categoryFilter !== "all" && doc.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const hay = normalizeSearchText(
        `${doc.name} ${doc.matter_ref ?? ""} ${doc.matter_title ?? ""}`
      );
      return hay.includes(q);
    });
  }, [documents, query, categoryFilter]);

  const hasFilters = query.trim() !== "" || categoryFilter !== "all";

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Documentos compartidos
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Consulta los documentos que tu despacho ha compartido contigo. Para
          enviar nueva documentación al despacho, hazla llegar a tu abogado por
          correo electrónico o WhatsApp.
        </p>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative w-full flex-1 sm:min-w-[240px] sm:max-w-[440px]">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar documento o expediente..."
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <label className="flex w-full min-w-0 flex-1 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 sm:inline-flex sm:w-auto sm:flex-none min-h-[40px]">
            <span className="shrink-0 text-xs font-medium text-[var(--dd-text-muted)]">
              Categoría:
            </span>
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as DocumentCategory | "all")
              }
              className="w-full min-w-0 flex-1 bg-transparent py-1.5 text-xs font-medium text-[var(--dd-text-primary)] focus:outline-none"
            >
              <option value="all">Todas</option>
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setCategoryFilter("all");
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" />
              <span>Limpiar</span>
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-2">
          <FileText className="mx-auto h-7 w-7 text-[var(--dd-text-muted)]" />
          <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
            {documents.length === 0
              ? "Todavía no hay documentos compartidos"
              : "Ningún documento coincide con tu búsqueda"}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {filtered.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--dd-surface-hover)]/40"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingDoc(doc)}
                      className="truncate text-left text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] max-w-full"
                    >
                      {doc.name}
                    </button>
                    <DocumentCategoryBadge category={doc.category} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)] tabular-nums">
                    <span>{formatShortDate(doc.created_at)}</span>
                    <span>{formatBytes(doc.size_bytes)}</span>
                    {doc.matter_id && doc.matter_ref && (
                      <Link
                        href={`/portal/expedientes/${doc.matter_id}`}
                        className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                      >
                        Exp. {doc.matter_ref}
                        {doc.matter_title ? ` · ${doc.matter_title}` : ""}
                      </Link>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingDoc(doc)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[36px]"
                >
                  <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Ver</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        allowAiAnalysis={false}
      />
    </div>
  );
}
