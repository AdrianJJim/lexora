import { sanitizeSafeImageUrl } from "@/lib/security/url-guard";
import type {
  ActivityType,
  ClientStatus,
  ClientType,
  ContactType,
  DocumentCategory,
  EngagementStatus,
  Jurisdiction,
  LetterheadConfig,
  LetterheadFontFamily,
  MatterFeeType,
  MatterInstanceStage,
  MatterPartyRole,
  MatterStatus,
  MessageChannel,
  TemplateType,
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
  nota: "Nota",
  escrito: "Escrito presentado",
  notificacion: "Notificación recibida",
  resolucion: "Resolución",
  llamada: "Llamada",
  email: "Email",
  reunion: "Reunión",
  vista: "Vista",
  otro: "Otro",
  actuacion: "Actuación",
  ia: "Lexor",
};

/** Los 9 tipos oficiales de actuación del formulario de Despachator */
export const DESPACHATOR_ACTIVITY_TYPES: ActivityType[] = [
  "nota",
  "escrito",
  "notificacion",
  "resolucion",
  "llamada",
  "email",
  "reunion",
  "vista",
  "otro",
];

export const MATTER_FEE_TYPE_LABELS: Record<MatterFeeType, string> = {
  fijo: "Cantidad fija",
  horas: "Por horas",
  cuota_litis: "Cuota litis",
  mixto: "Mixto",
  iguala: "Iguala",
};

export const ENGAGEMENT_STATUS_LABELS: Record<EngagementStatus, string> = {
  pendiente: "Pendiente",
  enviada: "Enviada al cliente",
  firmada: "Firmada",
  no_aplica: "No requiere",
};

export const MATTER_PARTY_ROLE_LABELS: Record<MatterPartyRole, string> = {
  cliente_adicional: "Cliente adicional",
  parte_contraria: "Parte contraria",
  abogado_contrario: "Letrado contrario",
  procurador: "Procurador/a",
  perito: "Perito",
  notario: "Notaría",
  juzgado: "Órgano judicial",
  otro: "Otro interviniente",
};

export const MATTER_INSTANCE_STAGE_LABELS: Record<MatterInstanceStage, string> = {
  primera_instancia: "Primera instancia",
  apelacion: "Apelación",
  casacion: "Casación",
  ejecucion: "Ejecución",
  recurso_suplicacion: "Suplicación",
  via_administrativa: "Vía administrativa",
  otra: "Otra instancia",
};

export const CLIENT_POSITION_SUGGESTIONS: string[] = [
  "Demandante / Actor",
  "Demandado",
  "Recurrente",
  "Recurrido",
  "Ejecutante",
  "Ejecutado",
  "Acusación particular",
  "Investigado / Acusado",
  "Solicitante / Consultante",
];

export const DEFAULT_DOCUMENT_FOLDERS: string[] = [
  "General",
  "Escritos",
  "Resoluciones y notificaciones",
  "Pruebas",
  "Hoja de encargo y facturación",
];

/** Estructura numerada estándar opcional de carpetas por expediente */
export const NUMBERED_MATTER_FOLDERS: string[] = [
  "01. Encargo y cliente",
  "02. Escritos",
  "03. Resoluciones y notificaciones",
  "04. Pruebas",
  "05. Comunicaciones",
];

/** Cuota por defecto del archivo del despacho (10 GB) */
export const FIRM_STORAGE_QUOTA_BYTES = 10 * 1024 * 1024 * 1024;

export function formatCurrencyEur(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "—";
  }
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatMinutesAsHours(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "0 h";
  const hrs = Math.floor(totalMinutes / 60);
  const mins = Math.round(totalMinutes % 60);
  if (hrs === 0) return `${mins} min`;
  if (mins === 0) return `${hrs} h`;
  return `${hrs} h ${mins} min`;
}

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  escrito: "Escrito",
  resolucion: "Resolución",
  notificacion_lexnet: "Notificación LexNET",
  prueba: "Prueba",
  contrato: "Contrato",
  hoja_encargo: "Hoja de encargo",
  otro: "Otro",
};

export const TEMPLATE_TYPE_LABELS: Record<TemplateType, string> = {
  escrito_tramite: "Escrito de trámite",
  demanda_contestacion: "Demanda o contestación",
  recurso: "Recurso",
  contrato: "Contrato",
  carta_burofax: "Carta o burofax",
  hoja_encargo: "Hoja de encargo",
  otro: "Otro",
};

export const TEMPLATE_TYPES: TemplateType[] = [
  "escrito_tramite",
  "demanda_contestacion",
  "recurso",
  "contrato",
  "carta_burofax",
  "hoja_encargo",
  "otro",
];

export const LETTERHEAD_FONT_OPTIONS: LetterheadFontFamily[] = [
  "Georgia",
  "Times New Roman",
  "Calibri",
  "Arial",
  "Garamond",
];

export const DEFAULT_LETTERHEAD_CONFIG: LetterheadConfig = {
  logo_url: "",
  secondary_logo_url: "",
  logo_position: "left",
  logo_width_px: 130,
  header_text: "",
  footer_text: "",
  show_page_numbers: true,
  font_family: "Georgia",
  font_size_pt: 11,
  line_spacing: 1.5,
};

export function normalizeLetterheadConfig(
  raw?: Partial<LetterheadConfig> | null
): LetterheadConfig {
  const position =
    raw?.logo_position === "center" || raw?.logo_position === "right"
      ? raw.logo_position
      : "left";
  const font = LETTERHEAD_FONT_OPTIONS.includes(
    raw?.font_family as LetterheadFontFamily
  )
    ? (raw?.font_family as LetterheadFontFamily)
    : DEFAULT_LETTERHEAD_CONFIG.font_family;
  const widthRaw = Number(raw?.logo_width_px);
  const logoWidth =
    Number.isFinite(widthRaw) && widthRaw >= 60 && widthRaw <= 260
      ? Math.round(widthRaw)
      : DEFAULT_LETTERHEAD_CONFIG.logo_width_px;
  const sizeRaw = Number(raw?.font_size_pt);
  const fontSize =
    Number.isFinite(sizeRaw) && sizeRaw >= 9 && sizeRaw <= 14
      ? Math.round(sizeRaw * 2) / 2
      : DEFAULT_LETTERHEAD_CONFIG.font_size_pt;
  const spacingRaw = Number(raw?.line_spacing);
  const lineSpacing =
    Number.isFinite(spacingRaw) && spacingRaw >= 1 && spacingRaw <= 2.2
      ? Math.round(spacingRaw * 100) / 100
      : DEFAULT_LETTERHEAD_CONFIG.line_spacing;

  return {
    logo_url: sanitizeSafeImageUrl(raw?.logo_url, { allowDataUri: true }),
    secondary_logo_url: sanitizeSafeImageUrl(raw?.secondary_logo_url, {
      allowDataUri: true,
    }),
    logo_position: position,
    logo_width_px: logoWidth,
    header_text:
      typeof raw?.header_text === "string"
        ? raw.header_text.slice(0, 400)
        : "",
    footer_text:
      typeof raw?.footer_text === "string"
        ? raw.footer_text.slice(0, 400)
        : "",
    show_page_numbers:
      typeof raw?.show_page_numbers === "boolean"
        ? raw.show_page_numbers
        : DEFAULT_LETTERHEAD_CONFIG.show_page_numbers,
    font_family: font,
    font_size_pt: fontSize,
    line_spacing: lineSpacing,
  };
}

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
