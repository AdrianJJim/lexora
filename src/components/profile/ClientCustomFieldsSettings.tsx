"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  ClientCustomFieldDefinition,
  CustomFieldType,
} from "@/types/database";
import {
  createClientCustomFieldAction,
  deleteClientCustomFieldAction,
  reorderClientCustomFieldsAction,
  updateClientCustomFieldAction,
} from "@/app/actions/clients";
import {
  CLIENT_CUSTOM_FIELD_SUGGESTIONS,
  CUSTOM_FIELD_TYPE_DESCRIPTIONS,
  CUSTOM_FIELD_TYPE_LABELS,
  formatClientCustomFieldToken,
  generateCustomFieldKey,
  MAX_CLIENT_CUSTOM_FIELDS,
  parseCustomFieldOptions,
  type ClientCustomFieldSuggestion,
} from "@/lib/crm/custom-fields";
import { normalizeSearchText } from "@/lib/crm/constants";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface ClientCustomFieldsSettingsProps {
  initialFields: ClientCustomFieldDefinition[];
  onCountChange?: (count: number) => void;
}

export function ClientCustomFieldsSettings({
  initialFields,
  onCountChange,
}: ClientCustomFieldsSettingsProps) {
  const router = useRouter();
  const [fields, setFields] =
    useState<ClientCustomFieldDefinition[]>(initialFields);

  useEffect(() => {
    setFields(initialFields);
  }, [initialFields]);

  useEffect(() => {
    onCountChange?.(fields.length);
  }, [fields.length, onCountChange]);

  // Formulario de creación
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState<CustomFieldType>("text");
  const [optionsText, setOptionsText] = useState("");
  const [creating, setCreating] = useState(false);

  // Edición inline
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editOptionsText, setEditOptionsText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Reordenación y borrado
  const [reordering, setReordering] = useState(false);
  const [deletingTarget, setDeletingTarget] =
    useState<ClientCustomFieldDefinition | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Filtro y feedback
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const count = fields.length;
  const remaining = Math.max(0, MAX_CLIENT_CUSTOM_FIELDS - count);
  const isAtLimit = count >= MAX_CLIENT_CUSTOM_FIELDS;
  const usagePercent = Math.min(
    100,
    Math.round((count / MAX_CLIENT_CUSTOM_FIELDS) * 100)
  );

  const parsedNewOptions = useMemo(
    () => (fieldType === "select" ? parseCustomFieldOptions(optionsText) : []),
    [fieldType, optionsText]
  );

  const previewKey = useMemo(() => {
    if (!label.trim()) return "";
    return generateCustomFieldKey(
      label,
      fields.map((f) => f.field_key)
    );
  }, [label, fields]);

  const availableSuggestions = useMemo(() => {
    const existingNormalized = new Set(
      fields.map((f) => normalizeSearchText(f.label))
    );
    return CLIENT_CUSTOM_FIELD_SUGGESTIONS.filter(
      (s) => !existingNormalized.has(normalizeSearchText(s.label))
    );
  }, [fields]);

  const filteredFields = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    if (!q) return fields;
    return fields.filter(
      (f) =>
        normalizeSearchText(f.label).includes(q) ||
        normalizeSearchText(f.field_key).includes(q) ||
        normalizeSearchText(CUSTOM_FIELD_TYPE_LABELS[f.field_type]).includes(q)
    );
  }, [fields, searchQuery]);

  function applySuggestion(suggestion: ClientCustomFieldSuggestion) {
    if (isAtLimit) return;
    setError(null);
    setSuccess(null);
    setLabel(suggestion.label);
    setFieldType(suggestion.fieldType);
    setOptionsText(suggestion.options ? suggestion.options.join(", ") : "");
  }

  async function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (isAtLimit) {
      setError(
        `Has alcanzado el límite máximo de ${MAX_CLIENT_CUSTOM_FIELDS} campos propios para clientes.`
      );
      return;
    }

    const cleanLabel = label.trim();
    if (cleanLabel.length < 2) {
      setError("Indica un nombre de al menos 2 caracteres para el campo.");
      return;
    }

    if (fieldType === "select" && parsedNewOptions.length < 2) {
      setError(
        "Para un campo de lista desplegable indica al menos dos opciones distintas separadas por coma."
      );
      return;
    }

    setCreating(true);
    try {
      const res = await createClientCustomFieldAction({
        label: cleanLabel,
        fieldType,
        options: fieldType === "select" ? parsedNewOptions : [],
      });

      if (!res.ok) {
        setError(res.error ?? "No se pudo añadir el campo propio.");
        return;
      }

      if (res.data) {
        setFields((prev) => [...prev, res.data!]);
      }
      setLabel("");
      setFieldType("text");
      setOptionsText("");
      setSuccess(`Campo «${cleanLabel}» añadido a los datos de clientes.`);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  function startEdit(field: ClientCustomFieldDefinition) {
    setError(null);
    setSuccess(null);
    setEditingId(field.id);
    setEditLabel(field.label);
    setEditOptionsText(field.options.join(", "));
  }

  function cancelEdit() {
    setEditingId(null);
    setEditLabel("");
    setEditOptionsText("");
  }

  async function handleSaveEdit(field: ClientCustomFieldDefinition) {
    setError(null);
    setSuccess(null);

    const cleanLabel = editLabel.trim();
    if (cleanLabel.length < 2) {
      setError("El nombre del campo debe tener al menos 2 caracteres.");
      return;
    }

    const nextOptions =
      field.field_type === "select"
        ? parseCustomFieldOptions(editOptionsText)
        : [];

    if (field.field_type === "select" && nextOptions.length < 2) {
      setError(
        "Para un campo de lista indica al menos dos opciones distintas."
      );
      return;
    }

    setSavingEdit(true);
    try {
      const res = await updateClientCustomFieldAction(field.id, {
        label: cleanLabel,
        options: nextOptions,
      });

      if (!res.ok) {
        setError(res.error ?? "No se pudo actualizar el campo.");
        return;
      }

      setFields((prev) =>
        prev.map((item) =>
          item.id === field.id
            ? (res.data ?? {
                ...item,
                label: cleanLabel,
                options: nextOptions,
              })
            : item
        )
      );
      cancelEdit();
      setSuccess(`Campo «${cleanLabel}» actualizado.`);
      router.refresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (
      reordering ||
      targetIndex < 0 ||
      targetIndex >= fields.length ||
      searchQuery.trim() !== ""
    ) {
      return;
    }

    setError(null);
    setSuccess(null);
    const previous = fields;
    const next = [...fields];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    const reindexed = next.map((item, i) => ({ ...item, position: i + 1 }));
    setFields(reindexed);

    setReordering(true);
    try {
      const res = await reorderClientCustomFieldsAction(
        reindexed.map((item) => item.id)
      );
      if (!res.ok) {
        setFields(previous);
        setError(res.error ?? "No se pudo guardar el nuevo orden.");
        return;
      }
      router.refresh();
    } finally {
      setReordering(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingTarget) return;
    setError(null);
    setSuccess(null);
    setDeleting(true);
    try {
      const target = deletingTarget;
      const res = await deleteClientCustomFieldAction(target.id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo eliminar el campo propio.");
        return;
      }
      setFields((prev) => prev.filter((item) => item.id !== target.id));
      if (editingId === target.id) cancelEdit();
      setDeletingTarget(null);
      setSuccess(`Campo «${target.label}» eliminado.`);
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function handleCopyToken(field: ClientCustomFieldDefinition) {
    const token = formatClientCustomFieldToken(field.field_key);
    try {
      await navigator.clipboard.writeText(token);
      setCopiedId(field.id);
      setTimeout(() => {
        setCopiedId((current) => (current === field.id ? null : current));
      }, 2000);
    } catch {
      // Silenciar si el portapapeles no está disponible
    }
  }

  const progressBarTone = isAtLimit
    ? "bg-[var(--dd-danger)]"
    : count >= 35
    ? "bg-[var(--dd-warning)]"
    : "bg-[var(--dd-primary)]";

  return (
    <div className="space-y-6">
      {/* Cabecera de capacidad y contexto */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Campos propios de clientes
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)] max-w-2xl leading-relaxed">
                Define hasta {MAX_CLIENT_CUSTOM_FIELDS} datos adicionales a
                medida de tu despacho. Aparecerán automáticamente en el alta y
                la ficha de cada cliente, en los filtros avanzados, en la
                exportación a Excel y como variables en plantillas de escritos.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start shrink-0">
            <div className="text-right">
              <p className="text-lg font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)] tabular-nums">
                {count} / {MAX_CLIENT_CUSTOM_FIELDS}
              </p>
              <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                {isAtLimit
                  ? "Límite alcanzado"
                  : remaining === 1
                  ? "Queda 1 disponible"
                  : `Quedan ${remaining} disponibles`}
              </p>
            </div>
            <Link
              href="/app/clientes"
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              <span>Ver clientes</span>
              <ExternalLink className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Barra de ocupación */}
        <div
          className="h-1.5 w-full overflow-hidden rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)]"
          role="progressbar"
          aria-label="Campos propios utilizados"
          aria-valuenow={count}
          aria-valuemin={0}
          aria-valuemax={MAX_CLIENT_CUSTOM_FIELDS}
        >
          <div
            className={`h-full rounded-[var(--dd-radius-full)] transition-all duration-200 ${progressBarTone}`}
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-3 text-sm text-[var(--dd-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna izquierda: Crear nuevo campo */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-5 space-y-5 self-start">
          <div className="border-b border-[var(--dd-border-subtle)] pb-3.5 space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Añadir nuevo campo propio
            </h3>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Elige el nombre visible y el tipo de dato que quieres recoger en
              cada ficha de cliente.
            </p>
          </div>

          <form onSubmit={handleCreate} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="settings-cf-label"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Nombre del campo *
              </label>
              <input
                id="settings-cf-label"
                type="text"
                required
                maxLength={60}
                disabled={creating || isAtLimit}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej.: Aseguradora, N.º póliza, Idioma..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none disabled:opacity-60"
              />
              {previewKey && (
                <p className="text-[11px] text-[var(--dd-text-muted)]">
                  Variable para plantillas:{" "}
                  <code className="rounded bg-[var(--dd-surface-raised)] px-1.5 py-0.5 font-mono text-[var(--dd-text-secondary)]">
                    {formatClientCustomFieldToken(previewKey)}
                  </code>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-cf-type"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Tipo de dato
              </label>
              <select
                id="settings-cf-type"
                disabled={creating || isAtLimit}
                value={fieldType}
                onChange={(e) =>
                  setFieldType(e.target.value as CustomFieldType)
                }
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none disabled:opacity-60"
              >
                {(Object.keys(CUSTOM_FIELD_TYPE_LABELS) as CustomFieldType[]).map(
                  (type) => (
                    <option key={type} value={type}>
                      {CUSTOM_FIELD_TYPE_LABELS[type]}
                    </option>
                  )
                )}
              </select>
              <p className="text-[11px] text-[var(--dd-text-muted)]">
                {CUSTOM_FIELD_TYPE_DESCRIPTIONS[fieldType]}
              </p>
            </div>

            {fieldType === "select" && (
              <div className="space-y-2">
                <label
                  htmlFor="settings-cf-options"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Opciones de la lista *
                </label>
                <textarea
                  id="settings-cf-options"
                  rows={2}
                  required
                  disabled={creating || isAtLimit}
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="Separa las opciones por comas o saltos de línea. Ej.: Iguala mensual, Hoja cerrada, Por horas"
                  className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none disabled:opacity-60"
                />
                {parsedNewOptions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedNewOptions.map((opt) => (
                      <span
                        key={opt}
                        className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-0.5 text-[11px] text-[var(--dd-text-secondary)]"
                      >
                        {opt}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                creating ||
                isAtLimit ||
                !label.trim() ||
                (fieldType === "select" && !optionsText.trim())
              }
              aria-busy={creating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Añadiendo campo...</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isAtLimit
                      ? `Límite de ${MAX_CLIENT_CUSTOM_FIELDS} campos alcanzado`
                      : "Añadir campo"}
                  </span>
                </>
              )}
            </button>
          </form>

          {availableSuggestions.length > 0 && !isAtLimit && (
            <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-text-muted)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
                <span>Sugerencias habituales</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableSuggestions.map((sug) => (
                  <button
                    key={sug.label}
                    type="button"
                    onClick={() => applySuggestion(sug)}
                    className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-primary-soft)] hover:text-[var(--dd-primary-text-on-soft)] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>{sug.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Columna derecha: Lista de campos configurados */}
        <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden lg:col-span-7 self-start">
          <div className="flex flex-col gap-3 border-b border-[var(--dd-border-subtle)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Campos configurados ({count}/{MAX_CLIENT_CUSTOM_FIELDS})
              </h3>
              <p className="text-xs text-[var(--dd-text-muted)]">
                El orden que definas aquí se aplica en el formulario y la ficha
                de cliente.
              </p>
            </div>

            {count > 5 && (
              <div className="relative w-full sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dd-text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar campos..."
                  aria-label="Filtrar campos propios"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] py-1.5 pl-8 pr-3 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {count === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Todavía no tienes campos propios configurados
              </p>
              <p className="mx-auto max-w-md text-xs text-[var(--dd-text-secondary)]">
                Crea tu primer campo a la izquierda o pulsa una sugerencia
                habitual para empezar a personalizar los datos de tus clientes.
              </p>
            </div>
          ) : filteredFields.length === 0 ? (
            <div className="px-6 py-10 text-center text-xs text-[var(--dd-text-muted)]">
              Ningún campo coincide con «{searchQuery}».
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {filteredFields.map((field) => {
                const realIndex = fields.findIndex((f) => f.id === field.id);
                const isEditing = editingId === field.id;
                const token = formatClientCustomFieldToken(field.field_key);
                const canReorder = searchQuery.trim() === "";

                return (
                  <li
                    key={field.id}
                    className="px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/35"
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid gap-3 sm:grid-cols-12">
                          <div className="space-y-1 sm:col-span-8">
                            <label
                              htmlFor={`edit-cf-label-${field.id}`}
                              className="block text-xs font-medium text-[var(--dd-text-primary)]"
                            >
                              Nombre visible *
                            </label>
                            <input
                              id={`edit-cf-label-${field.id}`}
                              type="text"
                              required
                              maxLength={60}
                              value={editLabel}
                              onChange={(e) => setEditLabel(e.target.value)}
                              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-4">
                            <span className="block text-xs font-medium text-[var(--dd-text-muted)]">
                              Tipo (fijo)
                            </span>
                            <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-bg)] px-3 py-2 text-xs text-[var(--dd-text-muted)]">
                              {CUSTOM_FIELD_TYPE_LABELS[field.field_type]}
                            </div>
                          </div>
                        </div>

                        {field.field_type === "select" && (
                          <div className="space-y-1">
                            <label
                              htmlFor={`edit-cf-options-${field.id}`}
                              className="block text-xs font-medium text-[var(--dd-text-primary)]"
                            >
                              Opciones (separadas por coma) *
                            </label>
                            <input
                              id={`edit-cf-options-${field.id}`}
                              type="text"
                              required
                              value={editOptionsText}
                              onChange={(e) =>
                                setEditOptionsText(e.target.value)
                              }
                              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={cancelEdit}
                            className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Cancelar</span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              savingEdit ||
                              !editLabel.trim() ||
                              (field.field_type === "select" &&
                                !editOptionsText.trim())
                            }
                            aria-busy={savingEdit}
                            onClick={() => void handleSaveEdit(field)}
                            className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[34px]"
                          >
                            {savingEdit ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Guardar</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-1.5 font-mono text-[11px] font-medium text-[var(--dd-text-muted)] tabular-nums">
                              {realIndex + 1}
                            </span>
                            <p className="text-sm font-semibold text-[var(--dd-text-primary)] truncate">
                              {field.label}
                            </p>
                            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-secondary)]">
                              {CUSTOM_FIELD_TYPE_LABELS[field.field_type]}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--dd-text-muted)]">
                            <button
                              type="button"
                              onClick={() => void handleCopyToken(field)}
                              title="Copiar variable para plantillas de escritos"
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-bg)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] cursor-pointer"
                            >
                              <span>{token}</span>
                              {copiedId === field.id ? (
                                <Check
                                  className="h-3 w-3 text-[var(--dd-success)]"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>

                            {field.field_type === "select" &&
                              field.options.length > 0 && (
                                <span className="truncate">
                                  Opciones: {field.options.join(" · ")}
                                </span>
                              )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                          {canReorder && count > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={reordering || realIndex === 0}
                                onClick={() => void handleMove(realIndex, -1)}
                                aria-label={`Subir campo ${field.label}`}
                                title="Subir posición"
                                className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  reordering || realIndex === fields.length - 1
                                }
                                onClick={() => void handleMove(realIndex, 1)}
                                aria-label={`Bajar campo ${field.label}`}
                                title="Bajar posición"
                                className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => startEdit(field)}
                            aria-label={`Editar campo ${field.label}`}
                            title="Editar nombre u opciones"
                            className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingTarget(field)}
                            aria-label={`Eliminar campo ${field.label}`}
                            title="Eliminar campo"
                            className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deletingTarget)}
        title={`¿Eliminar el campo «${deletingTarget?.label ?? ""}»?`}
        description="El campo dejará de aparecer en los formularios, fichas, filtros y exportaciones de clientes. Las plantillas que usen esta variable pasarán a marcarla como pendiente de completar."
        confirmLabel="Eliminar campo"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) setDeletingTarget(null);
        }}
      />
    </div>
  );
}
