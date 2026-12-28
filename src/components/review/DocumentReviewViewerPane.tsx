"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileSearch,
  FileText,
  Highlighter,
} from "lucide-react";
import type { DocumentReviewIssue } from "@/types/database";
import type { ExtractedDocumentPage } from "@/lib/review/extract-pages";

interface DocumentReviewViewerPaneProps {
  documentId: string;
  documentName: string;
  mimeType: string;
  pages: ExtractedDocumentPage[];
  issues: DocumentReviewIssue[];
  activeIssue: DocumentReviewIssue | null;
  onSelectIssue: (issue: DocumentReviewIssue) => void;
}

interface HighlightSpan {
  start: number;
  end: number;
  issue: DocumentReviewIssue;
  isActive: boolean;
}

function buildPageSegments(
  pageText: string,
  pageIssues: DocumentReviewIssue[],
  activeIssueId: string | null
): Array<{
  text: string;
  issue?: DocumentReviewIssue;
  isActive?: boolean;
}> {
  if (!pageText || pageIssues.length === 0) {
    return [{ text: pageText }];
  }

  const lowerPage = pageText.toLowerCase();
  const spans: HighlightSpan[] = [];

  // Priorizar la incidencia activa para que siempre quede resaltada
  const ordered = [...pageIssues].sort((a, b) => {
    if (a.id === activeIssueId) return -1;
    if (b.id === activeIssueId) return 1;
    return 0;
  });

  for (const issue of ordered) {
    const needle = issue.excerpt.trim().toLowerCase();
    if (needle.length < 3) continue;
    let idx = lowerPage.indexOf(needle);
    let len = needle.length;

    // Respaldo: primeros 40 caracteres si hubo variación mínima de espacios
    if (idx === -1 && needle.length > 40) {
      const shortNeedle = needle.slice(0, 40);
      idx = lowerPage.indexOf(shortNeedle);
      len = shortNeedle.length;
    }

    if (idx === -1) continue;
    const end = idx + len;
    const overlaps = spans.some((s) => idx < s.end && end > s.start);
    if (overlaps) continue;

    spans.push({
      start: idx,
      end,
      issue,
      isActive: issue.id === activeIssueId,
    });
  }

  if (spans.length === 0) return [{ text: pageText }];
  spans.sort((a, b) => a.start - b.start);

  const segments: Array<{
    text: string;
    issue?: DocumentReviewIssue;
    isActive?: boolean;
  }> = [];
  let cursor = 0;

  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ text: pageText.slice(cursor, span.start) });
    }
    segments.push({
      text: pageText.slice(span.start, span.end),
      issue: span.issue,
      isActive: span.isActive,
    });
    cursor = span.end;
  }

  if (cursor < pageText.length) {
    segments.push({ text: pageText.slice(cursor) });
  }

  return segments;
}

function getHighlightClasses(
  severity: DocumentReviewIssue["severity"],
  isActive: boolean
): string {
  if (severity === "critico") {
    return isActive
      ? "bg-[var(--dd-danger)]/35 text-[var(--dd-text-primary)] ring-2 ring-[var(--dd-danger)] rounded px-0.5 font-medium"
      : "bg-[var(--dd-danger-soft)] text-[var(--dd-text-primary)] border-b-2 border-[var(--dd-danger)] rounded-sm px-0.5 cursor-pointer hover:bg-[var(--dd-danger)]/25";
  }
  if (severity === "advertencia") {
    return isActive
      ? "bg-[var(--dd-warning)]/35 text-[var(--dd-text-primary)] ring-2 ring-[var(--dd-warning)] rounded px-0.5 font-medium"
      : "bg-[var(--dd-warning-soft)] text-[var(--dd-text-primary)] border-b-2 border-[var(--dd-warning)] rounded-sm px-0.5 cursor-pointer hover:bg-[var(--dd-warning)]/25";
  }
  return isActive
    ? "bg-[var(--dd-primary)]/35 text-[var(--dd-text-primary)] ring-2 ring-[var(--dd-primary)] rounded px-0.5 font-medium"
    : "bg-[var(--dd-info-soft)] text-[var(--dd-text-primary)] border-b-2 border-[var(--dd-info)] rounded-sm px-0.5 cursor-pointer hover:bg-[var(--dd-info)]/25";
}

export function DocumentReviewViewerPane({
  documentId,
  documentName,
  mimeType,
  pages,
  issues,
  activeIssue,
  onSelectIssue,
}: DocumentReviewViewerPaneProps) {
  const [viewMode, setViewMode] = useState<"highlighted" | "original">(
    pages.length > 0 ? "highlighted" : "original"
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const activeMarkRef = useRef<HTMLElement | null>(null);

  const totalPages = Math.max(1, pages.length);
  const isPdf =
    mimeType === "application/pdf" ||
    documentName.toLowerCase().endsWith(".pdf");

  // Sincronizar página y hacer scroll suave al fragmento cuando el usuario selecciona una incidencia
  useEffect(() => {
    if (!activeIssue) return;
    const clampedPage = Math.min(
      totalPages,
      Math.max(1, activeIssue.page || 1)
    );
    setCurrentPage(clampedPage);

    const timer = setTimeout(() => {
      activeMarkRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);

    return () => clearTimeout(timer);
  }, [activeIssue, totalPages]);

  const currentPageData = useMemo(
    () =>
      pages.find((p) => p.pageNumber === currentPage) ??
      pages[0] ?? {
        pageNumber: 1,
        text: "",
        startOffset: 0,
        endOffset: 0,
      },
    [pages, currentPage]
  );

  const currentPageIssues = useMemo(
    () => issues.filter((i) => i.page === currentPageData.pageNumber),
    [issues, currentPageData.pageNumber]
  );

  const renderedSegments = useMemo(
    () =>
      buildPageSegments(
        currentPageData.text,
        currentPageIssues,
        activeIssue?.id ?? null
      ),
    [currentPageData.text, currentPageIssues, activeIssue?.id]
  );

  const previewUrl = isPdf
    ? `/api/documents/${encodeURIComponent(documentId)}?mode=preview#page=${currentPage}`
    : `/api/documents/${encodeURIComponent(documentId)}?mode=preview&embed=1`;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
      {/* Barra superior del visor */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5">
        <div className="inline-flex rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("highlighted")}
            className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[32px] ${
              viewMode === "highlighted"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <Highlighter className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Texto resaltado</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("original")}
            className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[32px] ${
              viewMode === "original"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Visor original</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            aria-label="Página anterior"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs font-semibold text-[var(--dd-text-secondary)] tabular-nums">
            Pág. {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Página siguiente"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <a
            href={`/api/documents/${encodeURIComponent(documentId)}?mode=preview`}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir documento en nueva pestaña"
            aria-label="Abrir documento en nueva pestaña"
            className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Cinta de fragmento localizado para la incidencia activa */}
      {activeIssue && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/60 px-4 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FileSearch className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span className="truncate font-semibold text-[var(--dd-text-primary)]">
              {activeIssue.location_hint || `Página ${activeIssue.page}`}
            </span>
          </div>
          <span className="truncate max-w-[360px] text-[11px] italic text-[var(--dd-text-secondary)]">
            «{activeIssue.excerpt.slice(0, 95)}
            {activeIssue.excerpt.length > 95 ? "…" : ""}»
          </span>
        </div>
      )}

      {/* Cuerpo del visor */}
      <div className="flex-1 overflow-auto bg-[var(--dd-bg)]">
        {viewMode === "original" ? (
          <iframe
            key={isPdf ? `pdf-${documentId}-p${currentPage}` : `doc-${documentId}`}
            src={previewUrl}
            title={documentName}
            className="h-full min-h-[540px] w-full bg-white"
          />
        ) : currentPageData.text ? (
          <div className="p-4 sm:p-6">
            <div className="mx-auto max-w-[740px] rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 sm:p-8 shadow-sm">
              <div className="mb-4 flex items-center justify-between border-b border-[var(--dd-border-subtle)] pb-2 text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                <span className="truncate font-medium">{documentName}</span>
                <span>
                  Página {currentPageData.pageNumber} de {totalPages} ·{" "}
                  {currentPageIssues.length}{" "}
                  {currentPageIssues.length === 1
                    ? "incidencia en esta página"
                    : "incidencias en esta página"}
                </span>
              </div>
              <div className="whitespace-pre-wrap font-serif text-[14.5px] leading-[1.75] text-[var(--dd-text-primary)] break-words">
                {renderedSegments.map((seg, idx) =>
                  seg.issue ? (
                    <mark
                      key={`${seg.issue.id}-${idx}`}
                      ref={seg.isActive ? activeMarkRef : undefined}
                      onClick={() => onSelectIssue(seg.issue!)}
                      title={`${seg.issue.title} — Clic para inspeccionar`}
                      className={getHighlightClasses(
                        seg.issue.severity,
                        Boolean(seg.isActive)
                      )}
                    >
                      {seg.text}
                    </mark>
                  ) : (
                    <span key={idx}>{seg.text}</span>
                  )
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-[var(--dd-text-secondary)]">
            <FileText className="h-8 w-8 text-[var(--dd-text-muted)]" />
            <p>
              No hay texto extraído en esta página. Cambia a{" "}
              <strong>Visor original</strong> para consultarla directamente.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
