import type { FirmHoliday, HolidayScope } from "@/types/database";

export type AutonomousCommunityCode =
  | ""
  | "andalucia"
  | "aragon"
  | "asturias"
  | "baleares"
  | "canarias"
  | "cantabria"
  | "castilla_la_mancha"
  | "castilla_y_leon"
  | "cataluna"
  | "ceuta"
  | "extremadura"
  | "galicia"
  | "la_rioja"
  | "madrid"
  | "melilla"
  | "murcia"
  | "navarra"
  | "pais_vasco"
  | "valencia";

export const AUTONOMOUS_COMMUNITIES: Array<{
  code: Exclude<AutonomousCommunityCode, "">;
  label: string;
}> = [
  { code: "andalucia", label: "Andalucía" },
  { code: "aragon", label: "Aragón" },
  { code: "asturias", label: "Principado de Asturias" },
  { code: "baleares", label: "Illes Balears" },
  { code: "canarias", label: "Canarias" },
  { code: "cantabria", label: "Cantabria" },
  { code: "castilla_la_mancha", label: "Castilla-La Mancha" },
  { code: "castilla_y_leon", label: "Castilla y León" },
  { code: "cataluna", label: "Cataluña" },
  { code: "ceuta", label: "Ciudad Autónoma de Ceuta" },
  { code: "extremadura", label: "Extremadura" },
  { code: "galicia", label: "Galicia" },
  { code: "la_rioja", label: "La Rioja" },
  { code: "madrid", label: "Comunidad de Madrid" },
  { code: "melilla", label: "Ciudad Autónoma de Melilla" },
  { code: "murcia", label: "Región de Murcia" },
  { code: "navarra", label: "Comunidad Foral de Navarra" },
  { code: "pais_vasco", label: "País Vasco" },
  { code: "valencia", label: "Comunitat Valenciana" },
];

export const AUTONOMOUS_COMMUNITY_LABELS: Record<string, string> =
  Object.fromEntries(AUTONOMOUS_COMMUNITIES.map((c) => [c.code, c.label]));

/** Último año cuyo calendario laboral oficial ya está publicado en el BOE */
export const BOE_CONFIRMED_MAX_YEAR = 2026;

export interface ResolvedHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  scope: "nacional" | HolidayScope;
  source: "boe" | "firm";
  provisional: boolean;
  firmHolidayId?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUtc(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(
    date.getUTCDate()
  )}`;
}

function shiftUtcDays(date: Date, delta: number): Date {
  const d = new Date(date.getTime());
  d.setUTCDate(d.getUTCDate() + delta);
  return d;
}

/**
 * Calcula el Domingo de Pascua gregoriano (algoritmo anónimo de Meeus/Jones/Butcher)
 * para cualquier año de forma determinista.
 */
export function getEasterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = marzo, 4 = abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export function getGoodFridayIso(year: number): string {
  return formatUtc(shiftUtcDays(getEasterSundayUtc(year), -2));
}

export function getMaundyThursdayIso(year: number): string {
  return formatUtc(shiftUtcDays(getEasterSundayUtc(year), -3));
}

export function getEasterMondayIso(year: number): string {
  return formatUtc(shiftUtcDays(getEasterSundayUtc(year), 1));
}

export function getCorpusChristiIso(year: number): string {
  return formatUtc(shiftUtcDays(getEasterSundayUtc(year), 60));
}

const FIXED_NATIONAL_HOLIDAYS: Array<{ mmdd: string; name: string }> = [
  { mmdd: "01-01", name: "Año Nuevo" },
  { mmdd: "01-06", name: "Epifanía del Señor" },
  { mmdd: "05-01", name: "Fiesta del Trabajo" },
  { mmdd: "08-15", name: "Asunción de la Virgen" },
  { mmdd: "10-12", name: "Fiesta Nacional de España" },
  { mmdd: "11-01", name: "Todos los Santos" },
  { mmdd: "12-06", name: "Día de la Constitución Española" },
  { mmdd: "12-08", name: "Inmaculada Concepción" },
  { mmdd: "12-25", name: "Natividad del Señor" },
];

type RegionalRule =
  | { kind: "fixed"; mmdd: string; name: string }
  | { kind: "maundy_thursday"; name: string }
  | { kind: "easter_monday"; name: string }
  | { kind: "corpus_christi"; name: string };

const REGIONAL_HOLIDAY_RULES: Record<
  Exclude<AutonomousCommunityCode, "">,
  RegionalRule[]
> = {
  andalucia: [
    { kind: "fixed", mmdd: "02-28", name: "Día de Andalucía" },
    { kind: "maundy_thursday", name: "Jueves Santo" },
  ],
  aragon: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "04-23", name: "San Jorge (Día de Aragón)" },
  ],
  asturias: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "09-08", name: "Día de Asturias" },
  ],
  baleares: [
    { kind: "fixed", mmdd: "03-01", name: "Día de les Illes Balears" },
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "easter_monday", name: "Lunes de Pascua" },
    { kind: "fixed", mmdd: "12-26", name: "Segunda Fiesta de Navidad" },
  ],
  canarias: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "05-30", name: "Día de Canarias" },
  ],
  cantabria: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "07-28", name: "Día de las Instituciones de Cantabria" },
    { kind: "fixed", mmdd: "09-15", name: "La Bien Aparecida" },
  ],
  castilla_la_mancha: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "05-31", name: "Día de Castilla-La Mancha" },
    { kind: "corpus_christi", name: "Corpus Christi" },
  ],
  castilla_y_leon: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "04-23", name: "Día de Castilla y León" },
  ],
  cataluna: [
    { kind: "easter_monday", name: "Lunes de Pascua" },
    { kind: "fixed", mmdd: "06-24", name: "San Juan" },
    { kind: "fixed", mmdd: "09-11", name: "Diada Nacional de Cataluña" },
    { kind: "fixed", mmdd: "12-26", name: "San Esteban" },
  ],
  ceuta: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "08-05", name: "Nuestra Señora de África" },
    { kind: "fixed", mmdd: "09-02", name: "Día de Ceuta" },
  ],
  extremadura: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "09-08", name: "Día de Extremadura" },
  ],
  galicia: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "05-17", name: "Día das Letras Galegas" },
    { kind: "fixed", mmdd: "07-25", name: "Día Nacional de Galicia (Santiago Apóstol)" },
  ],
  la_rioja: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "06-09", name: "Día de La Rioja" },
  ],
  madrid: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "05-02", name: "Fiesta de la Comunidad de Madrid" },
    { kind: "fixed", mmdd: "07-25", name: "Santiago Apóstol" },
  ],
  melilla: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "09-08", name: "Virgen de la Victoria" },
    { kind: "fixed", mmdd: "09-17", name: "Día de Melilla" },
  ],
  murcia: [
    { kind: "fixed", mmdd: "03-19", name: "San José" },
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "fixed", mmdd: "06-09", name: "Día de la Región de Murcia" },
  ],
  navarra: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "easter_monday", name: "Lunes de Pascua" },
    { kind: "fixed", mmdd: "07-25", name: "Santiago Apóstol" },
    { kind: "fixed", mmdd: "12-03", name: "San Francisco Javier (Día de Navarra)" },
  ],
  pais_vasco: [
    { kind: "maundy_thursday", name: "Jueves Santo" },
    { kind: "easter_monday", name: "Lunes de Pascua" },
    { kind: "fixed", mmdd: "07-25", name: "Santiago Apóstol" },
  ],
  valencia: [
    { kind: "fixed", mmdd: "03-19", name: "San José" },
    { kind: "easter_monday", name: "Lunes de Pascua" },
    { kind: "fixed", mmdd: "06-24", name: "San Juan" },
    { kind: "fixed", mmdd: "10-09", name: "Día de la Comunitat Valenciana" },
  ],
};

/**
 * Devuelve todos los festivos (nacionales + autonómicos de la CCAA + propios del despacho)
 * para un año concreto, ordenados cronológicamente.
 */
export function getHolidaysForYear(
  year: number,
  autonomousCommunity: string = "",
  firmHolidays: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">> = []
): ResolvedHoliday[] {
  const provisional = year > BOE_CONFIRMED_MAX_YEAR;
  const byDate = new Map<string, ResolvedHoliday>();

  // 1. Festivos nacionales comunes
  for (const h of FIXED_NATIONAL_HOLIDAYS) {
    const date = `${year}-${h.mmdd}`;
    byDate.set(date, {
      date,
      name: h.name,
      scope: "nacional",
      source: "boe",
      provisional,
    });
  }
  const goodFriday = getGoodFridayIso(year);
  byDate.set(goodFriday, {
    date: goodFriday,
    name: "Viernes Santo",
    scope: "nacional",
    source: "boe",
    provisional,
  });

  // 2. Festivos autonómicos según CCAA del despacho
  const ccCode = autonomousCommunity.trim() as Exclude<
    AutonomousCommunityCode,
    ""
  >;
  const regionalRules = REGIONAL_HOLIDAY_RULES[ccCode] ?? [];
  for (const rule of regionalRules) {
    let date = "";
    if (rule.kind === "fixed") date = `${year}-${rule.mmdd}`;
    else if (rule.kind === "maundy_thursday") date = getMaundyThursdayIso(year);
    else if (rule.kind === "easter_monday") date = getEasterMondayIso(year);
    else if (rule.kind === "corpus_christi") date = getCorpusChristiIso(year);

    if (date && !byDate.has(date)) {
      byDate.set(date, {
        date,
        name: rule.name,
        scope: "autonomico",
        source: "boe",
        provisional,
      });
    }
  }

  // 3. Festivos añadidos por el despacho (locales o autonómicos manuales)
  const yearPrefix = `${year}-`;
  for (const fh of firmHolidays) {
    if (!fh.holiday_date.startsWith(yearPrefix)) continue;
    byDate.set(fh.holiday_date, {
      date: fh.holiday_date,
      name: fh.name,
      scope: fh.scope,
      source: "firm",
      provisional: false,
      firmHolidayId: fh.id,
    });
  }

  return Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );
}

const boeHolidaysCache = new Map<string, Map<string, ResolvedHoliday>>();

function getBoeHolidaysMap(
  year: number,
  autonomousCommunity: string
): Map<string, ResolvedHoliday> {
  const key = `${year}:${autonomousCommunity.trim()}`;
  const cached = boeHolidaysCache.get(key);
  if (cached) return cached;

  const list = getHolidaysForYear(year, autonomousCommunity);
  const map = new Map<string, ResolvedHoliday>(list.map((h) => [h.date, h]));
  boeHolidaysCache.set(key, map);
  return map;
}

/**
 * Busca si una fecha concreta (YYYY-MM-DD) es festivo nacional, autonómico o local del despacho.
 */
export function findHolidayOnDate(
  isoDate: string,
  autonomousCommunity: string = "",
  firmHolidays: Array<Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">> = [],
  adHocLocalHolidaySet?: Set<string>
): ResolvedHoliday | null {
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isFinite(year)) return null;

  // Prioridad 1: festivo guardado por el despacho
  const firmMatch = firmHolidays.find((fh) => fh.holiday_date === isoDate);
  if (firmMatch) {
    return {
      date: firmMatch.holiday_date,
      name: firmMatch.name,
      scope: firmMatch.scope,
      source: "firm",
      provisional: false,
      firmHolidayId: firmMatch.id,
    };
  }

  // Prioridad 2: festivo puntual en calculadora
  if (adHocLocalHolidaySet?.has(isoDate)) {
    return {
      date: isoDate,
      name: "Festivo local indicado",
      scope: "local",
      source: "firm",
      provisional: false,
    };
  }

  return getBoeHolidaysMap(year, autonomousCommunity).get(isoDate) ?? null;
}

export function formatHolidayReason(holiday: ResolvedHoliday): string {
  const scopeLabel =
    holiday.scope === "nacional"
      ? "festivo nacional"
      : holiday.scope === "autonomico"
      ? "festivo autonómico"
      : "festivo local";
  const prov = holiday.provisional ? " · previsto: confirmar con el BOE" : "";
  return `${holiday.name} (${scopeLabel}${prov})`;
}
