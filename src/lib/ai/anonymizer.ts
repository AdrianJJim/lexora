export interface KnownEntity {
  role: "CLIENTE" | "CONTRARIO" | "LETRADO" | "PROCURADOR" | "ABOGADO" | "DESPACHO";
  value: string;
}

export interface PrivacyReport {
  enabled: boolean;
  mode: "pseudonymized" | "visual_direct" | "unprotected";
  protectedCount: number;
  categories: {
    names: number;
    taxIds: number;
    emails: number;
    phones: number;
    ibans: number;
  };
  summary: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Crea una sesión reversible de pseudonimización PII para proteger el secreto
 * profesional del despacho antes de enviar textos a modelos de IA externos.
 */
export function createPiiSession(knownEntities: KnownEntity[] = []) {
  const tokenToOriginal = new Map<string, string>();
  const normalizedValueToToken = new Map<string, string>();

  const counters = {
    CLIENTE: 0,
    CONTRARIO: 0,
    LETRADO: 0,
    PROCURADOR: 0,
    ABOGADO: 0,
    DESPACHO: 0,
    NIF: 0,
    EMAIL: 0,
    TELEFONO: 0,
    IBAN: 0,
  };

  type CategoryPrefix = keyof typeof counters;

  function allocateToken(prefix: CategoryPrefix, rawValue: string): string {
    const clean = rawValue.trim();
    const lookupKey = `${prefix}:${clean.toLowerCase()}`;
    const existing = normalizedValueToToken.get(lookupKey);
    if (existing) return existing;

    counters[prefix] += 1;
    const token = `[${prefix}_${counters[prefix]}]`;
    tokenToOriginal.set(token, clean);
    normalizedValueToToken.set(lookupKey, token);
    return token;
  }

  // Pre-registrar entidades conocidas más largas primero para evitar reemplazos parciales
  const sortedEntities = [...knownEntities]
    .filter((e) => e.value && e.value.trim().length >= 3)
    .sort((a, b) => b.value.trim().length - a.value.trim().length);

  for (const entity of sortedEntities) {
    allocateToken(entity.role, entity.value);
  }

  function anonymize(input: string): string {
    if (!input) return input;
    let out = input;

    // 1. Nombres y entidades conocidas del expediente
    for (const entity of sortedEntities) {
      const val = entity.value.trim();
      const token = normalizedValueToToken.get(
        `${entity.role}:${val.toLowerCase()}`
      );
      if (!token) continue;
      const re = new RegExp(`(?<![A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ])${escapeRegExp(val)}(?![A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ])`, "gi");
      out = out.replace(re, token);
    }

    // 2. IBAN (español o europeo)
    out = out.replace(
      /(?<![A-Z0-9])\bES\d{2}(?:[\s-]?\d{4}){5}\b(?![A-Z0-9])/gi,
      (match) => allocateToken("IBAN", match)
    );

    // 3. Correos electrónicos
    out = out.replace(
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
      (match) => allocateToken("EMAIL", match)
    );

    // 4. DNI, NIE y CIF españoles
    out = out.replace(
      /(?<![A-Z0-9])\b(?:[XYZ]-?\d{7}-?[A-Z]|\d{8}-?[A-Z]|[ABCDEFGHJNPQRSUVW]-?\d{7}-?[0-9A-J])\b(?![A-Z0-9])/gi,
      (match) => allocateToken("NIF", match)
    );

    // 5. Teléfonos españoles (9 dígitos empezando por 6/7/8/9, con o sin +34; no trocea NIGs largos)
    out = out.replace(
      /(?<!\d)(?:\+34[\s.-]?)?(?:[6789]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}|[6789]\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2})(?!\d)/g,
      (match) => allocateToken("TELEFONO", match)
    );

    return out;
  }

  function rehydrate(input: string): string {
    if (!input || tokenToOriginal.size === 0) return input;
    return input.replace(
      /\[(?:CLIENTE|CONTRARIO|LETRADO|PROCURADOR|ABOGADO|DESPACHO|NIF|EMAIL|TELEFONO|IBAN)_\d+\]/g,
      (token) => tokenToOriginal.get(token) ?? token
    );
  }

  function rehydrateDeep<T>(value: T): T {
    if (typeof value === "string") {
      return rehydrate(value) as T;
    }
    if (Array.isArray(value)) {
      return value.map((item) => rehydrateDeep(item)) as T;
    }
    if (value && typeof value === "object") {
      const result: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        result[k] = rehydrateDeep(v);
      }
      return result as T;
    }
    return value;
  }

  function report(): PrivacyReport {
    const names =
      counters.CLIENTE +
      counters.CONTRARIO +
      counters.LETRADO +
      counters.PROCURADOR +
      counters.ABOGADO +
      counters.DESPACHO;
    const taxIds = counters.NIF;
    const emails = counters.EMAIL;
    const phones = counters.TELEFONO;
    const ibans = counters.IBAN;
    const protectedCount = names + taxIds + emails + phones + ibans;

    const parts: string[] = [];
    if (names > 0) parts.push(`${names} ${names === 1 ? "nombre" : "nombres"}`);
    if (taxIds > 0) parts.push(`${taxIds} NIF/CIF`);
    if (emails > 0) parts.push(`${emails} ${emails === 1 ? "correo" : "correos"}`);
    if (phones > 0) parts.push(`${phones} ${phones === 1 ? "teléfono" : "teléfonos"}`);
    if (ibans > 0) parts.push(`${ibans} IBAN`);

    const summary =
      protectedCount > 0
        ? `Escudo PII: ${protectedCount} datos protegidos antes de enviar a Gemini (${parts.join(", ")}).`
        : "Escudo PII activo: no se detectaron identificadores personales sensibles en el texto.";

    return {
      enabled: true,
      mode: "pseudonymized",
      protectedCount,
      categories: { names, taxIds, emails, phones, ibans },
      summary,
    };
  }

  return {
    anonymize,
    rehydrate,
    rehydrateDeep,
    report,
  };
}
