/**
 * Motor determinista de cómputo de plazos procesales y administrativos en España.
 * Referencias normativas verificadas:
 * - Civil / Mercantil / Familia (LEC): arts. 130.2 (inhábiles sábados, domingos, 24 dic–6 ene, festivos y agosto),
 *   131.2–131.3 (actuaciones urgentes con agosto hábil), 133 (cómputo) y 135.5 (día de gracia hasta las 15:00 h).
 * - LexNET: art. 151.2 LEC (procuradores: día hábil siguiente a recepción; >15:00 h se tiene por recibido el siguiente día hábil)
 *   y art. 162.2 LEC (acceso directo: fecha de acceso o 3 días hábiles desde la puesta a disposición efectiva).
 * - Social / Laboral (LRJS): arts. 43.4 y 45 (agosto inhábil salvo modalidades urgentes como despido, vacaciones, tutela DF; día de gracia 15:00 h).
 * - Contencioso-administrativo (LJCA): art. 128 (agosto inhábil salvo derechos fundamentales y medidas cautelares; día de gracia 15:00 h).
 * - Penal (LECrim art. 201 y LOPJ art. 184): en instrucción penal todos los días son hábiles (agosto hábil con casilla urgente); día de gracia art. 135.5 LEC supletorio.
 * - Vía administrativa (Ley 39/2015 LPAC, art. 30): agosto ES HÁBIL, Navidad no es periodo inhábil general (solo festivos oficiales), SIN día de gracia.
 * - Extrajudicial (Código Civil art. 5): sin periodo inhábil judicial de agosto/Navidad ni día de gracia.
 */

import type { FirmHoliday, Jurisdiction } from "@/types/database";
import {
  AUTONOMOUS_COMMUNITY_LABELS,
  BOE_CONFIRMED_MAX_YEAR,
  findHolidayOnDate,
  formatHolidayReason,
} from "./holidays";

export type DeadlineUnit = "habiles" | "naturales" | "meses" | "anios";

export type SkippedDayCategory = "weekend" | "holiday" | "christmas" | "august";

export interface LexnetNotificationInput {
  putAtDisposalDate: string; // YYYY-MM-DD
  sentAfter15h: boolean;
  accessedDate?: string; // YYYY-MM-DD (opcional)
  viaProcurator: boolean;
}

export interface LexnetNotificationResult {
  putAtDisposalDate: string;
  effectiveReceiptDate: string; // Fecha en que se tiene por recibido/puesto a disposición
  notificationDate: string; // Fecha en que se tiene por practicada la notificación
  explanation: string;
  legalBasis: string;
}

export interface DeadlineCalculationInput {
  notificationDate: string; // YYYY-MM-DD
  amount: number;
  unit: DeadlineUnit;
  jurisdiction?: Jurisdiction;
  urgentAugustEnabled?: boolean;
  autonomousCommunity?: string;
  firmHolidays?: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">>;
  localHolidays?: string[]; // YYYY-MM-DD[] puntuales
  lexnet?: LexnetNotificationInput | null;
}

export interface SkippedDay {
  date: string; // YYYY-MM-DD
  reason: string;
  category: SkippedDayCategory;
}

export interface DeadlineCalculationResult {
  notificationDate: string;
  lexnetResult?: LexnetNotificationResult;
  startDate: string;
  dueDate: string; // YYYY-MM-DD
  graceDate: string | null; // YYYY-MM-DD (hasta las 15:00, art. 135.5 LEC) o null en vía administrativa/extrajudicial
  hasGracePeriod: boolean;
  jurisdiction: Jurisdiction;
  skippedDays: SkippedDay[];
  skippedHolidaysCount: number;
  skippedWeekendsCount: number;
  usesProvisionalYear: boolean;
  explanation: string;
  legalDisclaimer: string;
}

export const LEC_LEGAL_DISCLAIMER =
  "Cálculo orientativo conforme a la normativa procesal española aplicable (LEC arts. 130.2, 131.2–131.3, 133, 135.5, 151.2 y 162.2; LRJS art. 43; LJCA art. 128; LPAC art. 30). Comprueba siempre los festivos autonómicos y locales de tu partido judicial y la resolución que fija el plazo.";

export const COMMON_LEC_PRESETS = [
  {
    id: "contestacion-ordinario",
    label: "Contestación demanda (Ordinario)",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil" as Jurisdiction,
    note: "Art. 404.1 LEC (20 días hábiles)",
  },
  {
    id: "contestacion-verbal",
    label: "Contestación demanda (Verbal)",
    amount: 10,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil" as Jurisdiction,
    note: "Art. 438.1 LEC (10 días hábiles)",
  },
  {
    id: "apelacion",
    label: "Recurso de apelación",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil" as Jurisdiction,
    note: "Art. 458.1 LEC (20 días hábiles)",
  },
  {
    id: "reposicion",
    label: "Recurso de reposición",
    amount: 5,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "civil" as Jurisdiction,
    note: "Art. 452.1 LEC (5 días hábiles)",
  },
  {
    id: "despido-urgente",
    label: "Demanda por despido (urgente)",
    amount: 20,
    unit: "habiles" as DeadlineUnit,
    urgentAugustEnabled: true,
    jurisdiction: "social" as Jurisdiction,
    note: "Art. 103 LRJS (20 días hábiles, agosto hábil)",
  },
  {
    id: "alzada-admin",
    label: "Recurso de alzada (Vía adm.)",
    amount: 1,
    unit: "meses" as DeadlineUnit,
    urgentAugustEnabled: false,
    jurisdiction: "administrativa" as Jurisdiction,
    note: "Art. 122.1 Ley 39/2015 LPAC (1 mes, agosto hábil, sin día de gracia)",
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
 * Suma meses de fecha a fecha (art. 133.3 LEC y art. 30.4 LPAC):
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

interface CalendarRules {
  jurisdiction: Jurisdiction;
  isJudicialCalendar: boolean;
  hasGracePeriod: boolean;
  augustInhabil: boolean;
  christmasInhabil: boolean;
  autonomousCommunity: string;
  firmHolidays: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">>;
  localHolidaySet: Set<string>;
}

function buildCalendarRules(input: {
  jurisdiction?: Jurisdiction;
  urgentAugustEnabled?: boolean;
  autonomousCommunity?: string;
  firmHolidays?: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">>;
  localHolidays?: string[];
}): CalendarRules {
  const jurisdiction: Jurisdiction = input.jurisdiction ?? "civil";
  const isJudicialCalendar =
    jurisdiction !== "administrativa" && jurisdiction !== "extrajudicial";

  const localHolidaySet = new Set(
    (input.localHolidays ?? [])
      .map((s) => s.trim())
      .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s))
  );

  return {
    jurisdiction,
    isJudicialCalendar,
    hasGracePeriod: isJudicialCalendar,
    augustInhabil: isJudicialCalendar && !Boolean(input.urgentAugustEnabled),
    christmasInhabil: isJudicialCalendar,
    autonomousCommunity: input.autonomousCommunity?.trim() ?? "",
    firmHolidays: input.firmHolidays ?? [],
    localHolidaySet,
  };
}

/**
 * Comprueba si una fecha es inhábil conforme al calendario de la jurisdicción.
 * Devuelve el motivo + categoría si es inhábil o `null` si es hábil.
 */
export function getNonWorkingDetail(
  date: Date,
  rules: CalendarRules
): { reason: string; category: SkippedDayCategory } | null {
  const iso = formatIsoDate(date);
  const dow = date.getUTCDay(); // 0 = domingo, 6 = sábado
  const month = date.getUTCMonth() + 1; // 1..12
  const day = date.getUTCDate();

  if (dow === 6) {
    return {
      reason: rules.isJudicialCalendar
        ? "Sábado (art. 130.2 LEC)"
        : "Sábado (art. 30.2 LPAC)",
      category: "weekend",
    };
  }
  if (dow === 0) {
    return {
      reason: rules.isJudicialCalendar
        ? "Domingo (art. 130.2 LEC)"
        : "Domingo (art. 30.2 LPAC)",
      category: "weekend",
    };
  }

  // Festivos nacionales, autonómicos (CCAA) y locales del despacho
  const holiday = findHolidayOnDate(
    iso,
    rules.autonomousCommunity,
    rules.firmHolidays,
    rules.localHolidaySet
  );
  if (holiday) {
    return {
      reason: formatHolidayReason(holiday),
      category: "holiday",
    };
  }

  // Periodo navideño judicial: 24 dic–6 ene inclusive (art. 130.2 LEC)
  if (
    rules.christmasInhabil &&
    ((month === 12 && day >= 24) || (month === 1 && day <= 6))
  ) {
    return {
      reason: "Periodo inhábil navideño 24 dic–6 ene (art. 130.2 LEC)",
      category: "christmas",
    };
  }

  // Mes de agosto inhábil en vía judicial salvo actuación urgente (art. 130.2 y 131.3 LEC)
  if (rules.augustInhabil && month === 8) {
    return {
      reason: "Mes de agosto inhábil (art. 130.2 LEC)",
      category: "august",
    };
  }

  return null;
}

/** Compatibilidad hacia atrás: devuelve solo el motivo string o null */
export function getNonWorkingReason(
  date: Date,
  options: {
    urgentAugustEnabled: boolean;
    localHolidaySet: Set<string>;
    jurisdiction?: Jurisdiction;
    autonomousCommunity?: string;
    firmHolidays?: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">>;
  }
): string | null {
  const rules = buildCalendarRules({
    jurisdiction: options.jurisdiction ?? "civil",
    urgentAugustEnabled: options.urgentAugustEnabled,
    autonomousCommunity: options.autonomousCommunity,
    firmHolidays: options.firmHolidays,
    localHolidays: Array.from(options.localHolidaySet),
  });
  return getNonWorkingDetail(date, rules)?.reason ?? null;
}

function nextWorkingDayOnOrAfter(date: Date, rules: CalendarRules): Date {
  let cursor = new Date(date.getTime());
  while (getNonWorkingDetail(cursor, rules) !== null) {
    cursor = addUtcDays(cursor, 1);
  }
  return cursor;
}

function nextWorkingDayAfter(date: Date, rules: CalendarRules): Date {
  let cursor = addUtcDays(date, 1);
  while (getNonWorkingDetail(cursor, rules) !== null) {
    cursor = addUtcDays(cursor, 1);
  }
  return cursor;
}

function addWorkingDays(start: Date, count: number, rules: CalendarRules): Date {
  let cursor = new Date(start.getTime());
  let remaining = count;
  while (remaining > 0) {
    cursor = nextWorkingDayAfter(cursor, rules);
    remaining--;
  }
  return cursor;
}

/**
 * Calcula la fecha en que se tiene por practicada una notificación remitida por LexNET
 * conforme a los arts. 151.2 y 162.2 LEC.
 */
export function calculateLexnetNotificationDate(
  lexnet: LexnetNotificationInput,
  options?: {
    jurisdiction?: Jurisdiction;
    urgentAugustEnabled?: boolean;
    autonomousCommunity?: string;
    firmHolidays?: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">>;
    localHolidays?: string[];
  }
): LexnetNotificationResult {
  const rules = buildCalendarRules(options ?? {});
  const putDate = parseIsoDate(lexnet.putAtDisposalDate);
  const putIso = formatIsoDate(putDate);
  const putIsNonWorking = getNonWorkingDetail(putDate, rules) !== null;

  // Si se remitió después de las 15:00 h o en día inhábil, se tiene por recibida el siguiente día hábil (art. 151.2 LEC)
  const effectiveReceipt =
    putIsNonWorking || lexnet.sentAfter15h
      ? nextWorkingDayAfter(putDate, rules)
      : putDate;
  const effectiveReceiptIso = formatIsoDate(effectiveReceipt);

  if (lexnet.viaProcurator) {
    // Art. 151.2 LEC: notificación practicada al día siguiente hábil de la recepción en el Colegio de Procuradores
    const practiced = nextWorkingDayAfter(effectiveReceipt, rules);
    const practicedIso = formatIsoDate(practiced);
    const reasonParts: string[] = [
      `LexNET a través de procurador (art. 151.2 LEC): puesta a disposición el ${putIso}${
        lexnet.sentAfter15h ? " después de las 15:00 h" : " antes de las 15:00 h"
      }.`,
    ];
    if (effectiveReceiptIso !== putIso) {
      reasonParts.push(
        `Al remitirse ${
          putIsNonWorking ? "en día inhábil" : "después de las 15:00 h"
        }, se tiene por recibida el siguiente día hábil (${effectiveReceiptIso}).`
      );
    }
    reasonParts.push(
      `La notificación se tiene por practicada el día hábil siguiente a la recepción (${practicedIso}), iniciándose el cómputo al día siguiente hábil.`
    );

    return {
      putAtDisposalDate: putIso,
      effectiveReceiptDate: effectiveReceiptIso,
      notificationDate: practicedIso,
      explanation: reasonParts.join(" "),
      legalBasis: "Art. 151.2 LEC (LexNET Procuradores)",
    };
  }

  // Acceso directo (sin procurador) — Art. 162.2 LEC: plazo máximo de 3 días hábiles desde la puesta a disposición efectiva
  const thirdWorkingDay = addWorkingDays(effectiveReceipt, 3, rules);
  const thirdWorkingIso = formatIsoDate(thirdWorkingDay);

  let practiced = thirdWorkingDay;
  let accessText =
    "Sin acceso dentro de los 3 días hábiles siguientes: se entiende legalmente practicada al transcurrir el tercer día hábil";

  if (lexnet.accessedDate && /^\d{4}-\d{2}-\d{2}$/.test(lexnet.accessedDate.trim())) {
    const accessed = parseIsoDate(lexnet.accessedDate.trim());
    if (accessed.getTime() < putDate.getTime()) {
      throw new Error(
        "La fecha de acceso en LexNET no puede ser anterior a la puesta a disposición."
      );
    }
    const normalizedAccess = nextWorkingDayOnOrAfter(accessed, rules);
    if (normalizedAccess.getTime() <= thirdWorkingDay.getTime()) {
      practiced = normalizedAccess;
      accessText =
        formatIsoDate(accessed) === formatIsoDate(normalizedAccess)
          ? `Acceso el ${formatIsoDate(accessed)} (dentro de los 3 días hábiles): se tiene por practicada en la fecha de acceso`
          : `Acceso en día inhábil (${formatIsoDate(accessed)}): surte efectos el primer día hábil siguiente (${formatIsoDate(normalizedAccess)})`;
    } else {
      practiced = thirdWorkingDay;
      accessText = `El acceso (${formatIsoDate(accessed)}) fue posterior al límite legal de 3 días hábiles (${thirdWorkingIso}): se entiende practicada el tercer día hábil`;
    }
  }

  const practicedIso = formatIsoDate(practiced);
  const reasonParts: string[] = [
    `LexNET recepción directa (art. 162.2 LEC): puesta a disposición el ${putIso}${
      lexnet.sentAfter15h ? " después de las 15:00 h" : " antes de las 15:00 h"
    }.`,
  ];
  if (effectiveReceiptIso !== putIso) {
    reasonParts.push(
      `Recepción efectiva el siguiente día hábil (${effectiveReceiptIso}).`
    );
  }
  reasonParts.push(`${accessText} (${practicedIso}).`);

  return {
    putAtDisposalDate: putIso,
    effectiveReceiptDate: effectiveReceiptIso,
    notificationDate: practicedIso,
    explanation: reasonParts.join(" "),
    legalBasis: "Art. 162.2 LEC (LexNET recepción directa)",
  };
}

function getJurisdictionLawCitation(jurisdiction: Jurisdiction): string {
  switch (jurisdiction) {
    case "administrativa":
      return "art. 30 Ley 39/2015 (LPAC)";
    case "extrajudicial":
      return "art. 5 Código Civil";
    case "social":
      return "arts. 43 y 45 LRJS y arts. 133 y 135.5 LEC";
    case "contencioso":
      return "art. 128 LJCA y arts. 130.2, 133 y 135.5 LEC";
    case "penal":
      return "art. 201 LECrim, art. 184 LOPJ y art. 135.5 LEC";
    default:
      return "arts. 130.2, 131.2–131.3, 133 y 135.5 LEC";
  }
}

export function calculateProceduralDeadline(
  input: DeadlineCalculationInput
): DeadlineCalculationResult {
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 3650) {
    throw new Error("La duración del plazo debe ser un número entero positivo.");
  }

  const jurisdiction: Jurisdiction = input.jurisdiction ?? "civil";
  const rules = buildCalendarRules({
    jurisdiction,
    urgentAugustEnabled: input.urgentAugustEnabled,
    autonomousCommunity: input.autonomousCommunity,
    firmHolidays: input.firmHolidays,
    localHolidays: input.localHolidays,
  });

  // Si proviene de LexNET, calcular primero la fecha en que se tiene por practicada la notificación
  let lexnetResult: LexnetNotificationResult | undefined;
  let effectiveNotificationIso = input.notificationDate;
  if (input.lexnet && input.lexnet.putAtDisposalDate) {
    lexnetResult = calculateLexnetNotificationDate(input.lexnet, {
      jurisdiction,
      urgentAugustEnabled: input.urgentAugustEnabled,
      autonomousCommunity: input.autonomousCommunity,
      firmHolidays: input.firmHolidays,
      localHolidays: input.localHolidays,
    });
    effectiveNotificationIso = lexnetResult.notificationDate;
  }

  const notifDate = parseIsoDate(effectiveNotificationIso);
  const startDate = addUtcDays(notifDate, 1);
  const skippedDays: SkippedDay[] = [];
  let dueDate: Date;
  const explanationParts: string[] = [];

  if (lexnetResult) {
    explanationParts.push(lexnetResult.explanation);
  }

  const lawCitation = getJurisdictionLawCitation(jurisdiction);
  const ccLabel = rules.autonomousCommunity
    ? AUTONOMOUS_COMMUNITY_LABELS[rules.autonomousCommunity]
    : "";

  if (input.unit === "habiles") {
    let cursor = startDate;
    let counted = 0;

    while (counted < input.amount) {
      const detail = getNonWorkingDetail(cursor, rules);
      if (detail === null) {
        counted++;
        if (counted === input.amount) {
          break;
        }
      } else {
        skippedDays.push({
          date: formatIsoDate(cursor),
          reason: detail.reason,
          category: detail.category,
        });
      }
      cursor = addUtcDays(cursor, 1);
    }

    dueDate = cursor;

    if (rules.isJudicialCalendar) {
      explanationParts.push(
        `Inicio del cómputo el día siguiente a la notificación (${formatIsoDate(startDate)}, ${lawCitation}).`,
        `Se han contado ${input.amount} días hábiles excluyendo fines de semana, festivos nacionales${
          ccLabel ? `, autonómicos de ${ccLabel}` : ""
        }${
          rules.firmHolidays.length > 0 || rules.localHolidaySet.size > 0
            ? ", festivos del despacho"
            : ""
        }, periodo navideño 24 dic–6 ene${
          rules.augustInhabil
            ? " y el mes de agosto (art. 130.2 LEC)"
            : " (agosto computado como hábil por actuación urgente, arts. 131.2–131.3 LEC)"
        }.`
      );
    } else if (jurisdiction === "administrativa") {
      explanationParts.push(
        `Vía administrativa (${lawCitation}): inicio el día siguiente a la notificación (${formatIsoDate(startDate)}). Se han contado ${input.amount} días hábiles excluyendo sábados, domingos y festivos${
          ccLabel ? ` (incluidos los de ${ccLabel})` : ""
        }. Agosto y Navidad (salvo festivos oficiales) son hábiles.`
      );
    } else {
      explanationParts.push(
        `Cómputo extrajudicial (${lawCitation}): ${input.amount} días hábiles desde el día siguiente (${formatIsoDate(startDate)}), excluyendo sábados, domingos y festivos.`
      );
    }
  } else if (input.unit === "naturales") {
    let target = addUtcDays(notifDate, input.amount);
    if (jurisdiction === "extrajudicial") {
      dueDate = target;
      explanationParts.push(
        `Plazo extrajudicial de ${input.amount} días naturales desde el día siguiente (${formatIsoDate(startDate)}, art. 5 CC) sin exclusión de inhábiles.`
      );
    } else {
      let detail = getNonWorkingDetail(target, rules);
      let extended = false;
      while (detail !== null) {
        extended = true;
        skippedDays.push({
          date: formatIsoDate(target),
          reason: detail.reason,
          category: detail.category,
        });
        target = addUtcDays(target, 1);
        detail = getNonWorkingDetail(target, rules);
      }
      dueDate = target;
      explanationParts.push(
        `Plazo de ${input.amount} días naturales desde el día siguiente a la notificación (${lawCitation}).`,
        extended
          ? `El vencimiento recaía en día inhábil y se prorroga al primer día hábil siguiente (${formatIsoDate(dueDate)}).`
          : "El día de vencimiento es hábil."
      );
    }
  } else {
    const monthsToAdd = input.unit === "anios" ? input.amount * 12 : input.amount;
    let target = addUtcMonthsDateToDate(notifDate, monthsToAdd);
    const unitLabel = input.unit === "anios" ? "años" : "meses";

    if (jurisdiction === "extrajudicial") {
      dueDate = target;
      explanationParts.push(
        `Plazo extrajudicial de ${input.amount} ${unitLabel} de fecha a fecha (art. 5 CC) sin prórroga judicial.`
      );
    } else {
      let detail = getNonWorkingDetail(target, rules);
      let extended = false;
      while (detail !== null) {
        extended = true;
        skippedDays.push({
          date: formatIsoDate(target),
          reason: detail.reason,
          category: detail.category,
        });
        target = addUtcDays(target, 1);
        detail = getNonWorkingDetail(target, rules);
      }
      dueDate = target;
      explanationParts.push(
        `Plazo de ${input.amount} ${unitLabel} computado de fecha a fecha desde la notificación (${lawCitation}).`,
        extended
          ? `Al recaer el último día en inhábil, se prorroga al siguiente día hábil (${formatIsoDate(dueDate)}).`
          : "El último día del plazo es hábil."
      );
    }
  }

  let graceDate: string | null = null;
  if (rules.hasGracePeriod) {
    const grace = nextWorkingDayAfter(dueDate, rules);
    graceDate = formatIsoDate(grace);
    explanationParts.push(
      `Día de gracia: presentación admisible hasta las 15:00 h del ${graceDate} (art. 135.5 LEC).`
    );
  } else if (jurisdiction === "administrativa") {
    explanationParts.push(
      "En vía administrativa (Ley 39/2015 LPAC) no existe día de gracia del art. 135.5 LEC: el escrito debe presentarse como máximo el día de vencimiento."
    );
  } else {
    explanationParts.push(
      "En plazos extrajudiciales no aplica el día de gracia procesal del art. 135.5 LEC."
    );
  }

  const skippedWeekendsCount = skippedDays.filter(
    (d) => d.category === "weekend"
  ).length;
  const skippedHolidaysCount = skippedDays.length - skippedWeekendsCount;
  const usesProvisionalYear =
    dueDate.getUTCFullYear() > BOE_CONFIRMED_MAX_YEAR ||
    notifDate.getUTCFullYear() > BOE_CONFIRMED_MAX_YEAR;

  return {
    notificationDate: formatIsoDate(notifDate),
    lexnetResult,
    startDate: formatIsoDate(startDate),
    dueDate: formatIsoDate(dueDate),
    graceDate,
    hasGracePeriod: rules.hasGracePeriod,
    jurisdiction,
    skippedDays,
    skippedHolidaysCount,
    skippedWeekendsCount,
    usesProvisionalYear,
    explanation: explanationParts.join(" "),
    legalDisclaimer: LEC_LEGAL_DISCLAIMER,
  };
}

/** Días naturales de diferencia respecto a hoy (negativo = vencido, 0 = vence hoy, positivo = faltan días) */
export function daysUntilDate(dueIso: string, todayIso?: string): number {
  const due = parseIsoDate(dueIso);
  const now = todayIso
    ? parseIsoDate(todayIso)
    : parseIsoDate(new Date().toISOString().slice(0, 10));
  const diffMs = due.getTime() - now.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export interface WorkingDaysCalendarOptions {
  jurisdiction?: Jurisdiction;
  urgentAugustEnabled?: boolean;
  autonomousCommunity?: string;
  firmHolidays?: Array<
    Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
  >;
  localHolidays?: string[];
}

/**
 * Calcula los días hábiles de diferencia entre `todayIso` y `dueIso` aplicando
 * el calendario procesal de la jurisdicción y los festivos configurados.
 * - `< 0`: la fecha ya está vencida (siempre `<= -1` cuando `dueIso < todayIso`).
 * - `0`: vence hoy (o antes del siguiente día hábil).
 * - `> 0`: número de días hábiles en `(todayIso, dueIso]`.
 */
export function workingDaysUntilDate(
  dueIso: string,
  todayIso?: string,
  options?: WorkingDaysCalendarOptions
): number {
  const due = parseIsoDate(dueIso);
  const today = todayIso
    ? parseIsoDate(todayIso)
    : parseIsoDate(new Date().toISOString().slice(0, 10));

  const diffCalendar = Math.round(
    (due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffCalendar === 0) return 0;

  // Salvaguarda para fechas muy lejanas (> 10 años)
  if (Math.abs(diffCalendar) > 3650) {
    return Math.round(diffCalendar * (5 / 7));
  }

  const rules = buildCalendarRules({
    jurisdiction: options?.jurisdiction ?? "civil",
    urgentAugustEnabled: options?.urgentAugustEnabled,
    autonomousCommunity: options?.autonomousCommunity,
    firmHolidays: options?.firmHolidays,
    localHolidays: options?.localHolidays,
  });

  if (diffCalendar > 0) {
    let cursor = addUtcDays(today, 1);
    let working = 0;
    while (cursor.getTime() <= due.getTime()) {
      if (getNonWorkingDetail(cursor, rules) === null) {
        working++;
      }
      cursor = addUtcDays(cursor, 1);
    }
    return working;
  }

  // Fecha vencida (due < today): siempre estrictamente negativa
  let cursor = addUtcDays(due, 1);
  let workingOverdue = 0;
  while (cursor.getTime() <= today.getTime()) {
    if (getNonWorkingDetail(cursor, rules) === null) {
      workingOverdue++;
    }
    cursor = addUtcDays(cursor, 1);
  }
  return -Math.max(1, workingOverdue);
}
