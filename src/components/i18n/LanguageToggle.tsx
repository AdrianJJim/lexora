"use client";

import { Globe } from "lucide-react";
import { useLocale } from "./LocaleProvider";

interface LanguageToggleProps {
  compact?: boolean;
}

export function LanguageToggle({ compact = false }: LanguageToggleProps) {
  const { isEn, toggleLocale } = useLocale();

  return (
    <button
      type="button"
      onClick={toggleLocale}
      data-no-translate="true"
      aria-label={isEn ? "Cambiar idioma a Español" : "Switch language to English (UK)"}
      title={isEn ? "Cambiar a Español (ES)" : "Switch to English (UK)"}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] py-2 text-xs font-semibold text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[38px] ${
        compact ? "min-w-[38px] px-2 sm:px-2.5" : "px-3"
      }`}
    >
      <Globe
        className={`h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)] ${
          compact ? "hidden sm:inline" : ""
        }`}
        aria-hidden="true"
      />
      <span>{isEn ? "EN" : "ES"}</span>
    </button>
  );
}
