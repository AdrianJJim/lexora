"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import {
  calculateProceduralDeadline,
  COMMON_LEC_PRESETS,
  formatSpanishLongDate,
  type DeadlineUnit,
} from "@/lib/legal/deadlines";
import { JURISDICTION_LABELS } from "@/lib/crm/constants";
import { createDeadlineAction } from "@/app/actions/deadlines";
import type { Jurisdiction, Priority } from "@/types/database";
import type { SimpleMatterOption } from "@/components/documents/DocumentUploadModal";

interface LecCalculatorCardProps {
  matters: SimpleMatterOption[];
  defaultMatterId?: string;
  defaultJurisdiction?: Jurisdiction;
  onSaved: () => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function LecCalculatorCard({
  matters,
  defaultMatterId = "",
  defaultJurisdiction = "civil",
  onSaved,
}: LecCalculatorCardProps) {
  const [jurisdiction, setJurisdiction] =
    useState<Jurisdiction>(defaultJurisdiction);
  const [notificationDate, setNotificationDate] = useState(getTodayIso);
  const [amount, setAmount] = useState(20);
  const [unit, setUnit] = useState<DeadlineUnit>("habiles");
  const [urgentAugustEnabled, setUrgentAugustEnabled] = useState(false);
  const [localHolidayInput, setLocalHolidayInput] = useState("");
  const [localHolidays, setLocalHolidays] = useState<string[]>([]);
  const [showDetails, setShowDetails] = useState(false);

  // Guardar en expediente
  const [saveTitle, setSaveTitle] = useState("Contestación a la demanda");
  const [saveMatterId, setSaveMatterId] = useState(defaultMatterId);
  const [savePriority, setSavePriority] = useState<Priority>("alta");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const calculation = useMemo(() => {
    try {
      return {
        result: calculateProceduralDeadline({
          notificationDate,
          amount: Math.max(1, Math.min(3650, Math.floor(amount || 1))),
          unit,
          urgentAugustEnabled,
          localHolidays,
        }),
        error: null,
      };
    } catch (err) {
      return {
        result: null,
        error:
          err instanceof Error ? err.message : "No se pudo calcular el plazo.",
      };
    }
  }, [notificationDate, amount, unit, urgentAugustEnabled, localHolidays]);

  function applyPreset(preset: (typeof COMMON_LEC_PRESETS)[number]) {
    setAmount(preset.amount);
    setUnit(preset.unit);
    setUrgentAugustEnabled(preset.urgentAugustEnabled);
    setJurisdiction(preset.jurisdiction as Jurisdiction);
    setSaveTitle(preset.label);
    setSaveSuccess(null);
  }

  function addLocalHoliday() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(localHolidayInput)) return;
    if (!localHolidays.includes(localHolidayInput)) {
      setLocalHolidays((prev) => [...prev, localHolidayInput].sort());
    }
    setLocalHolidayInput("");
  }

  async function handleSaveToMatter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (!calculation.result) {
      setSaveError("Revisa los datos de la calculadora antes de guardar.");
      return;
    }

    if (saveTitle.trim().length < 2) {
      setSaveError("Introduce un título para guardar el plazo.");
      return;
    }

    setSaving(true);
    try {
      const res = await createDeadlineAction({
        title: saveTitle.trim(),
        itemType: "plazo",
        matterId: saveMatterId,
        dueDate: calculation.result.dueDate,
        graceDate: calculation.result.graceDate,
        jurisdiction,
        calculationBasis: calculation.result.explanation,
        priority: savePriority,
        notes: `Notificación: ${calculation.result.notificationDate}. ${calculation.result.explanation}`,
      });

      if (!res.ok) {
        setSaveError(res.error ?? "No se pudo guardar el plazo.");
        return;
      }

      setSaveSuccess("Plazo guardado en tu lista de vencimientos.");
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-5 h-fit">
      <div className="flex items-start gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
          <Calculator className="h-4 w-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Calculadora de plazos (LEC)
          </h2>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Cómputo determinista en días hábiles, agosto, Navidad y día de gracia 15:00.
          </p>
        </div>
      </div>

      {/* Presets rápidos */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
          Plazos habituales
        </p>
        <div className="flex flex-wrap gap-1.5">
          {COMMON_LEC_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              title={preset.note}
              className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-text-primary)]"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Controles de cálculo */}
      <div className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="calc-jurisdiction"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Jurisdicción
            </label>
            <select
              id="calc-jurisdiction"
              value={jurisdiction}
              onChange={(e) => setJurisdiction(e.target.value as Jurisdiction)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {Object.entries(JURISDICTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="calc-notif"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Fecha de notificación
            </label>
            <input
              id="calc-notif"
              type="date"
              value={notificationDate}
              onChange={(e) => setNotificationDate(e.target.value)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-3 grid-cols-3">
          <div className="space-y-1">
            <label
              htmlFor="calc-amount"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Cantidad
            </label>
            <input
              id="calc-amount"
              type="number"
              min={1}
              max={3650}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="col-span-2 space-y-1">
            <label
              htmlFor="calc-unit"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Unidad
            </label>
            <select
              id="calc-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as DeadlineUnit)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              <option value="habiles">Días hábiles</option>
              <option value="naturales">Días naturales</option>
              <option value="meses">Meses</option>
              <option value="anios">Años</option>
            </select>
          </div>
        </div>

        <label
          htmlFor="calc-urgent"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2.5 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none"
        >
          <input
            id="calc-urgent"
            type="checkbox"
            checked={urgentAugustEnabled}
            onChange={(e) => setUrgentAugustEnabled(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
          />
          <span>
            <strong className="text-[var(--dd-text-primary)]">
              Actuación urgente (agosto hábil)
            </strong>{" "}
            — art. 131.3 LEC (despidos, tutela de derechos fundamentales, medidas urgentes).
          </span>
        </label>

        {/* Festivos locales opcionales */}
        <div className="space-y-1.5">
          <label
            htmlFor="calc-holiday"
            className="block text-xs font-medium text-[var(--dd-text-secondary)]"
          >
            Añadir festivo autonómico o local{" "}
            <span className="text-[var(--dd-text-muted)]">(opcional)</span>
          </label>
          <div className="flex gap-2">
            <input
              id="calc-holiday"
              type="date"
              value={localHolidayInput}
              onChange={(e) => setLocalHolidayInput(e.target.value)}
              className="flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={addLocalHoliday}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir</span>
            </button>
          </div>
          {localHolidays.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {localHolidays.map((date) => (
                <span
                  key={date}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-0.5 text-[11px] text-[var(--dd-text-secondary)] tabular-nums"
                >
                  {date}
                  <button
                    type="button"
                    onClick={() =>
                      setLocalHolidays((prev) => prev.filter((d) => d !== date))
                    }
                    aria-label={`Quitar festivo ${date}`}
                    className="text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Resultado */}
      {calculation.error ? (
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-3 text-xs text-[var(--dd-danger)]">
          {calculation.error}
        </div>
      ) : calculation.result ? (
        <div className="space-y-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                Vence el
              </p>
              <p className="mt-0.5 text-sm font-semibold capitalize text-[var(--dd-text-primary)] tabular-nums">
                {formatSpanishLongDate(calculation.result.dueDate)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                Día de gracia (art. 135.5 LEC)
              </p>
              <p className="mt-0.5 text-sm font-semibold capitalize text-[var(--dd-text-primary)] tabular-nums">
                {formatSpanishLongDate(calculation.result.graceDate)}{" "}
                <span className="font-normal text-xs text-[var(--dd-text-secondary)]">
                  hasta las 15:00 h
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowDetails((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:underline"
          >
            {showDetails ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>
              Ver fundamento legal y días inhábiles saltados (
              {calculation.result.skippedDays.length})
            </span>
          </button>

          {showDetails && (
            <div className="space-y-2 border-t border-[var(--dd-primary-border)] pt-2.5 text-xs text-[var(--dd-text-secondary)]">
              <p className="leading-relaxed">{calculation.result.explanation}</p>
              {calculation.result.skippedDays.length > 0 && (
                <div className="max-h-32 overflow-y-auto rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-2 space-y-1">
                  {calculation.result.skippedDays.map((day) => (
                    <p key={day.date} className="tabular-nums text-[11px]">
                      <strong className="text-[var(--dd-text-primary)]">
                        {day.date}
                      </strong>{" "}
                      — {day.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          <p className="flex items-start gap-1.5 text-[11px] text-[var(--dd-text-muted)] leading-relaxed">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{calculation.result.legalDisclaimer}</span>
          </p>
        </div>
      ) : null}

      {/* Guardar directamente en expediente */}
      <form
        onSubmit={handleSaveToMatter}
        className="space-y-3 border-t border-[var(--dd-border-subtle)] pt-4"
        noValidate
      >
        <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
          Guardar plazo calculado
        </p>

        {saveError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {saveSuccess && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{saveSuccess}</span>
          </div>
        )}

        <input
          type="text"
          value={saveTitle}
          onChange={(e) => setSaveTitle(e.target.value)}
          placeholder="Título del plazo"
          aria-label="Título del plazo a guardar"
          className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
        />

        <div className="grid gap-2.5 sm:grid-cols-3">
          <select
            value={saveMatterId}
            onChange={(e) => setSaveMatterId(e.target.value)}
            aria-label="Expediente para el plazo"
            className="sm:col-span-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            <option value="">General (sin expediente)</option>
            {matters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.reference_number} · {m.title}
              </option>
            ))}
          </select>

          <select
            value={savePriority}
            onChange={(e) => setSavePriority(e.target.value as Priority)}
            aria-label="Prioridad"
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            <option value="baja">Baja</option>
            <option value="media">Media</option>
            <option value="alta">Alta</option>
            <option value="urgente">Urgente</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={saving || !calculation.result}
          aria-busy={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Guardando plazo...</span>
            </>
          ) : (
            <>
              <BookmarkPlus className="h-4 w-4" />
              <span>Guardar en vencimientos</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
