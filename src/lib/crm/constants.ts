import type {
  ActivityType,
  ClientStatus,
  ClientType,
  ContactType,
  DocumentCategory,
  Jurisdiction,
  MatterStatus,
  MessageChannel,
} from "@/types/database";

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  individual: "Particular",
  company: "Empresa",
};

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  active: "Activo",
  potential: "Potencial",
  inactive: "Inactivo",
};

export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  procurador: "Procurador/a",
  perito: "Perito",
  abogado_contrario: "Abogado/a contrario/a",
  parte_contraria: "Parte contraria",
  juzgado: "Juzgado u órgano",
  notario: "Notaría",
  otro: "Otro",
};

export const MESSAGE_CHANNEL_LABELS: Record<MessageChannel, string> = {
  portal: "Portal del cliente",
  email: "Correo electrónico",
  whatsapp: "WhatsApp",
  nota: "Nota de llamada",
};

export const REFERRAL_SOURCE_SUGGESTIONS: string[] = [
  "Recomendación de cliente",
  "Búsqueda web / Google",
  "Asesoría o despacho colaborador",
  "Colegio de Abogados",
  "Redes sociales / LinkedIn",
  "Cliente recurrente",
  "Otro",
];

export const JURISDICTION_LABELS: Record<Jurisdiction, string> = {
  civil: "Civil",
  mercantil: "Mercantil",
  familia: "Familia",
  penal: "Penal",
  social: "Social / Laboral",
  contencioso: "Contencioso-administrativo",
  administrativa: "Vía administrativa",
  extrajudicial: "Extrajudicial",
};

export const MATTER_STATUS_LABELS: Record<MatterStatus, string> = {
  abierto: "Abierto",
  en_tramite: "En trámite",
  suspendido: "Suspendido",
  cerrado: "Cerrado",
  archivado: "Archivado",
};

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  actuacion: "Actuación",
  nota: "Nota interna",
  llamada: "Llamada",
  escrito: "Escrito",
  notificacion: "Notificación",
  ia: "Lexor",
};

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  escrito: "Escrito",
  resolucion: "Resolución",
  notificacion_lexnet: "Notificación LexNET",
  prueba: "Prueba",
  contrato: "Contrato",
  hoja_encargo: "Hoja de encargo",
  otro: "Otro",
};

export const ACTIVE_MATTER_STATUSES: MatterStatus[] = [
  "abierto",
  "en_tramite",
  "suspendido",
];

/** Normaliza texto eliminando tildes y pasando a minúsculas para búsqueda tolerante */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Normaliza teléfonos eliminando espacios, guiones y paréntesis */
export function normalizePhone(value: string): string {
  return value.replace(/[\s\-().+]/g, "");
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size >= 10 || unitIndex === 0 ? size.toFixed(0) : size.toFixed(1)} ${units[unitIndex]}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(iso: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Extrae un fragmento corto alrededor de la coincidencia dentro de un texto */
export function buildTextSnippet(
  text: string,
  query: string,
  maxLength = 150
): string {
  const cleanText = text.replace(/\s+/g, " ").trim();
  if (!cleanText) return "";

  const normalizedText = normalizeSearchText(cleanText);
  const normalizedQuery = normalizeSearchText(query);
  const idx = normalizedQuery ? normalizedText.indexOf(normalizedQuery) : -1;

  if (idx === -1) {
    return cleanText.length > maxLength
      ? `${cleanText.slice(0, maxLength)}…`
      : cleanText;
  }

  const start = Math.max(0, idx - 45);
  const end = Math.min(cleanText.length, start + maxLength);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < cleanText.length ? "…" : "";
  return `${prefix}${cleanText.slice(start, end)}${suffix}`;
}
