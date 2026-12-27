export type AppLocale = "es" | "en-GB";

export const DEFAULT_LOCALE: AppLocale = "es";
export const LOCALE_STORAGE_KEY = "lexora-locale";
export const LOCALE_COOKIE_NAME = "lexora-locale";

export function normalizeLocale(value: unknown): AppLocale {
  if (typeof value !== "string") return DEFAULT_LOCALE;
  const lower = value.trim().toLowerCase();
  if (lower === "en" || lower === "en-gb" || lower === "en_gb" || lower === "uk") {
    return "en-GB";
  }
  return "es";
}

export function readLocaleFromCookieHeader(cookieHeader: string | null): AppLocale {
  if (!cookieHeader) return DEFAULT_LOCALE;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === LOCALE_COOKIE_NAME) {
      return normalizeLocale(decodeURIComponent(rest.join("=")));
    }
  }
  return DEFAULT_LOCALE;
}

export function getRequestLocale(
  request: Request,
  explicitLocale?: unknown
): AppLocale {
  if (typeof explicitLocale === "string" && explicitLocale.trim()) {
    return normalizeLocale(explicitLocale);
  }
  return readLocaleFromCookieHeader(request.headers.get("cookie"));
}

export function getAiLanguageDirective(locale: AppLocale): string {
  if (locale === "en-GB") {
    return (
      "LANGUAGE REQUIREMENT: Always respond in natural, clear British English (UK English spelling and conventions: organisation, summarise, authorise, programme, defence, counsel, solicitor, court, etc.), even when database records or legal references are stored in Spanish. Preserve exact Spanish statutory citations (e.g. art. 135.5 LEC) when relevant, and explain them clearly in British English."
    );
  }
  return "IDIOMA: Responde siempre en español claro, natural y profesional.";
}
