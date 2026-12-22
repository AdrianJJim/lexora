/**
 * Motor determinista de cómputo de plazos procesales (Regla general civil — LEC).
 * Referencias normativas verificadas:
 * - Art. 130.2 LEC: inhábiles sábados, domingos, 24 dic–6 ene inclusive, festivos y agosto.
 * - Art. 131.2 y 131.3 LEC: actuaciones urgentes habilitan agosto sin habilitación expresa.
 * - Art. 133.1–133.4 LEC: inicio al día siguiente, exclusión de inhábiles en días, meses/años de fecha a fecha y prórroga al siguiente hábil.
 * - Art. 135.5 LEC: día de gracia hasta las 15:00 del día hábil siguiente al vencimiento.
 */

export type DeadlineUnit = "habiles" | "naturales" | "meses" | "anios";

export interface DeadlineCalculationInput {
  notificationDate: string; // YYYY-MM-DD
  amount: number;
  unit: DeadlineUnit;
  urgentAugustEnabled?: boolean;
  localHolidays?: string[]; // YYYY-MM-DD[]
}

export interface SkippedDay {
  date: string; // YYYY-MM-DD
  reason: string;
}

export interface DeadlineCalculationResult {
  notificationDate: string;
  startDate: string;
  dueDate: string; // YYYY-MM-DD
  graceDate: string; // YYYY-MM-DD (hasta las 15:00, art. 135.5 LEC)
  skippedDays: SkippedDay[];
  explanation: string;
  legalDisclaimer: string;
}

export const LEC_LEGAL_DISCLAIMER =
  "Cálculo orientativo conforme a la regla general civil (arts. 130.2, 131.2–131.3, 133 y 135.5 LEC) con festivos nacionales comunes. En vía administrativa (Ley 39/2015), orden penal o con festivos autonómicos/locales pueden aplicarse reglas distintas. Revisa siempre la resolución.";

/** Viernes Santo (único festivo nacional móvil común en toda España) */
const GOOD_FRIDAY_BY_YEAR: Record<number, string> = {
  2024: "2024-03-29",
  2025: "2025-04-18",
  2026: "2026-04-03",
  2027: "2027-03-26",
  2028: "2028-04-14",
  2029: "2029-03-30",
  2030: "2030-04-19",
};

/** Festivos nacionales fijos comunes en toda España (MM-DD) */
const FIXED_NATIONAL_HOLIDAYS: Record<string, string> = {
  "01-01": "Año Nuevo (festivo nacional)",
  "01-06": "Epifanía del Señor (festivo nacional)",
  "05-01": "Fiesta del Trabajo (festivo nacional)",
  "08-15": "Asunción de la Virgen (festivo nacional)",
  "10-12": "Fiesta Nacional de España",
  "11-01": "Todos los Santos (festivo nacional)",
  "12-06": "Día de la Constitución (festivo nacional)",
  "12-08": "Inmaculada Concepción (festivo nacional)",
  "12-25": "Natividad del Señor (festivo nacional)",
};

export const COMMON_LEC_PRESETS = [
  {
    id: "contestacion-ordinario",
    label: "Contestación demanda (Ordinario)",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil",
    note: "Art. 404.1 LEC (20 días hábiles)",
  },
  {
    id: "contestacion-verbal",
    label: "Contestación demanda (Verbal)",
    amount: 10,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil",
    note: "Art. 438.1 LEC (10 días hábiles)",
  },
  {
    id: "apelacion",
    label: "Recurso de apelación",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil",
    note: "Art. 458.1 LEC (20 días hábiles)",
  },
  {
    id: "reposicion",
    label: "Recurso de reposición",
    amount: 5,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil",
    note: "Art. 452.1 LEC (5 días hábiles)",
  },
  {
    id: "despido-urgente",
    label: "Demanda por despido (urgente)",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: true,
    jurisdiction: "social",
    note: "Art. 103 LRJS (20 días hábiles, agosto hábil)",
  },
] as const;

export function parseIsoDate(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) {
    throw new Error("La fecha debe tener el formato AAAA-MM-DD.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error("La fecha indicada no es válida.");
  }
  return date;
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatSpanishLongDate(iso: string): string {
  const date = parseIsoDate(iso);
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/**
 * Suma meses de fecha a fecha (art. 133.3 LEC):
 * si el mes de destino no tiene ese día (ej. 31 ene + 1 mes), devuelve el último día de ese mes.
 */
function addUtcMonthsDateToDate(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const monthIndex = date.getUTCMonth() + months;
  const originalDay = date.getUTCDate();

  const targetYear = year + Math.floor(monthIndex / 12);
  const targetMonth = ((monthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0)
  ).getUTCDate();

  const clampedDay = Math.min(originalDay, lastDayOfTargetMonth);
  return new Date(Date.UTC(targetYear, targetMonth, clampedDay));
}

/**
 * Comprueba si una fecha es inhábil a efectos procesales (art. 130.2 y 131.3 LEC).
 * Devuelve el motivo si es inhábil o `null` si es hábil.
 */
export function getNonWorkingReason(
  date: Date,
  options: { urgentAugustEnabled: boolean; localHolidaySet: Set<string> }
): string | null {
  const iso = formatIsoDate(date);
  const dow = date.getUTCDay(); // 0 = domingo, 6 = sábado
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1; // 1..12
  const day = date.getUTCDate();
  const mmdd = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  if (dow === 6) return "Sábado (art. 130.2 LEC)";
  if (dow === 0) return "Domingo (art. 130.2 LEC)";

  if (options.localHolidaySet.has(iso)) {
    return "Festivo autonómico/local indicado";
  }

  if (GOOD_FRIDAY_BY_YEAR[year] === iso) {
    return "Viernes Santo (festivo nacional)";
  }

  if (FIXED_NATIONAL_HOLIDAYS[mmdd]) {
    return FIXED_NATIONAL_HOLIDAYS[mmdd];
  }

  // Periodo navideño inhábil: 24 de diciembre al 6 de enero, ambos inclusive (art. 130.2 LEC)
  if ((month === 12 && day >= 24) || (month === 1 && day <= 6)) {
    return "Periodo inhábil navideño 24 dic–6 ene (art. 130.2 LEC)";
  }

  // Mes de agosto inhábil salvo actuación urgente (art. 130.2 y 131.3 LEC)
  if (month === 8 && !options.urgentAugustEnabled) {
    return "Mes de agosto inhábil (art. 130.2 LEC)";
  }

  return null;
}

function nextWorkingDayAfter(
  date: Date,
  options: { urgentAugustEnabled: boolean; localHolidaySet: Set<string> }
): Date {
  let cursor = addUtcDays(date, 1);
  while (getNonWorkingReason(cursor, options) !== null) {
    cursor = addUtcDays(cursor, 1);
  }
  return cursor;
}

export function calculateProceduralDeadline(
  input: DeadlineCalculationInput
): DeadlineCalculationResult {
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 3650) {
    throw new Error("La duración del plazo debe ser un número entero positivo.");
  }

  const notifDate = parseIsoDate(input.notificationDate);
  const urgentAugustEnabled = Boolean(input.urgentAugustEnabled);
  const localHolidaySet = new Set(
    (input.localHolidays ?? [])
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
  );
  const opts = { urgentAugustEnabled, localHolidaySet };

  const startDate = addUtcDays(notifDate, 1);
  const skippedDays: SkippedDay[] = [];
  let dueDate: Date;
  let explanationParts: string[] = [];

  if (input.unit === "habiles") {
    let cursor = startDate;
    let counted = 0;

    while (counted < input.amount) {
      const reason = getNonWorkingReason(cursor, opts);
      if (reason === null) {
        counted++;
        if (counted === input.amount) {
          break;
        }
      } else {
        skippedDays.push({ date: formatIsoDate(cursor), reason });
      }
      cursor = addUtcDays(cursor, 1);
    }

    dueDate = cursor;
    explanationParts = [
      `Inicio del cómputo el día siguiente a la notificación (${formatIsoDate(startDate)}, art. 133.1 LEC).`,
      `Se han contado ${input.amount} días hábiles excluyendo fines de semana, festivos nacionales, periodo navideño 24 dic–6 ene${
        urgentAugustEnabled
          ? " (agosto computado como hábil por actuación urgente, arts. 131.2 y 131.3 LEC)"
          : " y el mes de agosto (art. 130.2 LEC)"
      }.`,
    ];
  } else if (input.unit === "naturales") {
    let target = addUtcDays(notifDate, input.amount);
    let reason = getNonWorkingReason(target, opts);
    let extended = false;
    while (reason !== null) {
      extended = true;
      skippedDays.push({ date: formatIsoDate(target), reason });
      target = addUtcDays(target, 1);
      reason = getNonWorkingReason(target, opts);
    }
    dueDate = target;
    explanationParts = [
      `Plazo de ${input.amount} días naturales desde el día siguiente a la notificación (art. 133.1 LEC).`,
      extended
        ? `El vencimiento recaía en día inhábil y se prorroga al primer día hábil siguiente (${formatIsoDate(dueDate)}, art. 133.4 LEC).`
        : "El día de vencimiento es hábil.",
    ];
  } else {
    const monthsToAdd = input.unit === "anios" ? input.amount * 12 : input.amount;
    let target = addUtcMonthsDateToDate(notifDate, monthsToAdd);
    let reason = getNonWorkingReason(target, opts);
    let extended = false;
    while (reason !== null) {
      extended = true;
      skippedDays.push({ date: formatIsoDate(target), reason });
      target = addUtcDays(target, 1);
      reason = getNonWorkingReason(target, opts);
    }
    dueDate = target;
    const unitLabel = input.unit === "anios" ? "años" : "meses";
    explanationParts = [
      `Plazo de ${input.amount} ${unitLabel} computado de fecha a fecha desde la notificación (art. 133.3 LEC).`,
      extended
        ? `Al recaer el último día en inhábil, se prorroga al siguiente día hábil (${formatIsoDate(dueDate)}, art. 133.4 LEC).`
        : "El último día del plazo es hábil.",
    ];
  }

  const graceDate = nextWorkingDayAfter(dueDate, opts);
  explanationParts.push(
    `Día de gracia: presentación admisible hasta las 15:00 h del ${formatIsoDate(graceDate)} (art. 135.5 LEC).`
  );

  return {
    notificationDate: formatIsoDate(notifDate),
    startDate: formatIsoDate(startDate),
    dueDate: formatIsoDate(dueDate),
    graceDate: formatIsoDate(graceDate),
    skippedDays,
    explanation: explanationParts.join(" "),
    legalDisclaimer: LEC_LEGAL_DISCLAIMER,
  };
}

/** Días de diferencia respecto a hoy (negativo = vencido, 0 = vence hoy, positivo = faltan días) */
export function daysUntilDate(dueIso: string, todayIso?: string): number {
  const due = parseIsoDate(dueIso);
  const now = todayIso ? parseIsoDate(todayIso) : parseIsoDate(new Date().toISOString().slice(0, 10));
  const diffMs = due.getTime() - now.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}
