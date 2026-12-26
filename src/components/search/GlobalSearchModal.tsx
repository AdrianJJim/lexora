"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  FileText,
  Loader2,
  Phone,
  Search,
  User,
  X,
} from "lucide-react";
import type { DocumentRecord, MatterStatus } from "@/types/database";
import { MatterStatusBadge } from "@/components/ui/StatusBadge";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";

interface SearchClientResult {
  id: string;
  full_name: string;
  tax_id: string;
  email: string;
  phone: string;
}

interface SearchMatterResult {
  id: string;
  reference_number: string;
  title: string;
  status: MatterStatus;
  client_name: string;
  court: string;
}

interface SearchDocResult {
  document: DocumentRecord;
  matter_label: string;
  client_name: string;
  snippet: string;
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ open, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [clients, setClients] = useState<SearchClientResult[]>([]);
  const [matters, setMatters] = useState<SearchMatterResult[]>([]);
  const [documents, setDocuments] = useState<SearchDocResult[]>([]);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !viewingDoc) {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, viewingDoc, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setClients([]);
      setMatters([]);
      setDocuments([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then(
          (data: {
            ok?: boolean;
            clients?: SearchClientResult[];
            matters?: SearchMatterResult[];
            documents?: SearchDocResult[];
          }) => {
            if (!data.ok) return;
            setClients(data.clients ?? []);
            setMatters(data.matters ?? []);
            setDocuments(data.documents ?? []);
          }
        )
        .catch(() => {
          // ignore abort
        })
        .finally(() => setLoading(false));
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  if (!open && !viewingDoc) return null;

  const totalResults = clients.length + matters.length + documents.length;

  function navigateTo(href: string) {
    onClose();
    setQuery("");
    router.push(href);
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-[var(--dd-z-modal)] flex items-start justify-center px-4 pt-[10vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Buscador global del despacho"
        >
          <div
            className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
            onClick={onClose}
            aria-hidden="true"
          />

          <div className="relative z-10 w-full max-w-[640px] overflow-hidden rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
            {/* Input */}
            <div className="flex items-center gap-3 border-b border-[var(--dd-border)] px-4 py-3.5">
              {loading ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--dd-primary)]" />
              ) : (
                <Search className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
              )}
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim().length > 0) {
                    e.preventDefault();
                    navigateTo(
                      `/app/expedientes?q=${encodeURIComponent(query.trim())}`
                    );
                  }
                }}
                placeholder="Buscar expediente, autos, contrario, cliente o documento..."
                className="flex-1 bg-transparent text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar buscador"
                className="rounded-[var(--dd-radius-sm)] p-1 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Resultados */}
            <div className="max-h-[60dvh] overflow-y-auto p-3 space-y-4">
              {query.trim().length < 2 ? (
                <div className="px-3 py-8 text-center space-y-1">
                  <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                    Búsqueda instantánea en todo el despacho
                  </p>
                  <p className="text-xs text-[var(--dd-text-muted)]">
                    Escribe al menos 2 caracteres para buscar clientes, expedientes y
                    contenido interno de documentos.
                  </p>
                </div>
              ) : !loading && totalResults === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-[var(--dd-text-muted)]">
                  No se encontraron resultados para «{query}».
                </p>
              ) : (
                <>
                  {clients.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                        Clientes
                      </p>
                      {clients.map((client) => (
                        <button
                          key={client.id}
                          type="button"
                          onClick={() => navigateTo(`/app/clientes/${client.id}`)}
                          className="flex w-full items-center justify-between gap-3 rounded-[var(--dd-radius-md)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--dd-surface-hover)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <User className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                                {client.full_name}
                              </p>
                              <p className="truncate text-xs text-[var(--dd-text-muted)]">
                                {[client.tax_id, client.email]
                                  .filter(Boolean)
                                  .join(" · ") || "Ficha de cliente"}
                              </p>
                            </div>
                          </div>
                          {client.phone && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--dd-text-secondary)] tabular-nums">
                              <Phone className="h-3 w-3 text-[var(--dd-text-muted)]" />
                              {client.phone}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {matters.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                        Expedientes
                      </p>
                      {matters.map((matter) => (
                        <button
                          key={matter.id}
                          type="button"
                          onClick={() =>
                            navigateTo(`/app/expedientes/${matter.id}`)
                          }
                          className="flex w-full items-center justify-between gap-3 rounded-[var(--dd-radius-md)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--dd-surface-hover)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Briefcase className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                                <span className="mr-1.5 font-mono text-xs text-[var(--dd-primary)] tabular-nums">
                                  {matter.reference_number}
                                </span>
                                {matter.title}
                              </p>
                              <p className="truncate text-xs text-[var(--dd-text-muted)]">
                                {[matter.client_name, matter.court]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </div>
                          <MatterStatusBadge status={matter.status} />
                        </button>
                      ))}
                    </div>
                  )}

                  {documents.length > 0 && (
                    <div className="space-y-1">
                      <p className="px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                        Documentos
                      </p>
                      {documents.map((item) => (
                        <button
                          key={item.document.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            setViewingDoc(item.document);
                          }}
                          className="flex w-full flex-col gap-1 rounded-[var(--dd-radius-md)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--dd-surface-hover)]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                                {item.document.name}
                              </p>
                              {(item.matter_label || item.client_name) && (
                                <p className="truncate text-xs text-[var(--dd-text-muted)]">
                                  {[item.matter_label, item.client_name]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                          </div>
                          {item.snippet && (
                            <p className="pl-6 text-xs text-[var(--dd-text-secondary)] line-clamp-2">
                              {item.snippet}
                            </p>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-4 py-2 text-[11px] text-[var(--dd-text-muted)]">
              <span>
                Pulsa Intro para abrir la lista de expedientes filtrada (en curso)
              </span>
              <span>Esc para cerrar</span>
            </div>
          </div>
        </div>
      )}

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />
    </>
  );
}
