import type {
  Client,
  ClientCustomFieldDefinition,
  Matter,
  MatterCustomFieldDefinition,
  Profile,
} from "@/types/database";

export type TemplateVariableGroup =
  | "Cliente"
  | "Expediente"
  | "Abogado"
  | "Despacho"
  | "Fecha"
  | "Escrito"
  | "Campos personalizados";

export interface TemplateVariableDef {
  key: string;
  label: string;
  group: TemplateVariableGroup;
  description: string;
  example: string;
}

/**
 * Las 17 variables oficiales listas para usar en plantillas de escritos
 * (3 de cliente + 7 de expediente + 3 de abogado + 2 de despacho + fecha + {{extra}}).
 */
export const CORE_TEMPLATE_VARIABLES: TemplateVariableDef[] = [
  // Cliente (3)
  {
    key: "cliente.nombre_completo",
    label: "Nombre completo del cliente",
    group: "Cliente",
    description: "Nombre y apellidos o razón social del cliente.",
    example: "Elena Prieto Navarro",
  },
  {
    key: "cliente.nif",
    label: "NIF / NIE / CIF del cliente",
    group: "Cliente",
    description: "Documento fiscal identificador del cliente.",
    example: "48592104G",
  },
  {
    key: "cliente.direccion",
    label: "Dirección del cliente",
    group: "Cliente",
    description: "Domicilio completo y localidad del cliente.",
    example: "C/ Velázquez 42, 3.º B, Madrid",
  },

  // Expediente (7)
  {
    key: "expediente.numero",
    label: "Número de expediente",
    group: "Expediente",
    description: "Referencia interna del expediente en el despacho.",
    example: "2026/0014",
  },
  {
    key: "expediente.organo_judicial",
    label: "Órgano judicial",
    group: "Expediente",
    description: "Juzgado, tribunal u órgano administrativo.",
    example: "Juzgado de Primera Instancia n.º 12 de Madrid",
  },
  {
    key: "expediente.numero_autos",
    label: "Número de autos",
    group: "Expediente",
    description: "Número de autos, procedimiento o rollo.",
    example: "418/2026",
  },
  {
    key: "expediente.tipo_procedimiento",
    label: "Tipo de procedimiento",
    group: "Expediente",
    description: "Clase de procedimiento (ordinario, verbal, monitorio, etc.).",
    example: "Juicio Verbal",
  },
  {
    key: "expediente.nig",
    label: "NIG",
    group: "Expediente",
    description: "Número de Identificación General del procedimiento.",
    example: "2807942120260012345",
  },
  {
    key: "expediente.parte_contraria",
    label: "Parte contraria",
    group: "Expediente",
    description: "Nombre o razón social de la parte contraria.",
    example: "Inversiones Solares Sur, S.L.",
  },
  {
    key: "expediente.procurador",
    label: "Procurador/a",
    group: "Expediente",
    description: "Procurador/a de los Tribunales designado en el asunto.",
    example: "D.ª Carmen Delgado Ruiz",
  },

  // Abogado responsable (3)
  {
    key: "abogado.nombre",
    label: "Nombre del abogado responsable",
    group: "Abogado",
    description: "Nombre completo del letrado responsable del asunto.",
    example: "Pedro Morales Vega",
  },
  {
    key: "abogado.numero_colegiado",
    label: "Número de colegiado",
    group: "Abogado",
    description: "Número de colegiación del letrado.",
    example: "98.412",
  },
  {
    key: "abogado.colegio",
    label: "Colegio de abogados",
    group: "Abogado",
    description: "Ilustre Colegio de la Abogacía al que pertenece.",
    example: "ICAM (Madrid)",
  },

  // Despacho (2)
  {
    key: "despacho.nombre",
    label: "Nombre del despacho",
    group: "Despacho",
    description: "Nombre comercial o razón social del despacho.",
    example: "Morales & Asociados Abogados",
  },
  {
    key: "despacho.ciudad",
    label: "Ciudad del despacho",
    group: "Despacho",
    description: "Localidad desde la que se firma el escrito.",
    example: "Madrid",
  },

  // Fecha (1)
  {
    key: "fecha.hoy_en_letra",
    label: "Fecha de hoy en letra",
    group: "Fecha",
    description: "Fecha actual en formato formal español.",
    example: "26 de diciembre de 2026",
  },

  // Hueco de texto específico (1)
  {
    key: "extra",
    label: "Texto específico del escrito",
    group: "Escrito",
    description:
      "Marca dónde se inserta el texto propio de cada escrito (relación de documentos, hechos o testigos). Si no se incluye, se coloca antes del SUPLICO.",
    example: "Documento n.º 1: contrato de arrendamiento de fecha...",
  },
];

const CORE_VARIABLE_LABEL_MAP = new Map(
  CORE_TEMPLATE_VARIABLES.map((v) => [v.key, v.label])
);

const SPANISH_MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/**
 * Formatea una fecha en español formal: "26 de diciembre de 2026".
 */
export function formatDateInSpanishLong(date: Date = new Date()): string {
  const day = date.getDate();
  const month = SPANISH_MONTHS[date.getMonth()] ?? "";
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

export function buildAvailableVariables(
  clientCustomFields: Pick<ClientCustomFieldDefinition, "field_key" | "label">[] = [],
  matterCustomFields: Pick<MatterCustomFieldDefinition, "field_key" | "label">[] = []
): TemplateVariableDef[] {
  const extras: TemplateVariableDef[] = [];

  for (const field of clientCustomFields) {
    if (!field.field_key) continue;
    extras.push({
      key: `cliente.campo.${field.field_key}`,
      label: `Cliente · ${field.label}`,
      group: "Campos personalizados",
      description: `Campo personalizado del cliente (${field.label}).`,
      example: "Valor del campo",
    });
  }

  for (const field of matterCustomFields) {
    if (!field.field_key) continue;
    extras.push({
      key: `expediente.campo.${field.field_key}`,
      label: `Expediente · ${field.label}`,
      group: "Campos personalizados",
      description: `Campo personalizado del expediente (${field.label}).`,
      example: "Valor del campo",
    });
  }

  return [...CORE_TEMPLATE_VARIABLES, ...extras];
}

const VARIABLE_TOKEN_REGEX = /\{\{\s*([^{}]+?)\s*\}\}/g;

/**
 * Extrae las claves únicas de variables {{...}} presentes en un texto.
 */
export function extractTemplateVariables(text: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(VARIABLE_TOKEN_REGEX.source, "g");
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    const key = match[1].trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      found.push(key);
    }
  }
  return found;
}

/**
 * Devuelve las variables usadas en el texto que no existen en el catálogo válido.
 */
export function findUnknownTemplateVariables(
  text: string,
  availableVariables: TemplateVariableDef[] = CORE_TEMPLATE_VARIABLES
): string[] {
  const validKeys = new Set(availableVariables.map((v) => v.key));
  return extractTemplateVariables(text).filter((key) => !validKeys.has(key));
}

export interface TemplateRenderContext {
  matter: Matter;
  client: Client | null;
  profile: Pick<
    Profile,
    "full_name" | "firm_name" | "bar_number" | "bar_association" | "firm_city"
  > | null;
  clientCustomFields?: Pick<ClientCustomFieldDefinition, "field_key" | "label">[];
  matterCustomFields?: Pick<MatterCustomFieldDefinition, "field_key" | "label">[];
  extraText?: string;
  now?: Date;
}

function placeholderFor(label: string): string {
  return `[COMPLETAR: ${label}]`;
}

function nonEmptyOrPlaceholder(
  value: string | number | boolean | null | undefined,
  label: string
): string {
  if (value === null || value === undefined) return placeholderFor(label);
  if (typeof value === "boolean") return value ? "Sí" : "No";
  const clean = String(value).trim();
  return clean.length > 0 ? clean : placeholderFor(label);
}

/**
 * Construye el mapa completo de sustituciones clave -> valor para un expediente.
 */
export function buildTemplateVariableMap(
  ctx: TemplateRenderContext
): Record<string, string> {
  const { matter, client, profile } = ctx;
  const fullAddress = [client?.address?.trim(), client?.city?.trim()]
    .filter(Boolean)
    .join(", ");

  const lawyerName =
    matter.responsible_name?.trim() || profile?.full_name?.trim() || "";
  const firmCity = profile?.firm_city?.trim() || client?.city?.trim() || "";

  const values: Record<string, string> = {
    "cliente.nombre_completo": nonEmptyOrPlaceholder(
      client?.full_name,
      "Nombre completo del cliente"
    ),
    "cliente.nif": nonEmptyOrPlaceholder(
      client?.tax_id,
      "NIF / NIE / CIF del cliente"
    ),
    "cliente.direccion": nonEmptyOrPlaceholder(
      fullAddress,
      "Dirección del cliente"
    ),
    "expediente.numero": nonEmptyOrPlaceholder(
      matter.reference_number,
      "Número de expediente"
    ),
    "expediente.organo_judicial": nonEmptyOrPlaceholder(
      matter.court,
      "Órgano judicial"
    ),
    "expediente.numero_autos": nonEmptyOrPlaceholder(
      matter.case_number,
      "Número de autos"
    ),
    "expediente.tipo_procedimiento": nonEmptyOrPlaceholder(
      matter.procedure_type,
      "Tipo de procedimiento"
    ),
    "expediente.nig": nonEmptyOrPlaceholder(matter.nig, "NIG"),
    "expediente.parte_contraria": nonEmptyOrPlaceholder(
      matter.opposing_party,
      "Parte contraria"
    ),
    "expediente.procurador": nonEmptyOrPlaceholder(
      matter.procurator,
      "Procurador/a"
    ),
    "abogado.nombre": nonEmptyOrPlaceholder(
      lawyerName,
      "Nombre del abogado responsable"
    ),
    "abogado.numero_colegiado": nonEmptyOrPlaceholder(
      profile?.bar_number,
      "Número de colegiado"
    ),
    "abogado.colegio": nonEmptyOrPlaceholder(
      profile?.bar_association,
      "Colegio de abogados"
    ),
    "despacho.nombre": nonEmptyOrPlaceholder(
      profile?.firm_name,
      "Nombre del despacho"
    ),
    "despacho.ciudad": nonEmptyOrPlaceholder(
      firmCity,
      "Ciudad del despacho"
    ),
    "fecha.hoy_en_letra": formatDateInSpanishLong(ctx.now ?? new Date()),
    extra: (ctx.extraText ?? "").trim(),
  };

  // Campos personalizados de cliente
  const clientFieldLabels = new Map(
    (ctx.clientCustomFields ?? []).map((f) => [f.field_key, f.label])
  );
  const clientCustomValues = client?.custom_fields ?? {};
  const clientKeys = new Set([
    ...clientFieldLabels.keys(),
    ...Object.keys(clientCustomValues),
  ]);
  for (const key of clientKeys) {
    const label = clientFieldLabels.get(key) ?? key;
    values[`cliente.campo.${key}`] = nonEmptyOrPlaceholder(
      clientCustomValues[key],
      `Cliente · ${label}`
    );
  }

  // Campos personalizados de expediente
  const matterFieldLabels = new Map(
    (ctx.matterCustomFields ?? []).map((f) => [f.field_key, f.label])
  );
  const matterCustomValues = matter.custom_fields ?? {};
  const matterKeys = new Set([
    ...matterFieldLabels.keys(),
    ...Object.keys(matterCustomValues),
  ]);
  for (const key of matterKeys) {
    const label = matterFieldLabels.get(key) ?? key;
    values[`expediente.campo.${key}`] = nonEmptyOrPlaceholder(
      matterCustomValues[key],
      `Expediente · ${label}`
    );
  }

  return values;
}

/**
 * Inserta texto específico justo antes de "SUPLICO" (o "Por lo expuesto,") cuando
 * la plantilla no contiene explícitamente la variable {{extra}}.
 */
export function insertExtraBeforeSuplico(text: string, extraText: string): string {
  const cleanExtra = extraText.trim();
  if (!cleanExtra) return text;

  const suplicoRegex = /(\r?\n)([ \t]*(?:Por lo expuesto[,\s]*\r?\n[ \t]*)?SUPLICO\b)/i;
  const match = suplicoRegex.exec(text);
  if (match && match.index !== undefined) {
    const before = text.slice(0, match.index).trimEnd();
    const after = text.slice(match.index).replace(/^\r?\n+/, "");
    return `${before}\n\n${cleanExtra}\n\n${after}`;
  }

  return `${text.trimEnd()}\n\n${cleanExtra}`;
}

export const MISSING_PLACEHOLDER_REGEX = /\[COMPLETAR(?::[^\]]*)?\]/g;

export interface RenderedTemplateResult {
  renderedText: string;
  missingTokens: string[];
  missingCount: number;
  usedVariables: string[];
  unknownVariables: string[];
}

/**
 * Rellena una plantilla de texto con los datos reales de un expediente,
 * sin inventar nada: todo dato ausente aparece como [COMPLETAR: …].
 */
export function renderTemplateText(
  templateContent: string,
  ctx: TemplateRenderContext
): RenderedTemplateResult {
  const available = buildAvailableVariables(
    ctx.clientCustomFields,
    ctx.matterCustomFields
  );
  const validSet = new Set(available.map((v) => v.key));
  const valueMap = buildTemplateVariableMap(ctx);

  const usedVariables = extractTemplateVariables(templateContent);
  const unknownVariables = usedVariables.filter((k) => !validSet.has(k));
  const hasExplicitExtra = usedVariables.includes("extra");

  let rendered = templateContent.replace(
    new RegExp(VARIABLE_TOKEN_REGEX.source, "g"),
    (_full, rawKey: string) => {
      const key = rawKey.trim();
      if (key === "extra") {
        return valueMap.extra ?? "";
      }
      if (Object.prototype.hasOwnProperty.call(valueMap, key)) {
        return valueMap[key];
      }
      const fallbackLabel = CORE_VARIABLE_LABEL_MAP.get(key) ?? key;
      return placeholderFor(fallbackLabel);
    }
  );

  // Si {{extra}} estaba vacío, evitar triples saltos de línea
  if (hasExplicitExtra && !(ctx.extraText ?? "").trim()) {
    rendered = rendered.replace(/\n{3,}/g, "\n\n");
  }

  // Si la plantilla no tenía {{extra}} pero el usuario escribió texto específico, colocarlo antes de SUPLICO
  if (!hasExplicitExtra && (ctx.extraText ?? "").trim()) {
    rendered = insertExtraBeforeSuplico(rendered, ctx.extraText ?? "");
  }

  const missingTokens: string[] = [];
  const missingRe = new RegExp(MISSING_PLACEHOLDER_REGEX.source, "g");
  let m: RegExpExecArray | null;
  while ((m = missingRe.exec(rendered)) !== null) {
    missingTokens.push(m[0]);
  }

  return {
    renderedText: rendered.trim(),
    missingTokens,
    missingCount: missingTokens.length,
    usedVariables,
    unknownVariables,
  };
}

export interface PreviewTextSegment {
  text: string;
  isMissing: boolean;
}

/**
 * Divide un texto renderizado en segmentos normales y marcadores [COMPLETAR: …]
 * para resaltarlos visualmente en la prueba y vista previa.
 */
export function splitHighlightedPreview(text: string): PreviewTextSegment[] {
  if (!text) return [];
  const segments: PreviewTextSegment[] = [];
  const re = new RegExp(MISSING_PLACEHOLDER_REGEX.source, "g");
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({
        text: text.slice(lastIdx, match.index),
        isMissing: false,
      });
    }
    segments.push({
      text: match[0],
      isMissing: true,
    });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) {
    segments.push({
      text: text.slice(lastIdx),
      isMissing: false,
    });
  }

  return segments;
}
