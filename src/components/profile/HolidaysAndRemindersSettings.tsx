"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Info,
  Loader2,
  MapPin,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import type {
  DeadlineReminderConfig,
  FirmHoliday,
  HolidayScope,
} from "@/types/database";
import {
  AUTONOMOUS_COMMUNITIES,
  BOE_CONFIRMED_MAX_YEAR,
  getHolidaysForYear,
} from "@/lib/legal/holidays";
import { formatShortDate } from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import {
  addFirmHolidayAction,
  deleteFirmHolidayAction,
  updateDeadlineRemindersAction,
  updateFirmCommunityAction,
} from "@/app/actions/holidays";

interface HolidaysAndRemindersSettingsProps {
  initialAutonomousCommunity: string;
  initialFirmHolidays: FirmHoliday[];
  initialReminderConfig: DeadlineReminderConfig;
}

const SELECTABLE_YEARS = [2025, 2026, 2027, 2028, 2029];

export function HolidaysAndRemindersSettings({
  initialAutonomousCommunity,
  initialFirmHolidays,
  initialReminderConfig,
}: HolidaysAndRemindersSettingsProps) {
  const router = useRouter();

  const [community, setCommunity] = useState(initialAutonomousCommunity);
  const [communitySaving, setCommunitySaving] = useState(false);
  const [communityMsg, setCommunityMsg] = useState<string | null>(null);
  const [communityErr, setCommunityErr] = useState<string | null>(null);

  const [firmHolidays, setFirmHolidays] =
    useState<FirmHoliday[]>(initialFirmHolidays);
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const y = new Date().getFullYear();
    return SELECTABLE_YEARS.includes(y) ? y : 2026;
  });

  // Formulario añadir festivo
  const [newDate, setNewDate] = useState("");
  const [newName, setNewName] = useState("");
  const [newScope, setNewScope] = useState<HolidayScope>("local");
  const [addingHoliday, setAddingHoliday] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [holidayErr, setHolidayErr] = useState<string | null>(null);
  const [holidayMsg, setHolidayMsg] = useState<string | null>(null);

  // Recordatorios
  const [morningEnabled, setMorningEnabled] = useState(
    initialReminderConfig.morning_digest_enabled
  );
  const [morningTime, setMorningTime] = useState(
    initialReminderConfig.morning_digest_time
  );
  const [sevenDayEnabled, setSevenDayEnabled] = useState(
    initialReminderConfig.seven_day_alert_enabled
  );
  const [overdueEnabled, setOverdueEnabled] = useState(
    initialReminderConfig.overdue_alert_enabled
  );
  const [remindersSaving, setRemindersSaving] = useState(false);
  const [remindersErr, setRemindersErr] = useState<string | null>(null);
  const [remindersMsg, setRemindersMsg] = useState<string | null>(null);

  const yearHolidays = useMemo(
    () => getHolidaysForYear(selectedYear, community, firmHolidays),
    [selectedYear, community, firmHolidays]
  );

  async function handleSaveCommunity() {
    setCommunityErr(null);
    setCommunityMsg(null);
    setCommunitySaving(true);
    try {
      const res = await updateFirmCommunityAction(community);
      if (!res.ok) {
        setCommunityErr(
          res.error ?? "No se pudo guardar la comunidad autónoma."
        );
        return;
      }
      setCommunityMsg(
        community
          ? "Comunidad autónoma guardada. Sus festivos se aplican ya en todo el despacho."
          : "Comunidad autónoma despejada. Se aplicarán solo festivos nacionales y los locales que añadas."
      );
      router.refresh();
    } finally {
      setCommunitySaving(false);
    }
  }

  async function handleAddHoliday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHolidayErr(null);
    setHolidayMsg(null);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      setHolidayErr("Selecciona una fecha válida para el festivo.");
      return;
    }
    if (newName.trim().length < 2) {
      setHolidayErr("Escribe el nombre del festivo (ej. San Isidro).");
      return;
    }

    setAddingHoliday(true);
    try {
      const res = await addFirmHolidayAction({
        holidayDate: newDate,
        name: newName.trim(),
        scope: newScope,
      });
      if (!res.ok || !res.data) {
        setHolidayErr(res.error ?? "No se pudo añadir el festivo.");
        return;
      }

      const added = res.data;
      setFirmHolidays((prev) =>
        [
          ...prev.filter((item) => item.holiday_date !== added.holiday_date),
          added,
        ].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
      );

      const addedYear = Number(added.holiday_date.slice(0, 4));
      if (SELECTABLE_YEARS.includes(addedYear)) {
        setSelectedYear(addedYear);
      }

      setNewDate("");
      setNewName("");
      setNewScope("local");
      setHolidayMsg(
        `Festivo «${added.name}» añadido. Desde ahora la calculadora lo salta en todo el despacho.`
      );
      router.refresh();
    } finally {
      setAddingHoliday(false);
    }
  }

  async function handleRemoveHoliday(holidayId: string) {
    setHolidayErr(null);
    setHolidayMsg(null);
    setRemovingId(holidayId);
    try {
      const res = await deleteFirmHolidayAction(holidayId);
      if (!res.ok) {
        setHolidayErr(res.error ?? "No se pudo quitar el festivo.");
        return;
      }
      setFirmHolidays((prev) => prev.filter((h) => h.id !== holidayId));
      setHolidayMsg("Festivo eliminado del calendario del despacho.");
      router.refresh();
    } finally {
      setRemovingId(null);
    }
  }

  async function handleSaveReminders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRemindersErr(null);
    setRemindersMsg(null);
    setRemindersSaving(true);
    try {
      const res = await updateDeadlineRemindersAction({
        morning_digest_enabled: morningEnabled,
        morning_digest_time: morningTime,
        seven_day_alert_enabled: sevenDayEnabled,
        overdue_alert_enabled: overdueEnabled,
      });
      if (!res.ok) {
        setRemindersErr(
          res.error ?? "No se pudieron guardar los recordatorios."
        );
        return;
      }
      setRemindersMsg("Preferencias de recordatorios actualizadas.");
      router.refresh();
    } finally {
      setRemindersSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Columna izquierda: Calendario procesal: festivos */}
      <section className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 lg:col-span-7 space-y-5 sm:space-y-6">
        <div className="flex items-start gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
          <CalendarDays
            className="mt-0.5 h-5 w-5 text-[var(--dd-primary)] shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Calendario procesal: festivos
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Vienen cargados los festivos nacionales y los de la comunidad autónoma del despacho. Añade aquí los festivos locales de tu partido judicial.
            </p>
          </div>
        </div>

        {/* Selector de Comunidad Autónoma */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
            <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Comunidad Autónoma del despacho
            </h3>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <select
              value={community}
              onChange={(e) => setCommunity(e.target.value)}
              aria-label="Comunidad Autónoma del despacho"
              className="w-full min-w-0 flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
            >
              <option value="">Sin especificar (solo festivos nacionales)</option>
              {AUTONOMOUS_COMMUNITIES.map((cc) => (
                <option key={cc.code} value={cc.code}>
                  {cc.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={communitySaving}
              onClick={handleSaveCommunity}
              className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
            >
              {communitySaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>Guardar comunidad</span>
            </button>
          </div>

          {communityErr && (
            <p className="text-xs text-[var(--dd-danger)]">{communityErr}</p>
          )}
          {communityMsg && (
            <p className="text-xs text-[var(--dd-success)]">{communityMsg}</p>
          )}
        </div>

        {/* Añadir festivo local o autonómico */}
        <form
          onSubmit={handleAddHoliday}
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 sm:p-4 space-y-3"
          noValidate
        >
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Añadir festivo del partido judicial
          </p>

          {holidayErr && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{holidayErr}</span>
            </div>
          )}

          {holidayMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2 text-xs text-[var(--dd-success)]"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{holidayMsg}</span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-12">
            <div className="min-w-0 sm:col-span-4 space-y-1">
              <label
                htmlFor="fh-date"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Fecha *
              </label>
              <input
                id="fh-date"
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
              />
            </div>

            <div className="min-w-0 sm:col-span-5 space-y-1">
              <label
                htmlFor="fh-name"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Nombre del festivo *
              </label>
              <input
                id="fh-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej.: San Isidro (Madrid)"
                className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
              />
            </div>

            <div className="min-w-0 sm:col-span-3 space-y-1">
              <label
                htmlFor="fh-scope"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Ámbito
              </label>
              <select
                id="fh-scope"
                value={newScope}
                onChange={(e) => setNewScope(e.target.value as HolidayScope)}
                className="w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
              >
                <option value="local">Local</option>
                <option value="autonomico">Autonómico</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-[var(--dd-text-muted)]">
              Los festivos añadidos se aplican automáticamente en los cálculos de todo el despacho y de Lexor IA.
            </p>
            <button
              type="submit"
              disabled={addingHoliday || !newDate || !newName.trim()}
              aria-busy={addingHoliday}
              className="inline-flex w-full sm:w-auto shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
            >
              {addingHoliday ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Añadir festivo</span>
            </button>
          </div>
        </form>

        {/* Listado anual de festivos */}
        <div className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Festivos activos en {selectedYear}{" "}
              <span className="font-normal text-[var(--dd-text-muted)] tabular-nums">
                ({yearHolidays.length})
              </span>
            </h3>

            <div className="grid w-full grid-cols-5 gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-1 sm:inline-flex sm:w-auto sm:p-0.5">
              {SELECTABLE_YEARS.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setSelectedYear(y)}
                  className={`rounded-[var(--dd-radius-sm)] px-2 sm:px-2.5 py-1.5 sm:py-1 text-center text-xs font-semibold tabular-nums transition-colors ${
                    selectedYear === y
                      ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)]"
                      : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>

          {selectedYear > BOE_CONFIRMED_MAX_YEAR && (
            <p className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-3 py-2 text-xs text-[var(--dd-warning)]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                El calendario oficial de {selectedYear} figura como «previsto: confirmar con el BOE» hasta su publicación definitiva.
              </span>
            </p>
          )}

          <ul className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] overflow-hidden">
            {yearHolidays.map((h) => (
              <li
                key={`${h.date}-${h.scope}-${h.source}`}
                className="flex flex-col gap-2 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                  <span className="font-mono font-semibold text-[var(--dd-text-primary)] tabular-nums shrink-0">
                    {formatShortDate(h.date)}
                  </span>
                  <span className="font-medium text-[var(--dd-text-primary)] break-words">
                    {h.name}
                  </span>
                  <Badge
                    tone={
                      h.scope === "local"
                        ? "primary"
                        : h.scope === "autonomico"
                        ? "info"
                        : "neutral"
                    }
                  >
                    {h.scope === "nacional"
                      ? "Nacional"
                      : h.scope === "autonomico"
                      ? "Autonómico"
                      : "Local"}
                  </Badge>
                  {h.provisional && (
                    <Badge tone="warning">previsto: confirmar con el BOE</Badge>
                  )}
                </div>

                {h.source === "firm" && h.firmHolidayId && (
                  <button
                    type="button"
                    disabled={removingId === h.firmHolidayId}
                    onClick={() => handleRemoveHoliday(h.firmHolidayId!)}
                    className="inline-flex self-end sm:self-auto shrink-0 items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dd-text-secondary)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] transition-colors"
                  >
                    {removingId === h.firmHolidayId ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Trash2 className="h-3 w-3" />
                    )}
                    <span>Quitar</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Columna derecha: Recordatorios y avisos */}
      <section
        id="recordatorios"
        className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 lg:col-span-5 space-y-5 h-fit"
      >
        <div className="flex items-start gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
          <Bell
            className="mt-0.5 h-5 w-5 text-[var(--dd-primary)] shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Recordatorios de plazos
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Configura el aviso diario por la mañana y las alertas de vencimientos próximos o vencidos.
            </p>
          </div>
        </div>

        {remindersErr && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2.5 text-xs text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{remindersErr}</span>
          </div>
        )}

        {remindersMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3 py-2.5 text-xs text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{remindersMsg}</span>
          </div>
        )}

        <form onSubmit={handleSaveReminders} className="space-y-4">
          <label className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={morningEnabled}
              onChange={(e) => setMorningEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
            />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[var(--dd-text-primary)]">
                Aviso diario por la mañana (hoy y mañana)
              </p>
              <p className="text-[var(--dd-text-secondary)]">
                Te destaca cada mañana los plazos que vencen hoy o mañana al abrir Plazos o en móvil.
              </p>
            </div>
          </label>

          {morningEnabled && (
            <div className="space-y-1 pl-1">
              <label
                htmlFor="rem-morning-time"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Hora del aviso matutino *
              </label>
              <input
                id="rem-morning-time"
                type="time"
                required
                value={morningTime}
                onChange={(e) => setMorningTime(e.target.value)}
                className="w-36 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          )}

          <label className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={overdueEnabled}
              onChange={(e) => setOverdueEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
            />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[var(--dd-text-primary)]">
                Alerta de plazos vencidos sin cumplir
              </p>
              <p className="text-[var(--dd-text-secondary)]">
                Muestra el aviso destacado en rojo en Inicio y en Plazos mientras haya vencimientos sin marcar.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sevenDayEnabled}
              onChange={(e) => setSevenDayEnabled(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-[var(--dd-primary)]"
            />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-[var(--dd-text-primary)]">
                Aviso de plazos que vencen en 7 días
              </p>
              <p className="text-[var(--dd-text-secondary)]">
                El asistente y el panel de Inicio resaltan los vencimientos de la semana en curso.
              </p>
            </div>
          </label>

          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-bg)] p-3.5 text-xs text-[var(--dd-text-secondary)] space-y-1.5">
            <p className="font-semibold text-[var(--dd-text-primary)]">
              Google Calendar y Outlook (.ics)
            </p>
            <p className="leading-relaxed">
              Al exportar cualquier plazo desde Plazos o desde un expediente, se genera un evento de día completo con{" "}
              <strong className="text-[var(--dd-text-primary)]">
                aviso 3 días antes y 1 día antes
              </strong>
              , además del recordatorio del día de gracia hasta las 15:00 h.
            </p>
          </div>

          <button
            type="submit"
            disabled={remindersSaving || (morningEnabled && !morningTime)}
            aria-busy={remindersSaving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {remindersSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Guardar recordatorios</span>
              </>
            )}
          </button>
        </form>
      </section>
    </div>
  );
}
