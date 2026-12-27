import { CORE_AUTH_LANDING_EN_GB } from "./dictionaries/core-auth-landing";
import { PORTAL_CLIENTS_CONTACTS_EN_GB } from "./dictionaries/portal-clients-contacts";
import { MATTERS_DOCS_DEADLINES_EN_GB } from "./dictionaries/matters-docs-deadlines";

/**
 * Diccionario unificado Español -> Inglés Británico (en-GB) para toda la interfaz de Lexora.
 * Solo traduce cadenas de interfaz reconocidas y patrones estructurados; nunca altera
 * nombres propios de clientes, expedientes ni documentos legales del usuario.
 */
const EXACT_PHRASES: Record<string, string> = {
  ...CORE_AUTH_LANDING_EN_GB,
  ...PORTAL_CLIENTS_CONTACTS_EN_GB,
  ...MATTERS_DOCS_DEADLINES_EN_GB,
};

const PATTERN_RULES: Array<{
  pattern: RegExp;
  replace: (...args: string[]) => string;
}> = [
  // Saludos y etiquetas con variables intercaladas
  {
    pattern: /^Hola,\s+(.+)$/,
    replace: (_, name) => `Hello, ${name}`,
  },
  {
    pattern: /^·\s*Letrado:\s*(.+)$/,
    replace: (_, lawyer) => `· Solicitor: ${lawyer}`,
  },
  {
    pattern: /^(.+?)\s+·\s+Letrado:\s*(.+)$/,
    replace: (_, firm, lawyer) => `${firm} · Solicitor: ${lawyer}`,
  },
  {
    pattern: /^PASO\s+(\d+)$/,
    replace: (_, n) => `STEP ${n}`,
  },

  // Fechas, vencimientos, plazos y referencias en Dashboard y Plazos
  {
    pattern: /^Vence\s+(.+)$/,
    replace: (_, rest) =>
      `Due ${rest
        .replace(/·\s*Gracia\s+/g, "· Grace ")
        .replace(/·\s*Exp\.\s+/g, "· Matter ")}`,
  },
  {
    pattern: /^·\s*Gracia\s+(.+)$/,
    replace: (_, rest) =>
      `· Grace ${rest.replace(/·\s*Exp\.\s+/g, "· Matter ")}`,
  },
  {
    pattern: /^·\s*Exp\.\s+(.+)$/,
    replace: (_, ref) => `· Matter ${ref}`,
  },
  {
    pattern: /^·\s*Asunto\s+(.+)$/,
    replace: (_, ref) => `· Matter ${ref}`,
  },
  {
    pattern: /^Asunto\s+(\d{4}\/\d+.*)$/,
    replace: (_, rest) => `Matter ${rest}`,
  },
  {
    pattern: /^En\s+(\d+)\s+d$/,
    replace: (_, d) => `In ${d} d`,
  },
  {
    pattern: /^En\s+(\d+)\s+días?\s+hábiles?$/,
    replace: (_, d) => `In ${d} working ${d === "1" ? "day" : "days"}`,
  },
  {
    pattern: /^Vencido hace\s+(\d+)\s+días?$/,
    replace: (_, d) => `Overdue by ${d} ${d === "1" ? "day" : "days"}`,
  },
  {
    pattern: /^(\d+)\s+pendiente\(s\)$/,
    replace: (_, n) => `${n} pending`,
  },
  {
    pattern: /^(\d+)\s+asuntos?$/,
    replace: (_, n) => `${n} ${n === "1" ? "matter" : "matters"}`,
  },
  {
    pattern: /^(\d+)\s+asuntos?\s+total(?:es)?$/,
    replace: (_, n) => `${n} total ${n === "1" ? "matter" : "matters"}`,
  },
  {
    pattern: /^asunto total$/,
    replace: () => "total matter",
  },
  {
    pattern: /^asuntos totales$/,
    replace: () => "total matters",
  },
  {
    pattern: /^y\s+(\d+)\s+más$/,
    replace: (_, n) => `and ${n} more`,
  },
  {
    pattern: /^documento pendiente$/,
    replace: () => "document awaiting",
  },
  {
    pattern: /^documentos pendientes$/,
    replace: () => "documents awaiting",
  },

  // Contadores en encabezados de tarjetas (cuando están en un solo nodo)
  {
    pattern: /^Pendientes de tu firma\s*\((\d+)\)$/,
    replace: (_, n) => `Awaiting your signature (${n})`,
  },
  {
    pattern: /^Firmados\s*\((\d+)\)$/,
    replace: (_, n) => `Signed (${n})`,
  },
  {
    pattern: /^Documentos\s*\((\d+)\)$/,
    replace: (_, n) => `Documents (${n})`,
  },
  {
    pattern: /^Documentos compartidos\s*\((\d+)\)$/,
    replace: (_, n) => `Shared documents (${n})`,
  },
  {
    pattern: /^Documentos para firmar\s*\((\d+)\)$/,
    replace: (_, n) => `Documents to sign (${n})`,
  },
  {
    pattern: /^Novedades de tu asunto\s*\((\d+)\)$/,
    replace: (_, n) => `Updates on your matter (${n})`,
  },
  {
    pattern: /^Citas y señalamientos\s*\((\d+)\)$/,
    replace: (_, n) => `Appointments & hearings (${n})`,
  },
  {
    pattern: /^Ver todos\s*\((\d+)\)$/,
    replace: (_, n) => `View all (${n})`,
  },
  {
    pattern: /^Campos configurados\s*\((\d+\/\d+)\)$/,
    replace: (_, ratio) => `Configured fields (${ratio})`,
  },
  {
    pattern: /^Festivos activos en\s+(\d{4})$/,
    replace: (_, year) => `Active public holidays in ${year}`,
  },
  {
    pattern: /^Enviado el\s+(.+)$/,
    replace: (_, date) => `Sent on ${date}`,
  },
  {
    pattern: /^Firmado el\s+(.+)$/,
    replace: (_, date) => `Signed on ${date}`,
  },
  {
    pattern: /^Emitido por\s+(.+)$/,
    replace: (_, name) => `Issued by ${name}`,
  },
  {
    pattern: /^Creada el\s+(.+)$/,
    replace: (_, date) => `Created on ${date}`,
  },
  {
    pattern: /^Fecha:\s+(.+)$/,
    replace: (_, date) => `Date: ${date}`,
  },
  {
    pattern: /^Importe:\s+(.+)$/,
    replace: (_, amount) => `Amount: ${amount}`,
  },
  {
    pattern: /^Conversación con\s+(.+)$/,
    replace: (_, firm) => `Conversation with ${firm}`,
  },
  {
    pattern: /^Pedir firma electrónica a\s+(.+)$/,
    replace: (_, name) => `Request electronic signature from ${name}`,
  },
  {
    pattern: /^Tienes\s+(\d+)\s+documentos?\s+pendientes?\s+de firmar$/,
    replace: (_, n) =>
      `You have ${n} ${n === "1" ? "document" : "documents"} awaiting signature`,
  },
  {
    pattern: /^Importar\s+(\d+)\s+cliente\(s\)\s+válidos$/,
    replace: (_, n) => `Import ${n} valid client(s)`,
  },
  {
    pattern: /^Escribe tu consulta sobre el asunto\s+(.+)\.\.\.$/,
    replace: (_, ref) => `Write your enquiry about matter ${ref}...`,
  },
  {
    pattern: /^Escribe una actualización sobre el expediente\s+(.+)\.\.\.$/,
    replace: (_, ref) => `Write an update on matter ${ref}...`,
  },
  {
    pattern: /^Nueva subcarpeta dentro de «(.+)» \*$/,
    replace: (_, folder) => `New subfolder inside “${folder}” *`,
  },
  {
    pattern: /^·\s*Act\.$/,
    replace: () => "· Updated",
  },
];

/**
 * Traduce una cadena de interfaz del español al inglés británico (en-GB).
 * Normaliza saltos de línea/espacios internos de JSX y conserva espacios
 * iniciales/finales así como el indicador " *" de campo obligatorio.
 */
export function translateTextToEnGb(raw: string): string {
  const leading = raw.match(/^\s*/)?.[0] ?? "";
  const trailing = raw.match(/\s*$/)?.[0] ?? "";
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (!normalized) return raw;

  // 1. Coincidencia exacta directa
  if (EXACT_PHRASES[normalized]) {
    return `${leading}${EXACT_PHRASES[normalized]}${trailing}`;
  }

  // 2. Coincidencia exacta con indicador " *" de obligatorio al final
  if (normalized.endsWith(" *")) {
    const base = normalized.slice(0, -2).trimEnd();
    if (EXACT_PHRASES[base]) {
      return `${leading}${EXACT_PHRASES[base]} *${trailing}`;
    }
  }

  // 3. Reglas paramétricas seguras
  for (const rule of PATTERN_RULES) {
    if (rule.pattern.test(normalized)) {
      const replaced = normalized.replace(rule.pattern, rule.replace);
      if (replaced !== normalized) {
        return `${leading}${replaced}${trailing}`;
      }
    }
  }

  return raw;
}
