import type { CustomFieldType } from "@/types/database";
import { normalizeSearchText } from "@/lib/crm/constants";

export const MAX_CLIENT_CUSTOM_FIELDS = 40;
export const MAX_CUSTOM_FIELD_OPTIONS = 30;

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: "Texto",
  number: "Número",
  date: "Fecha",
  select: "Lista desplegable",
  boolean: "Sí / No",
};

export const CUSTOM_FIELD_TYPE_DESCRIPTIONS: Record<CustomFieldType, string> = {
  text: "Texto libre (aseguradora, IBAN, referencia interna...)",
  number: "Valor numérico (n.º de empleados, porcentaje, importe...)",
  date: "Selector de fecha (nacimiento, vencimiento de póliza...)",
  select: "Opciones predefinidas elegibles en desplegable",
  boolean: "Casilla de verificación Sí / No",
};

export interface ClientCustomFieldSuggestion {
  label: string;
  fieldType: CustomFieldType;
  options?: string[];
}

export const CLIENT_CUSTOM_FIELD_SUGGESTIONS: ClientCustomFieldSuggestion[] = [
  { label: "Aseguradora", fieldType: "text" },
  { label: "N.º de póliza", fieldType: "text" },
  {
    label: "Idioma preferido",
    fieldType: "select",
    options: ["Español", "Catalán", "Euskera", "Gallego", "Inglés", "Francés"],
  },
  {
    label: "Modalidad de encargo",
    fieldType: "select",
    options: ["Hoja cerrada", "Iguala mensual", "Por horas", "Cuota litis"],
  },
  { label: "Fecha de nacimiento", fieldType: "date" },
  { label: "Cobertura de defensa jurídica", fieldType: "boolean" },
];

/**
 * Limpia y deduplica opciones de un campo de tipo lista desplegable.
 */
export function deduplicateCustomFieldOptions(options: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of options) {
    const clean = raw.trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= MAX_CUSTOM_FIELD_OPTIONS) break;
  }

  return result;
}

/**
 * Parsea opciones escritas separadas por comas o saltos de línea.
 */
export function parseCustomFieldOptions(rawText: string): string[] {
  if (!rawText) return [];
  return deduplicateCustomFieldOptions(rawText.split(/[,\r\n]+/));
}

/**
 * Genera una clave interna estable en snake_case (única dentro del despacho)
 * para almacenar el valor en JSONB y usarlo en plantillas {{cliente.campo.<clave>}}.
 */
export function generateCustomFieldKey(
  label: string,
  existingKeys: Iterable<string> = []
): string {
  const baseKey =
    normalizeSearchText(label)
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "campo";

  const taken = new Set(existingKeys);
  if (!taken.has(baseKey)) return baseKey;

  let suffix = 2;
  let candidate = `${baseKey}_${suffix}`;
  while (taken.has(candidate)) {
    suffix++;
    candidate = `${baseKey}_${suffix}`;
  }
  return candidate;
}

export function formatClientCustomFieldToken(fieldKey: string): string {
  return `{{cliente.campo.${fieldKey}}}`;
}
