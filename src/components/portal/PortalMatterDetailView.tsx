"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  Eye,
  FileText,
  History,
} from "lucide-react";
import type {
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
} from "@/types/database";
import {
  formatBytes,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import { daysUntilDate } from "@/lib/legal/deadlines";
import {
  ActivityTypeBadge,
  Badge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";

interface PortalMatterDetailViewProps {
  matter: Matter;
  activities: MatterActivity[];
  documents: DocumentRecord[];
  deadlines: Deadline[];
}

export function PortalMatterDetailView({
  matter,
  activities,
  documents,
  deadlines,
}: PortalMatterDetailViewProps) {
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/portal"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a mis expedientes</span>
        </Link>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
              {matter.reference_number}
            </span>
            <MatterStatusBadge status={matter.status} />
            <span className="text-xs text-[var(--dd-text-muted)]">
              {JURISDICTION_LABELS[matter.jurisdiction]}
            </span>
          </div>

          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            {matter.title}
          </h1>
        </div>
      </div>

      {/* Datos principales del asunto */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Órgano judicial
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
              {matter.court || "En tramitación / Extrajudicial"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Número de autos
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
              {matter.case_number || "Pendiente de asignar"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Fase actual
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
              {matter.procedural_phase || "En seguimiento"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--dd-text-muted)]">
              Último movimiento
            </dt>
            <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
              {formatDateTime(matter.updated_at)}
            </dd>
          </div>
        </dl>

        {matter.description && (
          <div className="mt-4 border-t border-[var(--dd-border-subtle)] pt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
              Resumen del asunto
            </p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)] leading-relaxed">
              {matter.description}
            </p>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Actuaciones compartidas */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-7 space-y-4">
          <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
            <History className="h-4 w-4 text-[var(--dd-primary)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Actualizaciones del despacho ({activities.length})
            </h2>
          </div>

          {activities.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--dd-text-muted)]">
              Tu abogado aún no ha publicado actualizaciones visibles en este
              expediente.
            </p>
          ) : (
            <ol className="divide-y divide-[var(--dd-border-subtle)]">
              {activities.map((item) => (
                <li key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ActivityTypeBadge type={item.activity_type} />
                    <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                      {formatDateTime(item.occurred_at)}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    {item.title}
                  </p>
                  {item.body && (
                    <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)]">
                      {item.body}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* Columna derecha: Fechas + Documentos */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <CalendarClock className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Citas y plazos ({deadlines.length})
              </h2>
            </div>

            {deadlines.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--dd-text-muted)]">
                No hay citas o fechas señaladas compartidas aún.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--dd-border-subtle)]">
                {deadlines.map((dl) => {
                  const isDone = dl.status === "completado";
                  const delta = daysUntilDate(dl.due_date);
                  return (
                    <li
                      key={dl.id}
                      className="flex items-start justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                            isDone
                              ? "bg-[var(--dd-success)] text-white"
                              : "border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                          }`}
                        >
                          {isDone && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              isDone
                                ? "line-through text-[var(--dd-text-muted)]"
                                : "text-[var(--dd-text-primary)]"
                            }`}
                          >
                            {dl.title}
                          </p>
                          <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                            Fecha: {formatShortDate(dl.due_date)}
                          </p>
                        </div>
                      </div>

                      {!isDone && (
                        <Badge
                          tone={
                            delta <= 0 ? "warning" : delta <= 7 ? "warning" : "info"
                          }
                        >
                          {delta < 0
                            ? "Pasado"
                            : delta === 0
                            ? "Hoy"
                            : `En ${delta} d`}
                        </Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-[var(--dd-border-subtle)] pb-3">
              <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Documentos compartidos ({documents.length})
              </h2>
            </div>

            {documents.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--dd-text-muted)]">
                No hay documentos compartidos en este expediente.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--dd-border-subtle)]">
                {documents.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="block truncate text-left text-sm font-medium text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] max-w-full"
                      >
                        {doc.name}
                      </button>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--dd-text-muted)] tabular-nums">
                        <DocumentCategoryBadge category={doc.category} />
                        <span>{formatBytes(doc.size_bytes)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewingDoc(doc)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                      <span>Abrir</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        allowAiAnalysis={false}
      />
    </div>
  );
}
