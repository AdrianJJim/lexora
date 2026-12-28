"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_PHONE_PREFIX,
  PHONE_PREFIX_OPTIONS,
  formatPhoneWithPrefix,
  parsePhoneWithPrefix,
} from "@/lib/phone/prefixes";
import { useLocaleOptional } from "@/components/i18n/LocaleProvider";

interface PhoneInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoComplete?: string;
}

export function PhoneInput({
  id,
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder,
  autoComplete = "tel-national",
}: PhoneInputProps) {
  const { locale } = useLocaleOptional();
  const isEn = locale === "en-GB";
  const defaultPrefix = isEn ? "+44" : DEFAULT_PHONE_PREFIX;

  const parsed = parsePhoneWithPrefix(value, defaultPrefix);
  const [selectedPrefix, setSelectedPrefix] = useState<string>(parsed.prefix);

  // Sincroniza el prefijo cuando cambia un valor externo con prefijo explícito (p. ej. al abrir editar ficha)
  useEffect(() => {
    if (!value.trim()) return;
    const next = parsePhoneWithPrefix(value, selectedPrefix);
    if (next.prefix !== selectedPrefix) {
      setSelectedPrefix(next.prefix);
    }
  }, [value, selectedPrefix]);

  // Si el campo está vacío y el usuario cambia el idioma antes de escribir, adapta el prefijo inicial
  const activePrefix = value.trim() ? parsed.prefix : selectedPrefix;
  const nationalNumber = parsed.nationalNumber;

  const hasCustomPrefix = !PHONE_PREFIX_OPTIONS.some(
    (opt) => opt.code === activePrefix
  );

  function handlePrefixChange(nextPrefix: string) {
    setSelectedPrefix(nextPrefix);
    if (nationalNumber.trim()) {
      onChange(formatPhoneWithPrefix(nextPrefix, nationalNumber));
    }
  }

  function handleNumberChange(rawInput: string) {
    const trimmed = rawInput.trimStart();
    if (trimmed.startsWith("+") || trimmed.startsWith("00")) {
      const detected = parsePhoneWithPrefix(trimmed, activePrefix);
      setSelectedPrefix(detected.prefix);
      onChange(
        formatPhoneWithPrefix(detected.prefix, detected.nationalNumber)
      );
      return;
    }
    onChange(formatPhoneWithPrefix(activePrefix, rawInput));
  }

  const effectivePlaceholder =
    placeholder ??
    (activePrefix === "+44"
      ? "7700 900123"
      : activePrefix === "+34"
      ? "600 123 456"
      : isEn
      ? "Phone number"
      : "Número de teléfono");

  return (
    <div className="flex w-full min-w-0 items-stretch rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] transition-colors focus-within:border-[var(--dd-primary)]">
      <select
        id={`${id}-prefix`}
        aria-label={isEn ? "Country dialling code" : "Prefijo telefónico"}
        disabled={disabled}
        value={activePrefix}
        onChange={(e) => handlePrefixChange(e.target.value)}
        className="w-[94px] shrink-0 rounded-l-[var(--dd-radius-md)] border-r border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] tabular-nums focus:outline-none"
      >
        {hasCustomPrefix && (
          <option value={activePrefix}>{activePrefix}</option>
        )}
        {PHONE_PREFIX_OPTIONS.map((opt) => (
          <option
            key={`${opt.iso}-${opt.code}`}
            value={opt.code}
            title={isEn ? opt.nameEn : opt.nameEs}
          >
            {opt.code} {opt.iso}
          </option>
        ))}
      </select>
      <input
        id={id}
        type="tel"
        required={required}
        disabled={disabled}
        autoComplete={autoComplete}
        value={nationalNumber}
        onChange={(e) => handleNumberChange(e.target.value)}
        placeholder={effectivePlaceholder}
        className="min-w-0 flex-1 rounded-r-[var(--dd-radius-md)] bg-transparent px-3 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:outline-none"
      />
    </div>
  );
}
