"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import type {
  CustomFieldType,
  MatterCustomFieldDefinition,
} from "@/types/database";
import {
  createMatterCustomFieldAction,
  deleteMatterCustomFieldAction,
} from "@/app/actions/matters";

const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Texto",
  number: "Número",
  date: "Fecha",
  select: "Lista desplegable",
  boolean: "Sí / No",
};

interface MatterCustomFieldsModalProps {
  open: boolean;
  onClose: () => void;
  fields: MatterCustomFieldDefinition[];
}

export function MatterCustomFieldsModal({
  open,
  onClose,
  fields,
}: MatterCustomFieldsModalProps) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [fieldType, setFieldType] = useState<CustomFieldType>("text");
  const [optionsText, setOptionsText] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const options =
      fieldType === "select"
        ? optionsText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    if (fieldType === "select" && options.length < 2) {
      setError(
        "Para un campo de lista indica al menos dos opciones separadas por coma."
      );
      return;
    }

    setBusy(true);
    try {
      const res = await createMatterCustomFieldAction({
        label,
        fieldType,
        options,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo añadir el campo.");
        return;
      }
      setLabel("");
      setOptionsText("");
      setFieldType("text");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setError(null);
    try {
      const res = await deleteMatterCustomFieldAction(id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo eliminar el campo.");
        return;
      }
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="matter-custom-fields-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-[580px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <SlidersHorizontal className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="matter-custom-fields-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Campos propios de expedientes ({fields.length}/40)
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Aparecen en el alta/edición, en la ficha, en los filtros y como
                columnas en «Exportar a Excel».
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
          >
            {error}
          </p>
        )}

        <form onSubmit={handleAdd} className="space-y-3" noValidate>
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="space-y-1 sm:col-span-7">
              <label
                htmlFor="mcf-label"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Nombre del nuevo campo *
              </label>
              <input
                id="mcf-label"
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Ej.: Aseguradora, Riesgo procesal, N.º siniestro..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-5">
              <label
                htmlFor="mcf-type"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Tipo de dato
              </label>
              <select
                id="mcf-type"
                value={fieldType}
                onChange={(e) =>
                  setFieldType(e.target.value as CustomFieldType)
                }
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                <option value="text">Texto</option>
                <option value="number">Número</option>
                <option value="date">Fecha</option>
                <option value="select">Lista desplegable</option>
                <option value="boolean">Sí / No</option>
              </select>
            </div>
          </div>

          {fieldType === "select" && (
            <div className="space-y-1">
              <label
                htmlFor="mcf-options"
                className="block text-xs font-medium text-[var(--dd-text-primary)]"
              >
                Opciones separadas por coma *
              </label>
              <input
                id="mcf-options"
                type="text"
                required
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder="Ej.: Bajo, Medio, Alto"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={
                busy ||
                fields.length >= 40 ||
                !label.trim() ||
                (fieldType === "select" && !optionsText.trim())
              }
              aria-busy={busy}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[36px]"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Añadir campo</span>
            </button>
          </div>
        </form>

        <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Campos configurados
          </h3>

          {fields.length === 0 ? (
            <p className="text-xs text-[var(--dd-text-muted)] py-3">
              Todavía no has creado ningún campo propio para expedientes.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]">
              {fields.map((field) => (
                <li
                  key={field.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--dd-text-primary)]">
                      {field.label}
                    </p>
                    <p className="text-[11px] text-[var(--dd-text-muted)]">
                      {FIELD_TYPE_LABELS[field.field_type]}
                      {field.field_type === "select" && field.options.length > 0
                        ? ` · (${field.options.join(", ")})`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === field.id}
                    onClick={() => handleDelete(field.id)}
                    aria-label={`Eliminar campo ${field.label}`}
                    className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                  >
                    {deletingId === field.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
