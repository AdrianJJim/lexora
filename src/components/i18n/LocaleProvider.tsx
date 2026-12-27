"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  type AppLocale,
} from "@/lib/i18n/locale";
import { DomTranslator } from "@/lib/i18n/dom-translator";

interface LocaleContextValue {
  locale: AppLocale;
  isEn: boolean;
  setLocale: (next: AppLocale) => void;
  toggleLocale: () => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

function applyLocaleToDocument(locale: AppLocale) {
  document.documentElement.lang = locale;
  document.documentElement.setAttribute("data-locale", locale);
}

function persistLocale(locale: AppLocale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // ignore private browsing storage errors
  }
  try {
    document.cookie = `${LOCALE_COOKIE_NAME}=${encodeURIComponent(
      locale
    )}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // ignore cookie errors
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(DEFAULT_LOCALE);
  const translatorRef = useRef<DomTranslator | null>(null);

  useEffect(() => {
    let initial: AppLocale = DEFAULT_LOCALE;
    const attr = document.documentElement.getAttribute("data-locale");
    if (attr) {
      initial = normalizeLocale(attr);
    } else {
      try {
        const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (saved) initial = normalizeLocale(saved);
      } catch {
        // ignore
      }
    }
    applyLocaleToDocument(initial);
    persistLocale(initial);
    setLocaleState(initial);
  }, []);

  useEffect(() => {
    if (!translatorRef.current) {
      translatorRef.current = new DomTranslator();
    }
    const translator = translatorRef.current;
    if (locale === "en-GB") {
      translator.enable();
    } else {
      translator.disable();
    }
  }, [locale]);

  useEffect(() => {
    return () => {
      translatorRef.current?.destroy();
    };
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    applyLocaleToDocument(next);
    persistLocale(next);
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === "es" ? "en-GB" : "es");
  }, [locale, setLocale]);

  return (
    <LocaleContext.Provider
      value={{
        locale,
        isEn: locale === "en-GB",
        setLocale,
        toggleLocale,
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale debe usarse dentro de LocaleProvider");
  }
  return ctx;
}

export function useLocaleOptional(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (ctx) return ctx;
  return {
    locale: DEFAULT_LOCALE,
    isEn: false,
    setLocale: () => {},
    toggleLocale: () => {},
  };
}
