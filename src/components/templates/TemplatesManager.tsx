"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  CopyPlus,
  ExternalLink,
  FileCode2,
  FileText,
  FileUp,
  Loader2,
  Palette,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import type {
  DocumentTemplate,
  Jurisdiction,
  TemplateType,
} from "@/types/database";
import type { CommonTemplateDefinition } from "@/lib/templates/common-templates";
import type { TemplateVariableDef } from "@/lib/templates/variables";
import {
  JURISDICTION_LABELS,
  normalizeSearchText,
  TEMPLATE_TYPE_LABELS,
  TEMPLATE_TYPES,
} from "@/lib/crm/constants";
import {
  archiveTemplateAction,
  duplicateCommonTemplateAction,
  restoreTemplateAction,
} from "@/app/actions/templates";
import {
  CreateTextTemplateModal,
  UploadDocxTemplateModal,
} from "@/components/templates/TemplateCreateModal";
import { Badge } from "@/components/ui/StatusBadge";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";

interface TemplatesManagerProps {
  firmTemplates: DocumentTemplate[];
  commonTemplates: CommonTemplateDefinition[];
  availableVariables: TemplateVariableDef[];
  migrationPending?: boolean;
}

type TemplatesTab = "firm" | "common" | "archived";

export function TemplatesManager({
  firmTemplates,
  commonTemplates,
  availableVariables,
  migrationPending = false,
}: TemplatesManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TemplatesTab>("firm");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TemplateType | "">("");
  const [jurisdictionFilter, setJurisdictionFilter] = useState<
    Jurisdiction | ""
  >("");
  const [createOpen, setCreateOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);

  const activeFirm = useMemo(
    () => firmTemplates.filter((t) => !t.archived_at),
    [firmTemplates]
  );
  const archivedFirm = useMemo(
    () => firmTemplates.filter((t) => Boolean(t.archived_at)),
    [firmTemplates]
  );
  const overriddenCommonKeys = useMemo(
    () => new Set(activeFirm.map((t) => t.base_common_key).filter(Boolean)),
    [activeFirm]
  );

  const filteredFirm = useMemo(() => {
    const q = normalizeSearchText(query);
    return activeFirm.filter((t) => {
      if (typeFilter && t.template_type !== typeFilter) return false;
      if (jurisdictionFilter && t.jurisdiction !== jurisdictionFilter)
        return false;
      if (!q) return true;
      return normalizeSearchText(
        `${t.name} ${t.description} ${TEMPLATE_TYPE_LABELS[t.template_type]} ${t.original_filename}`
      ).includes(q);
    });
  }, [activeFirm, query, typeFilter, jurisdictionFilter]);

  const filteredCommon = useMemo(() => {
    const q = normalizeSearchText(query);
    return commonTemplates.filter((t) => {
      if (typeFilter && t.template_type !== typeFilter) return false;
      if (jurisdictionFilter && t.jurisdiction !== jurisdictionFilter)
        return false;
      if (!q) return true;
      return normalizeSearchText(
        `${t.name} ${t.description} ${TEMPLATE_TYPE_LABELS[t.template_type]}`
      ).includes(q);
    });
  }, [commonTemplates, query, typeFilter, jurisdictionFilter]);

  const filteredArchived = useMemo(() => {
    const q = normalizeSearchText(query);
    return archivedFirm.filter((t) => {
      if (typeFilter && t.template_type !== typeFilter) return false;
      if (jurisdictionFilter && t.jurisdiction !== jurisdictionFilter)
        return false;
      if (!q) return true;
      return normalizeSearchText(
        `${t.name} ${t.description} ${TEMPLATE_TYPE_LABELS[t.template_type]}`
      ).includes(q);
    });
  }, [archivedFirm, query, typeFilter, jurisdictionFilter]);

  async function handleDuplicateCommon(commonId: string) {
    setBusyId(commonId);
    setFeedback(null);
    try {
      const res = await duplicateCommonTemplateAction(commonId);
      if (!res.ok || !res.id) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo duplicar la plantilla.",
        });
        return;
      }
      router.push(`/app/plantillas/${res.id}`);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleArchive(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await archiveTemplateAction(id);
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo archivar la plantilla.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: res.message ?? "Plantilla archivada.",
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleRestore(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await restoreTemplateAction(id);
      if (!res.ok) {
        setFeedback({
          tone: "error",
          text: res.error ?? "No se pudo recuperar la plantilla.",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: res.message ?? "Plantilla recuperada.",
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Plantillas de escritos
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Crea modelos con variables automáticas o sube tus propios Word
            (.docx) para generar escritos en segundos desde cada expediente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
          <Link
            href="/app/perfil?tab=membrete"
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Membrete</span>
          </Link>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
            <span>Subir un Word</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Nueva plantilla</span>
          </button>
        </div>
      </div>

      {migrationPending && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-xs text-[var(--dd-warning)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Falta ejecutar la migración 009 en Supabase
            </p>
            <p className="mt-0.5">
              Ya puedes abrir y probar las plantillas comunes de Lexora, pero
              para guardar plantillas propias o subir modelos Word ejecuta{" "}
              <code className="font-mono">
                supabase/migrations/009_templates_and_letterhead.sql
              </code>{" "}
              en el SQL Editor de Supabase.
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`rounded-[var(--dd-radius-md)] border px-4 py-3 text-sm ${
            feedback.tone === "error"
              ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]"
              : "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Pestañas: De tu despacho · Comunes de Lexora · Archivadas */}
      <HorizontalTabStrip
        ariaLabel="Categorías de plantillas"
        listClassName="gap-1 border-b border-[var(--dd-border)]"
      >
        {(
          [
            { id: "firm", label: "De tu despacho", count: activeFirm.length },
            {
              id: "common",
              label: "Comunes de Lexora",
              count: commonTemplates.length,
            },
            { id: "archived", label: "Archivadas", count: archivedFirm.length },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                  : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <span>{item.label}</span>
              <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
                {item.count}
              </span>
            </button>
          );
        })}
      </HorizontalTabStrip>

      {/* Buscador y filtros */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-text-muted)]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar plantilla por nombre o finalidad..."
            aria-label="Buscar plantilla"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2 pl-9 pr-3 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2 sm:contents">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as TemplateType | "")}
            aria-label="Filtrar por tipo de escrito"
            className="w-full min-w-0 sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs sm:text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="">Todos los tipos</option>
            {TEMPLATE_TYPES.map((t) => (
              <option key={t} value={t}>
                {TEMPLATE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            value={jurisdictionFilter}
            onChange={(e) =>
              setJurisdictionFilter(e.target.value as Jurisdiction | "")
            }
            aria-label="Filtrar por jurisdicción"
            className="w-full min-w-0 sm:w-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs sm:text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
          >
            <option value="">Jurisdicción: Todas</option>
            {Object.entries(JURISDICTION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Contenido de cada pestaña */}
      {tab === "firm" && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          {filteredFirm.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <FileText className="mx-auto h-8 w-8 text-[var(--dd-text-muted)]" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  {activeFirm.length === 0
                    ? "Todavía no tienes plantillas propias del despacho"
                    : "Ninguna plantilla propia coincide con el filtro"}
                </p>
                <p className="text-xs text-[var(--dd-text-secondary)] max-w-md mx-auto">
                  {activeFirm.length === 0
                    ? "Crea una plantilla nueva, sube tu modelo en Word (.docx) o duplica cualquiera de las Comunes de Lexora para adaptarla."
                    : "Prueba a limpiar los filtros o el texto de búsqueda."}
                </p>
              </div>
              {activeFirm.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Nueva plantilla</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("common")}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-primary)]"
                  >
                    <span>Ver comunes de Lexora</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {filteredFirm.map((tpl) => (
                <li
                  key={tpl.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--dd-surface-hover)]/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/app/plantillas/${tpl.id}`}
                        className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
                      >
                        {tpl.name}
                      </Link>
                      <Badge
                        tone={tpl.source_kind === "docx" ? "primary" : "info"}
                      >
                        {tpl.source_kind === "docx"
                          ? "Word del despacho"
                          : "Propia del despacho"}
                      </Badge>
                      <Badge tone="neutral">
                        {TEMPLATE_TYPE_LABELS[tpl.template_type]}
                      </Badge>
                      {tpl.jurisdiction && (
                        <Badge tone="neutral">
                          {JURISDICTION_LABELS[tpl.jurisdiction]}
                        </Badge>
                      )}
                    </div>
                    {tpl.description && (
                      <p className="text-xs text-[var(--dd-text-secondary)] line-clamp-1">
                        {tpl.description}
                      </p>
                    )}
                    <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                      {tpl.variables.length} variable(s)
                      {tpl.original_filename
                        ? ` · Archivo: ${tpl.original_filename}`
                        : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/app/plantillas/${tpl.id}`}
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir</span>
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === tpl.id}
                      onClick={() => handleArchive(tpl.id)}
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:border-[var(--dd-border-strong)] hover:text-[var(--dd-text-primary)] min-h-[34px]"
                    >
                      {busyId === tpl.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                      <span>Archivar</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {tab === "common" && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          {filteredCommon.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[var(--dd-text-muted)]">
              No hay plantillas comunes que coincidan con tu búsqueda.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {filteredCommon.map((tpl) => {
                const hasOwnCopy = overriddenCommonKeys.has(tpl.key);
                return (
                  <li
                    key={tpl.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--dd-surface-hover)]/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/app/plantillas/${encodeURIComponent(tpl.id)}`}
                          className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
                        >
                          {tpl.name}
                        </Link>
                        <Badge tone="neutral">
                          {TEMPLATE_TYPE_LABELS[tpl.template_type]}
                        </Badge>
                        {tpl.jurisdiction && (
                          <Badge tone="neutral">
                            {JURISDICTION_LABELS[tpl.jurisdiction]}
                          </Badge>
                        )}
                        {hasOwnCopy && (
                          <Badge tone="success">
                            Usando tu copia propia
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[var(--dd-text-secondary)]">
                        {tpl.description}
                      </p>
                      <p className="flex items-center gap-1.5 text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                        <FileCode2 className="h-3 w-3" />
                        <span>{tpl.variables.length} variables automáticas</span>
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Link
                        href={`/app/plantillas/${encodeURIComponent(tpl.id)}`}
                        className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Abrir</span>
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === tpl.id}
                        onClick={() => handleDuplicateCommon(tpl.id)}
                        className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[34px]"
                      >
                        {busyId === tpl.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CopyPlus className="h-3.5 w-3.5" />
                        )}
                        <span>Duplicar como propia</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {tab === "archived" && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          {filteredArchived.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[var(--dd-text-muted)]">
              No tienes plantillas archivadas. Cuando archives una plantilla que
              ya no uses aparecerá aquí y podrás recuperarla cuando quieras.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {filteredArchived.map((tpl) => (
                <li
                  key={tpl.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/app/plantillas/${tpl.id}`}
                        className="text-sm font-semibold text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                      >
                        {tpl.name}
                      </Link>
                      <Badge tone="neutral">Archivada</Badge>
                      <Badge tone="neutral">
                        {TEMPLATE_TYPE_LABELS[tpl.template_type]}
                      </Badge>
                    </div>
                    {tpl.description && (
                      <p className="text-xs text-[var(--dd-text-muted)]">
                        {tpl.description}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/app/plantillas/${tpl.id}`}
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] min-h-[34px]"
                    >
                      <span>Abrir</span>
                    </Link>
                    <button
                      type="button"
                      disabled={busyId === tpl.id}
                      onClick={() => handleRestore(tpl.id)}
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[34px]"
                    >
                      {busyId === tpl.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Recuperar</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <CreateTextTemplateModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        availableVariables={availableVariables}
      />

      <UploadDocxTemplateModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        availableVariables={availableVariables}
      />
    </div>
  );
}
