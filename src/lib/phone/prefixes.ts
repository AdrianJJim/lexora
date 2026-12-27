export interface PhonePrefixOption {
  code: string;
  iso: string;
  nameEs: string;
  nameEn: string;
}

export const PHONE_PREFIX_OPTIONS: readonly PhonePrefixOption[] = [
  { code: "+34", iso: "ES", nameEs: "España", nameEn: "Spain" },
  { code: "+44", iso: "GB", nameEs: "Reino Unido", nameEn: "United Kingdom" },
  { code: "+33", iso: "FR", nameEs: "Francia", nameEn: "France" },
  { code: "+351", iso: "PT", nameEs: "Portugal", nameEn: "Portugal" },
  { code: "+49", iso: "DE", nameEs: "Alemania", nameEn: "Germany" },
  { code: "+39", iso: "IT", nameEs: "Italia", nameEn: "Italy" },
  { code: "+353", iso: "IE", nameEs: "Irlanda", nameEn: "Ireland" },
  { code: "+31", iso: "NL", nameEs: "Países Bajos", nameEn: "Netherlands" },
  { code: "+32", iso: "BE", nameEs: "Bélgica", nameEn: "Belgium" },
  { code: "+41", iso: "CH", nameEs: "Suiza", nameEn: "Switzerland" },
  { code: "+376", iso: "AD", nameEs: "Andorra", nameEn: "Andorra" },
  { code: "+43", iso: "AT", nameEs: "Austria", nameEn: "Austria" },
  { code: "+48", iso: "PL", nameEs: "Polonia", nameEn: "Poland" },
  { code: "+40", iso: "RO", nameEs: "Rumanía", nameEn: "Romania" },
  { code: "+46", iso: "SE", nameEs: "Suecia", nameEn: "Sweden" },
  { code: "+47", iso: "NO", nameEs: "Noruega", nameEn: "Norway" },
  { code: "+45", iso: "DK", nameEs: "Dinamarca", nameEn: "Denmark" },
  { code: "+1", iso: "US", nameEs: "EE. UU. / Canadá", nameEn: "USA / Canada" },
  { code: "+52", iso: "MX", nameEs: "México", nameEn: "Mexico" },
  { code: "+54", iso: "AR", nameEs: "Argentina", nameEn: "Argentina" },
  { code: "+57", iso: "CO", nameEs: "Colombia", nameEn: "Colombia" },
  { code: "+56", iso: "CL", nameEs: "Chile", nameEn: "Chile" },
  { code: "+51", iso: "PE", nameEs: "Perú", nameEn: "Peru" },
  { code: "+593", iso: "EC", nameEs: "Ecuador", nameEn: "Ecuador" },
  { code: "+58", iso: "VE", nameEs: "Venezuela", nameEn: "Venezuela" },
  { code: "+55", iso: "BR", nameEs: "Brasil", nameEn: "Brazil" },
  { code: "+212", iso: "MA", nameEs: "Marruecos", nameEn: "Morocco" },
  { code: "+61", iso: "AU", nameEs: "Australia", nameEn: "Australia" },
] as const;

/** Prefijos ordenados de mayor a menor longitud para evitar colisiones (+351 antes que +3) */
const PREFIXES_BY_LENGTH = [...PHONE_PREFIX_OPTIONS].sort(
  (a, b) => b.code.length - a.code.length
);

export const DEFAULT_PHONE_PREFIX = "+34";

export interface ParsedPhone {
  prefix: string;
  nationalNumber: string;
}

/**
 * Separa un teléfono guardado en prefijo internacional + número local.
 * Acepta formatos como "+34 612 345 678", "+447700900123", "0034 612 345 678" o "612 345 678".
 */
export function parsePhoneWithPrefix(
  rawValue: string,
  fallbackPrefix: string = DEFAULT_PHONE_PREFIX
): ParsedPhone {
  const trimmed = (rawValue ?? "").trim();
  if (!trimmed) {
    return { prefix: fallbackPrefix, nationalNumber: "" };
  }

  let normalized = trimmed;
  if (normalized.startsWith("00")) {
    normalized = `+${normalized.slice(2).trimStart()}`;
  }

  if (normalized.startsWith("+")) {
    const compact = `+${normalized.slice(1).replace(/^[\s-]+/, "")}`;
    for (const option of PREFIXES_BY_LENGTH) {
      if (compact.startsWith(option.code)) {
        const rest = compact.slice(option.code.length).replace(/^[\s\-()]+/, "");
        return { prefix: option.code, nationalNumber: rest };
      }
    }
    // Prefijo internacional no listado: extraer +XXX si viene seguido de espacio
    const customMatch = /^(\+\d{1,4})\s+(.*)$/.exec(compact);
    if (customMatch) {
      return {
        prefix: customMatch[1],
        nationalNumber: customMatch[2].trim(),
      };
    }
  }

  return {
    prefix: fallbackPrefix,
    nationalNumber: trimmed,
  };
}

/**
 * Combina prefijo y número local en un formato limpio.
 * Devuelve "" si no hay número local (para respetar campos opcionales y obligatorios).
 */
export function formatPhoneWithPrefix(
  prefix: string,
  nationalNumber: string
): string {
  const cleanLocal = nationalNumber.trim();
  if (!cleanLocal) return "";

  // Si el usuario pegó un número que ya trae prefijo internacional, respetarlo
  if (cleanLocal.startsWith("+") || cleanLocal.startsWith("00")) {
    const reparsed = parsePhoneWithPrefix(cleanLocal, prefix);
    return reparsed.nationalNumber
      ? `${reparsed.prefix} ${reparsed.nationalNumber}`
      : "";
  }

  const cleanPrefix = prefix.startsWith("+") ? prefix : `+${prefix}`;
  return `${cleanPrefix} ${cleanLocal}`;
}

/**
 * Convierte cualquier teléfono (nacional o internacional con prefijo) en los dígitos
 * esperados por `https://wa.me/<digits>`.
 */
export function toWhatsAppDigits(phone: string): string {
  const trimmed = (phone ?? "").trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("+")) {
    return trimmed.slice(1).replace(/[^\d]/g, "");
  }
  if (trimmed.startsWith("00")) {
    return trimmed.slice(2).replace(/[^\d]/g, "");
  }

  const digits = trimmed.replace(/[^\d]/g, "");
  if (digits.length === 9) {
    return `34${digits}`;
  }
  return digits;
}
