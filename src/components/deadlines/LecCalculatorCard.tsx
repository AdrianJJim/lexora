"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookmarkPlus,
  Calculator,
  CalendarCog,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Loader2,
  MailCheck,
  Plus,
  X,
} from "lucide-react";
import {
  calculateProceduralDeadline,
  COMMON_LEC_PRESETS,
  formatSpanishLongDate,
  type DeadlineCalculationResult,
  type DeadlineUnit,
} from "@/lib/legal/deadlines";
import { AUTONOMOUS_COMMUNITY_LABELS } from "@/lib/legal/holidays";
import { JURISDICTION_LABELS } from "@/lib/crm/constants";
import { createDeadlineAction } from "@/app/actions/deadlines";
import type { FirmHoliday, Jurisdiction, Priority } from "@/types/database";
import type { SimpleMatterOption } from "@/components/documents/DocumentUploadModal";

interface LecCalculatorCardProps {
  matters: SimpleMatterOption[];
  defaultMatterId?: string;
  defaultJurisdiction?: Jurisdiction;
  autonomousCommunity?: string;
  firmHolidays?: FirmHoliday[];
  /** Modo compacto para incrustar dentro de la ficha de un expediente («Nuevo plazo calculado») */
  embeddedMatterMode?: boolean;
  onSaved: () => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function LecCalculatorCard({
  matters,
  defaultMatterId = "",
  defaultJurisdiction = "civil",
  autonomousCommunity = "",
  firmHolidays = [],
  embeddedMatterMode = false,
  onSaved,
}: LecCalculatorCardProps) {
  const [jurisdiction, setJurisdiction] =
    useState<Jurisdiction>(defaultJurisdiction);
  const [notificationDate, setNotificationDate] = useState(getTodayIso);
  const [amount, setAmount] = useState(20);
  const [unit, setUnit] = useState<DeadlineUnit>("habiles");
  const [urgentAugustEnabled, setUrgentAugustEnabled] = useState(false);

  // Bloque LexNET: «¿Viene de LexNET? Calcula antes la fecha de notificación»
  const [lexnetOpen, setLexnetOpen] = useState(false);
  const [lexnetPutDate, setLexnetPutDate] = useState(getTodayIso);
  const [lexnetSentAfter15h, setLexnetSentAfter15h] = useState(false);
  const [lexnetViaProcurator, setLexnetViaProcurator] = useState(true);
  const [lexnetAccessedDate, setLexnetAccessedDate] = useState("");

  // Festivo puntual adicional (además de los guardados en el despacho)
  const [localHolidayInput, setLocalHolidayInput] = useState("");
  const [localHolidays, setLocalHolidays] = useState<string[]>([]);
  const [showAdHocHoliday, setShowAdHocHoliday] = useState(false);
  const [showSkippedDetails, setShowSkippedDetails] = useState(false);

  // Resultado calculado (se muestra al pulsar «Calcular» o de inicio para agilizar)
  const [calculatedResult, setCalculatedResult] = useState<{
    result: DeadlineCalculationResult | null;
    error: string | null;
  } | null>(null);

  // Guardar en expediente
  const [saveTitle, setSaveTitle] = useState(
    embeddedMatterMode ? "" : "Contestación a la demanda"
  );
  const [saveMatterId, setSaveMatterId] = useState(defaultMatterId);
  const [savePriority, setSavePriority] = useState<Priority>("alta");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  const isNonJudicial =
    jurisdiction === "administrativa" || jurisdiction === "extrajudicial";

  function runCalculation(): {
    result: DeadlineCalculationResult | null;
    error: string | null;
  } {
    try {
      const res = calculateProceduralDeadline({
        notificationDate: lexnetOpen ? lexnetPutDate : notificationDate,
        amount: Math.max(1, Math.min(3650, Math.floor(amount || 1))),
        unit,
        jurisdiction,
        urgentAugustEnabled,
        autonomousCommunity,
        firmHolidays,
        localHolidays,
        lexnet: lexnetOpen
          ? {
              putAtDisposalDate: lexnetPutDate,
              sentAfter15h: lexnetSentAfter15h,
              accessedDate: lexnetViaProcurator
                ? undefined
                : lexnetAccessedDate.trim() || undefined,
              viaProcurator: lexnetViaProcurator,
            }
          : null,
      });
      return { result: res, error: null };
    } catch (err) {
      return {
        result: null,
        error:
          err instanceof Error ? err.message : "No se pudo calcular el plazo.",
      };
    }
  }

  // Cálculo reactivo de respaldo para que si el usuario cambia parámetros tras calcular vea siempre el dato vigente
  const liveCalculation = useMemo(() => {
    return runCalculation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    notificationDate,
    amount,
    unit,
    jurisdiction,
    urgentAugustEnabled,
    autonomousCommunity,
    firmHolidays,
    localHolidays,
    lexnetOpen,
    lexnetPutDate,
    lexnetSentAfter15h,
    lexnetViaProcurator,
    lexnetAccessedDate,
  ]);

  const activeCalc = calculatedResult ?? liveCalculation;

  function handleCalculateClick() {
    setSaveError(null);
    setSaveSuccess(null);
    const computed = runCalculation();
    setCalculatedResult(computed);
  }

  function applyPreset(preset: (typeof COMMON_LEC_PRESETS)[number]) {
    setAmount(preset.amount);
    setUnit(preset.unit);
    setUrgentAugustEnabled(preset.urgentAugustEnabled);
    setJurisdiction(preset.jurisdiction);
    setSaveTitle(preset.label);
    setCalculatedResult(null);
    setSaveSuccess(null);
  }

  function addLocalHoliday() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(localHolidayInput)) return;
    if (!localHolidays.includes(localHolidayInput)) {
      setLocalHolidays((prev) => [...prev, localHolidayInput].sort());
    }
    setLocalHolidayInput("");
    setCalculatedResult(null);
  }

  async function handleSaveToMatter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const computed = runCalculation();
    setCalculatedResult(computed);

    if (!computed.result) {
      setSaveError(
        computed.error ?? "Revisa los datos de la calculadora antes de guardar."
      );
      return;
    }

    if (saveTitle.trim().length < 2) {
      setSaveError("Escribe qué hay que presentar o el nombre del plazo.");
      return;
    }

    const targetMatterId = embeddedMatterMode ? defaultMatterId : saveMatterId;

    setSaving(true);
    try {
      const res = await createDeadlineAction({
        title: saveTitle.trim(),
        itemType: "plazo",
        matterId: targetMatterId,
        dueDate: computed.result.dueDate,
        graceDate: computed.result.graceDate ?? "",
        jurisdiction,
        calculationBasis: computed.result.explanation,
        priority: savePriority,
        notes: `Notificación: ${computed.result.notificationDate}. ${computed.result.explanation}`,
      });

      if (!res.ok) {
        setSaveError(res.error ?? "No se pudo guardar el plazo.");
        return;
      }

      setSaveSuccess("Plazo guardado en tu lista de vencimientos.");
      if (embeddedMatterMode) {
        setSaveTitle("");
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const ccLabel = autonomousCommunity
    ? AUTONOMOUS_COMMUNITY_LABELS[autonomousCommunity]
    : "";

  const nonWeekendSkipped =
    activeCalc.result?.skippedDays.filter((d) => d.category !== "weekend") ?? [];

  return (
    <section className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-5 h-fit">
      <div className="flex items-start justify-between gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
            <Calculator className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              {embeddedMatterMode
                ? "Nuevo plazo calculado"
                : "Calculadora de plazos"}
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              {embeddedMatterMode
                ? `Usa el calendario de ${JURISDICTION_LABELS[jurisdiction]} y los festivos del despacho.`
                : "Calendario procesal español: fines de semana, festivos, agosto, Navidad y día de gracia 15:00."}
            </p>
          </div>
        </div>
      </div>

      {/* Presets rápidos (solo en vista principal) */}
      {!embeddedMatterMode && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Atajos frecuentes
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
      )}

      {/* Controles de cálculo */}
      <div className="space-y-3.5">
        {embeddedMatterMode && (
          <div className="space-y-1">
            <label
              htmlFor="calc-embedded-title"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Qué hay que presentar *
            </label>
            <input
              id="calc-embedded-title"
              type="text"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder="Ej.: Contestar a la reconvención"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label
              htmlFor="calc-jurisdiction"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Jurisdicción
            </label>
            <select
              id="calc-jurisdiction"
              value={jurisdiction}
              onChange={(e) => {
                setJurisdiction(e.target.value as Jurisdiction);
                setCalculatedResult(null);
              }}
              className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
            >
              {Object.entries(JURISDICTION_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0 space-y-1">
            <label
              htmlFor="calc-notif"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Fecha de notificación *
            </label>
            <input
              id="calc-notif"
              type="date"
              disabled={lexnetOpen}
              value={
                lexnetOpen && activeCalc.result?.lexnetResult
                  ? activeCalc.result.lexnetResult.notificationDate
                  : notificationDate
              }
              onChange={(e) => {
                setNotificationDate(e.target.value);
                setCalculatedResult(null);
              }}
              className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none disabled:opacity-60 min-h-[40px]"
            />
          </div>
        </div>

        {/* Bloque plegable: ¿Viene de LexNET? */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              setLexnetOpen((prev) => !prev);
              setCalculatedResult(null);
            }}
            aria-expanded={lexnetOpen}
            className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <MailCheck
                className="h-3.5 w-3.5 text-[var(--dd-primary)] shrink-0"
                aria-hidden="true"
              />
              <span>
                ¿Viene de LexNET? Calcula antes la fecha de notificación
              </span>
            </span>
            {lexnetOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-[var(--dd-text-muted)] shrink-0" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--dd-text-muted)] shrink-0" />
            )}
          </button>

          {lexnetOpen && (
            <div className="border-t border-[var(--dd-border-subtle)] p-3 space-y-3 bg-[var(--dd-surface)]">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="lexnet-put-date"
                    className="block text-[11px] font-medium text-[var(--dd-text-secondary)]"
                  >
                    Puesta a disposición *
                  </label>
                  <input
                    id="lexnet-put-date"
                    type="date"
                    value={lexnetPutDate}
                    onChange={(e) => {
                      setLexnetPutDate(e.target.value);
                      setCalculatedResult(null);
                    }}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="lexnet-hour"
                    className="block text-[11px] font-medium text-[var(--dd-text-secondary)]"
                  >
                    Hora de remisión
                  </label>
                  <select
                    id="lexnet-hour"
                    value={lexnetSentAfter15h ? "after" : "before"}
                    onChange={(e) => {
                      setLexnetSentAfter15h(e.target.value === "after");
                      setCalculatedResult(null);
                    }}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    <option value="before">Antes de las 15:00 h</option>
                    <option value="after">Después de las 15:00 h</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="lexnet-channel"
                    className="block text-[11px] font-medium text-[var(--dd-text-secondary)]"
                  >
                    Recepción
                  </label>
                  <select
                    id="lexnet-channel"
                    value={lexnetViaProcurator ? "procurator" : "direct"}
                    onChange={(e) => {
                      setLexnetViaProcurator(e.target.value === "procurator");
                      setCalculatedResult(null);
                    }}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    <option value="procurator">
                      A través de procurador (art. 151.2 LEC)
                    </option>
                    <option value="direct">
                      Recepción directa (art. 162.2 LEC)
                    </option>
                  </select>
                </div>

                {!lexnetViaProcurator && (
                  <div className="space-y-1">
                    <label
                      htmlFor="lexnet-access-date"
                      className="block text-[11px] font-medium text-[var(--dd-text-secondary)]"
                    >
                      Fecha de acceso{" "}
                      <span className="text-[var(--dd-text-muted)]">
                        (si accediste)
                      </span>
                    </label>
                    <input
                      id="lexnet-access-date"
                      type="date"
                      value={lexnetAccessedDate}
                      onChange={(e) => {
                        setLexnetAccessedDate(e.target.value);
                        setCalculatedResult(null);
                      }}
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {activeCalc.result?.lexnetResult && (
                <div className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-info-border)] bg-[var(--dd-info-soft)] px-3 py-2 text-xs">
                  <p className="font-semibold text-[var(--dd-text-primary)]">
                    Notificación practicada el{" "}
                    <span className="capitalize tabular-nums">
                      {formatSpanishLongDate(
                        activeCalc.result.lexnetResult.notificationDate
                      )}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--dd-text-secondary)] leading-relaxed">
                    {activeCalc.result.lexnetResult.explanation}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-3 grid-cols-3">
          <div className="space-y-1">
            <label
              htmlFor="calc-amount"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Cantidad *
            </label>
            <input
              id="calc-amount"
              type="number"
              min={1}
              max={3650}
              value={amount}
              onChange={(e) => {
                setAmount(Number(e.target.value));
                setCalculatedResult(null);
              }}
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
              onChange={(e) => {
                setUnit(e.target.value as DeadlineUnit);
                setCalculatedResult(null);
              }}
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
          className={`flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2.5 text-xs text-[var(--dd-text-secondary)] select-none ${
            isNonJudicial ? "opacity-60" : "cursor-pointer"
          }`}
        >
          <input
            id="calc-urgent"
            type="checkbox"
            disabled={isNonJudicial}
            checked={isNonJudicial ? true : urgentAugustEnabled}
            onChange={(e) => {
              setUrgentAugustEnabled(e.target.checked);
              setCalculatedResult(null);
            }}
            className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer disabled:cursor-not-allowed"
          />
          <span>
            <strong className="text-[var(--dd-text-primary)]">
              Actuación urgente, agosto hábil
            </strong>{" "}
            —{" "}
            {isNonJudicial
              ? "En vía administrativa (Ley 39/2015) y extrajudicial agosto siempre es hábil."
              : "Despidos, tutela de derechos fundamentales, instrucción penal y actuaciones del art. 131.2 LEC."}
          </span>
        </label>

        {/* Estado de festivos del despacho + acceso rápido a Ajustes */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2.5 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[var(--dd-text-secondary)]">
              Calendario:{" "}
              <strong className="text-[var(--dd-text-primary)]">
                Nacionales
                {ccLabel ? ` + ${ccLabel}` : ""}
                {firmHolidays.length > 0
                  ? ` + ${firmHolidays.length} del despacho`
                  : ""}
              </strong>
            </span>
            <Link
              href="/app/perfil?tab=festivos"
              className="inline-flex items-center gap-1 font-semibold text-[var(--dd-primary)] hover:underline"
            >
              <CalendarCog className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Festivos</span>
            </Link>
          </div>
          {(!ccLabel || firmHolidays.length === 0) && (
            <p className="text-[11px] text-[var(--dd-text-muted)] leading-relaxed">
              {!ccLabel
                ? "No has indicado la comunidad autónoma del despacho: solo se aplican festivos nacionales."
                : "Los festivos locales de tu partido judicial no vienen cargados por defecto; añádelos en Ajustes → Festivos."}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowAdHocHoliday((prev) => !prev)}
            className="text-[11px] font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)] underline"
          >
            {showAdHocHoliday
              ? "Ocultar festivo puntual"
              : "+ Añadir festivo puntual solo para este cálculo"}
          </button>

          {showAdHocHoliday && (
            <div className="space-y-1.5 pt-1">
              <div className="flex gap-2">
                <input
                  id="calc-holiday"
                  type="date"
                  value={localHolidayInput}
                  onChange={(e) => setLocalHolidayInput(e.target.value)}
                  className="min-w-0 flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addLocalHoliday}
                  className="inline-flex shrink-0 items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Añadir</span>
                </button>
              </div>
              {localHolidays.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {localHolidays.map((date) => (
                    <span
                      key={date}
                      className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-0.5 text-[11px] text-[var(--dd-text-secondary)] tabular-nums"
                    >
                      {date}
                      <button
                        type="button"
                        onClick={() =>
                          setLocalHolidays((prev) =>
                            prev.filter((d) => d !== date)
                          )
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
          )}
        </div>

        {/* Botón explícito Calcular (sin guardar) */}
        {!embeddedMatterMode && (
          <button
            type="button"
            onClick={handleCalculateClick}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-4 py-2 text-sm font-semibold text-[var(--dd-primary-text-on-soft)] transition-colors hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)] min-h-[40px]"
          >
            <Calculator className="h-4 w-4" aria-hidden="true" />
            <span>Calcular</span>
          </button>
        )}
      </div>

      {/* Resultado */}
      {activeCalc.error ? (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-3 text-xs text-[var(--dd-danger)]"
        >
          {activeCalc.error}
        </div>
      ) : activeCalc.result ? (
        <div className="space-y-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                Vence el
              </p>
              <p className="mt-0.5 text-sm font-semibold capitalize text-[var(--dd-text-primary)] tabular-nums">
                {formatSpanishLongDate(activeCalc.result.dueDate)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                Día de gracia (art. 135.5 LEC)
              </p>
              {activeCalc.result.graceDate ? (
                <p className="mt-0.5 text-sm font-semibold capitalize text-[var(--dd-text-primary)] tabular-nums">
                  {formatSpanishLongDate(activeCalc.result.graceDate)}{" "}
                  <span className="font-normal text-xs text-[var(--dd-text-secondary)]">
                    hasta las 15:00 h
                  </span>
                </p>
              ) : (
                <p className="mt-0.5 text-xs font-medium text-[var(--dd-text-secondary)]">
                  No aplica en {JURISDICTION_LABELS[activeCalc.result.jurisdiction]}
                </p>
              )}
            </div>
          </div>

          <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed border-t border-[var(--dd-primary-border)] pt-2.5">
            {activeCalc.result.explanation}
          </p>

          {/* Días inhábiles saltados: destaca festivos y periodos aparte de fines de semana */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowSkippedDetails((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:underline"
            >
              {showSkippedDetails ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              <span>
                Días inhábiles saltados:{" "}
                {activeCalc.result.skippedHolidaysCount} festivos/periodos ·{" "}
                {activeCalc.result.skippedWeekendsCount} fines de semana
              </span>
            </button>

            {nonWeekendSkipped.length > 0 && !showSkippedDetails && (
              <div className="flex flex-wrap gap-1.5">
                {nonWeekendSkipped.slice(0, 4).map((day) => (
                  <span
                    key={day.date}
                    className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-[11px] text-[var(--dd-text-secondary)] tabular-nums"
                  >
                    <strong className="text-[var(--dd-text-primary)]">
                      {day.date}
                    </strong>{" "}
                    · {day.reason}
                  </span>
                ))}
                {nonWeekendSkipped.length > 4 && (
                  <span className="text-[11px] text-[var(--dd-text-muted)] self-center">
                    +{nonWeekendSkipped.length - 4} más
                  </span>
                )}
              </div>
            )}

            {showSkippedDetails && activeCalc.result.skippedDays.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-2.5 space-y-1">
                {activeCalc.result.skippedDays.map((day) => (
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

          {activeCalc.result.usesProvisionalYear && (
            <p className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--dd-warning)]">
              Atención: el cálculo alcanza años futuros cuyos festivos figuran como «previsto: confirmar con el BOE».
            </p>
          )}

          <p className="flex items-start gap-1.5 text-[11px] text-[var(--dd-text-muted)] leading-relaxed">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{activeCalc.result.legalDisclaimer}</span>
          </p>
        </div>
      ) : null}

      {/* Guardar directamente en expediente */}
      <form
        onSubmit={handleSaveToMatter}
        className="space-y-3 border-t border-[var(--dd-border-subtle)] pt-4"
        noValidate
      >
        {!embeddedMatterMode && (
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Guardar en su expediente
          </p>
        )}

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

        {!embeddedMatterMode && (
          <>
            <div className="space-y-1">
              <label
                htmlFor="calc-save-title"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Qué hay que presentar *
              </label>
              <input
                id="calc-save-title"
                type="text"
                required
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                placeholder="Ej.: Contestar a la reconvención"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              <select
                value={saveMatterId}
                onChange={(e) => setSaveMatterId(e.target.value)}
                aria-label="Elige expediente"
                className="w-full min-w-0 sm:col-span-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
              >
                <option value="">Elige expediente (en curso)</option>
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
                className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
              >
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
                <option value="urgente">Urgente</option>
              </select>
            </div>
          </>
        )}

        <button
          type="submit"
          disabled={saving || !activeCalc.result || !saveTitle.trim()}
          aria-busy={saving}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Guardando plazo...</span>
            </>
          ) : (
            <>
              <BookmarkPlus className="h-4 w-4" />
              <span>
                {embeddedMatterMode ? "Calcular y guardar" : "Guardar plazo"}
              </span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
