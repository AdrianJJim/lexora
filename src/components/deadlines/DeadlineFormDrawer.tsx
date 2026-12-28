"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import {
  createDeadlineAction,
  updateDeadlineAction,
} from "@/app/actions/deadlines";
import { deadlineSchema } from "@/lib/validation/deadlines";
import type {
  Deadline,
  DeadlineType,
  Priority,
} from "@/types/database";
import type { SimpleMatterOption } from "@/components/documents/DocumentUploadModal";

interface DeadlineFormDrawerProps {
  open: boolean;
  deadline?: Deadline | null;
  matters: SimpleMatterOption[];
  defaultMatterId?: string;
  defaultType?: DeadlineType;
  defaultDueDate?: string;
  defaultTitle?: string;
  defaultPriority?: Priority;
  defaultNotes?: string;
  onClose: () => void;
  onSaved?: () => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DeadlineFormDrawer({
  open,
  deadline,
  matters,
  defaultMatterId = "",
  defaultType = "tarea",
  defaultDueDate,
  defaultTitle = "",
  defaultPriority = "media",
  defaultNotes = "",
  onClose,
  onSaved,
}: DeadlineFormDrawerProps) {
  const isEditing = Boolean(deadline);

  const [title, setTitle] = useState("");
  const [itemType, setItemType] = useState<DeadlineType>(defaultType);
  const [matterId, setMatterId] = useState(defaultMatterId);
  const [dueDate, setDueDate] = useState(getTodayIso);
  const [graceDate, setGraceDate] = useState("");
  const [priority, setPriority] = useState<Priority>("media");
  const [notes, setNotes] = useState("");
  const [completed, setCompleted] = useState(false);
  const [visibleToClient, setVisibleToClient] = useState(
    defaultType === "plazo" && Boolean(defaultMatterId)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (deadline) {
      setTitle(deadline.title);
      setItemType(deadline.item_type);
      setMatterId(deadline.matter_id ?? "");
      setDueDate(deadline.due_date);
      setGraceDate(deadline.grace_date ?? "");
      setPriority(deadline.priority);
      setNotes(deadline.notes);
      setCompleted(deadline.status === "completado");
      setVisibleToClient(Boolean(deadline.visible_to_client));
    } else {
      setTitle(defaultTitle);
      setItemType(defaultType);
      setMatterId(defaultMatterId);
      setDueDate(defaultDueDate || getTodayIso());
      setGraceDate("");
      setPriority(defaultPriority);
      setNotes(defaultNotes);
      setCompleted(false);
      setVisibleToClient(defaultType === "plazo" && Boolean(defaultMatterId));
    }
  }, [
    open,
    deadline,
    defaultMatterId,
    defaultType,
    defaultDueDate,
    defaultTitle,
    defaultPriority,
    defaultNotes,
  ]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      title,
      itemType,
      matterId,
      dueDate,
      graceDate,
      jurisdiction: deadline?.jurisdiction || "civil",
      calculationBasis: deadline?.calculation_basis || "",
      priority,
      ...(deadline
        ? { status: completed ? ("completado" as const) : ("pendiente" as const) }
        : {}),
      notes,
      visibleToClient: Boolean(visibleToClient && matterId),
    };

    const parsed = deadlineSchema.safeParse(payload);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del formulario."
      );
      return;
    }

    setLoading(true);
    try {
      const result = deadline
        ? await updateDeadlineAction(deadline.id, parsed.data)
        : await createDeadlineAction(parsed.data);

      if (!result.ok) {
        setError(result.error ?? "No se pudo guardar.");
        return;
      }

      onSaved?.();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar plazo o tarea" : "Nuevo plazo o tarea"}
      description="Asocia vencimientos o tareas a un expediente para recibir alertas en Inicio."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="dl-title"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Título *
          </label>
          <input
            id="dl-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Descripción breve del plazo o tarea"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="dl-type"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Tipo
            </label>
            <select
              id="dl-type"
              value={itemType}
              onChange={(e) => setItemType(e.target.value as DeadlineType)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              <option value="plazo">Plazo procesal</option>
              <option value="tarea">Tarea del despacho</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="dl-priority"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Prioridad
            </label>
            <select
              id="dl-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              <option value="baja">Baja</option>
              <option value="media">Media</option>
              <option value="alta">Alta</option>
              <option value="urgente">Urgente</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="dl-due"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Fecha de vencimiento *
            </label>
            <input
              id="dl-due"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="dl-grace"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Día de gracia 15:00{" "}
              <span className="text-[var(--dd-text-muted)]">(opcional)</span>
            </label>
            <input
              id="dl-grace"
              type="date"
              value={graceDate}
              onChange={(e) => setGraceDate(e.target.value)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="dl-matter"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Expediente vinculado
          </label>
          <select
            id="dl-matter"
            value={matterId}
            onChange={(e) => setMatterId(e.target.value)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            <option value="">General (sin expediente)</option>
            {matters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.reference_number} · {m.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="dl-notes"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Notas
          </label>
          <textarea
            id="dl-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalles adicionales o recordatorios"
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        {isEditing && (
          <label
            htmlFor="dl-completed"
            className={`flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border px-3.5 py-3 text-xs transition-colors cursor-pointer select-none ${
              completed
                ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-text-secondary)]"
                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)]"
            }`}
          >
            <input
              id="dl-completed"
              type="checkbox"
              checked={completed}
              onChange={(e) => setCompleted(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-success)]"
            />
            <span>
              <strong className="text-[var(--dd-text-primary)]">
                Cumplido
              </strong>
              <br />
              {completed
                ? "Desmárcala para volver a dejar este plazo o tarea como pendiente."
                : "Márcala si este plazo o tarea ya se ha presentado o completado."}
            </span>
          </label>
        )}

        <label className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-3 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={visibleToClient && Boolean(matterId)}
            disabled={!matterId}
            onChange={(e) => setVisibleToClient(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)] disabled:opacity-40"
          />
          <span>
            <strong className="text-[var(--dd-text-primary)]">
              Mostrar al cliente en su portal
            </strong>
            <br />
            {matterId
              ? "Desmárcala si esta cita o tarea es privada del despacho."
              : "Vincula primero un expediente para poder mostrar esta cita en el portal."}
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !title.trim() || !dueDate}
            aria-busy={loading}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isEditing ? "Guardar cambios" : "Guardar"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
