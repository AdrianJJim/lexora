import type {
  Client,
  ClientCustomFieldDefinition,
  ClientStatus,
  ClientType,
  Contact,
  ContactType,
  Matter,
  MatterCustomFieldDefinition,
} from "@/types/database";
import {
  CLIENT_STATUS_LABELS,
  CLIENT_TYPE_LABELS,
  CONTACT_TYPE_LABELS,
  ENGAGEMENT_STATUS_LABELS,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_FEE_TYPE_LABELS,
  MATTER_STATUS_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import {
  isValidSpanishTaxId,
  normalizeSpanishTaxId,
} from "@/lib/validation/spanish-tax-id";

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str =
    typeof value === "boolean"
      ? value
        ? "Sí"
        : "No"
      : String(value).replace(/\r?\n/g, " ");

  // Prevención de CSV Formula Injection (CWE-1236) al abrir en Excel/LibreOffice
  if (/^[\t\r ]*[=+\-@]/.test(str)) {
    str = `'${str}`;
  }

  if (/[;"\n,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Genera un CSV con BOM UTF-8 y separador ';' para que Microsoft Excel en español
 * abra directamente todas las columnas, tildes y campos propios del despacho.
 */
export function buildClientsExcelCsv(
  clients: Array<Client & { matters_count?: number }>,
  customFields: ClientCustomFieldDefinition[] = []
): string {
  const baseHeaders = [
    "Nombre o razón social",
    "Tipo",
    "Estado",
    "NIF / NIE / CIF",
    "Correo electrónico",
    "Teléfono",
    "Ciudad",
    "Dirección",
    "RGPD",
    "Cómo nos conoció",
    "Etiquetas",
    "Expedientes",
    "Fecha de alta",
    "Notas",
  ];

  const customHeaders = customFields.map((f) => f.label);
  const lines: string[] = [
    [...baseHeaders, ...customHeaders].map(escapeCsvCell).join(";"),
  ];

  for (const c of clients) {
    const baseRow = [
      c.full_name,
      CLIENT_TYPE_LABELS[c.client_type] ?? c.client_type,
      CLIENT_STATUS_LABELS[c.status] ?? c.status,
      c.tax_id,
      c.email,
      c.phone,
      c.city,
      c.address,
      c.rgpd_consent ? "Firmado" : "Pendiente",
      c.referral_source ?? "",
      (c.tags ?? []).join(", "),
      c.matters_count ?? 0,
      formatShortDate(c.created_at),
      c.notes,
    ];

    const customRow = customFields.map(
      (f) => c.custom_fields?.[f.field_key] ?? ""
    );

    lines.push([...baseRow, ...customRow].map(escapeCsvCell).join(";"));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildMattersExcelCsv(
  matters: Array<Matter & { client_name?: string }>,
  customFields: MatterCustomFieldDefinition[] = []
): string {
  const baseHeaders = [
    "Referencia",
    "Asunto",
    "Cliente",
    "Estado",
    "Jurisdicción",
    "Materia",
    "Tipo de procedimiento",
    "Posición del cliente",
    "Órgano judicial",
    "Autos",
    "NIG",
    "Fase procesal",
    "Parte contraria",
    "Letrado contrario",
    "Procurador",
    "Cuantía (€)",
    "Modalidad honorarios",
    "Importe honorarios",
    "Horas presupuestadas",
    "Hoja de encargo",
    "Responsable",
    "Fecha de apertura",
    "Última actualización",
  ];

  const customHeaders = customFields.map((f) => f.label);
  const lines: string[] = [
    [...baseHeaders, ...customHeaders].map(escapeCsvCell).join(";"),
  ];

  for (const m of matters) {
    const baseRow = [
      m.reference_number,
      m.title,
      m.client_name ?? "",
      MATTER_STATUS_LABELS[m.status] ?? m.status,
      JURISDICTION_LABELS[m.jurisdiction] ?? m.jurisdiction,
      m.subject_area ?? "",
      m.procedure_type ?? "",
      m.client_position ?? "",
      m.court,
      m.case_number,
      m.nig,
      m.procedural_phase,
      m.opposing_party,
      m.opposing_counsel,
      m.procurator,
      m.claim_amount ?? "",
      m.fee_type ? MATTER_FEE_TYPE_LABELS[m.fee_type] ?? m.fee_type : "",
      m.fee_amount ?? "",
      m.budgeted_hours ?? "",
      m.engagement_status
        ? ENGAGEMENT_STATUS_LABELS[m.engagement_status] ?? m.engagement_status
        : "",
      m.responsible_name ?? "",
      formatShortDate(m.opened_at || m.created_at),
      formatShortDate(m.updated_at),
    ];

    const customRow = customFields.map(
      (f) => m.custom_fields?.[f.field_key] ?? ""
    );

    lines.push([...baseRow, ...customRow].map(escapeCsvCell).join(";"));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function buildContactsExcelCsv(contacts: Contact[]): string {
  const headers = [
    "Nombre",
    "Tipo",
    "Despacho, empresa u órgano",
    "N.º de colegiado",
    "NIF / CIF",
    "Correo electrónico",
    "Teléfono",
    "Ciudad",
    "Fecha de alta",
    "Notas",
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(";")];

  for (const ct of contacts) {
    lines.push(
      [
        ct.full_name,
        CONTACT_TYPE_LABELS[ct.contact_type] ?? ct.contact_type,
        ct.organization,
        ct.bar_number,
        ct.tax_id,
        ct.email,
        ct.phone,
        ct.city,
        formatShortDate(ct.created_at),
        ct.notes,
      ]
        .map(escapeCsvCell)
        .join(";")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Parser CSV compatible con Excel (';') y Google Contacts (','), respetando comillas.
 */
export function parseCsvRows(rawText: string): Record<string, string>[] {
  const clean = rawText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  const firstLine = clean.split(/\r?\n/)[0] ?? "";
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semiCount >= commaCount && semiCount > 0 ? ";" : ",";

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i++;
    } else if (ch === "\n") {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }
  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => normalizeSearchText(h));
  const result: Record<string, string>[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (row.every((cell) => !cell)) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) obj[headers[c]] = row[c] ?? "";
    }
    result.push(obj);
  }

  return result;
}

function pickField(row: Record<string, string>, aliases: string[]): string {
  for (const key of aliases) {
    const val = row[key];
    if (val && val.trim()) return val.trim();
  }
  return "";
}

export interface ParsedImportClientRow {
  fullName: string;
  clientType: ClientType;
  status: ClientStatus;
  taxId: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  rgpdConsent: boolean;
  referralSource: string;
  tags: string[];
  notes: string;
  validTaxId: boolean;
}

/**
 * Mapea filas de CSV de Excel o exportación de Google Contacts a fichas de cliente.
 */
export function mapCsvToClients(rawCsv: string): ParsedImportClientRow[] {
  const rows = parseCsvRows(rawCsv);
  const mapped: ParsedImportClientRow[] = [];

  for (const row of rows) {
    const given = pickField(row, ["given name", "first name", "nombre"]);
    const family = pickField(row, ["family name", "last name", "apellidos"]);
    const org = pickField(row, [
      "organization 1 - name",
      "organization name",
      "empresa",
      "razon social",
    ]);
    const fullDirect = pickField(row, [
      "nombre o razon social",
      "nombre completo",
      "name",
      "cliente",
    ]);

    const fullName =
      fullDirect || [given, family].filter(Boolean).join(" ").trim() || org;
    if (!fullName || fullName.length < 2) continue;

    const rawTax = normalizeSpanishTaxId(
      pickField(row, [
        "nif / nie / cif",
        "nif / cif",
        "dni / cif / nie",
        "nif",
        "dni",
        "cif",
        "nie",
        "documento",
      ])
    );

    const rawType = normalizeSearchText(pickField(row, ["tipo", "type"]));
    const isCompany =
      rawType.includes("empresa") ||
      rawType.includes("juridica") ||
      (/^[ABCDEFGHJNPQRSUVW]\d{7}[0-9A-J]$/.test(rawTax) && rawTax.length === 9);

    const rawStatus = normalizeSearchText(pickField(row, ["estado", "status"]));
    let status: ClientStatus = "active";
    if (rawStatus.includes("potencial") || rawStatus.includes("consulta")) {
      status = "potential";
    } else if (rawStatus.includes("inactivo") || rawStatus.includes("baja")) {
      status = "inactive";
    }

    const rawRgpd = normalizeSearchText(pickField(row, ["rgpd", "consentimiento rgpd"]));
    const rgpdConsent =
      rawRgpd === "si" ||
      rawRgpd === "firmado" ||
      rawRgpd === "true" ||
      rawRgpd === "1";

    const rawTags = pickField(row, ["etiquetas", "tags", "group membership"]);
    const tags = rawTags
      ? rawTags
          .split(/[,;|]/)
          .map((t) => t.replace(/^\*+\s*/, "").trim())
          .filter((t) => t && t.toLowerCase() !== "mycontacts")
          .slice(0, 10)
      : [];

    mapped.push({
      fullName,
      clientType: isCompany ? "company" : "individual",
      status,
      taxId: rawTax,
      email: pickField(row, [
        "correo electronico",
        "correo",
        "email",
        "e-mail 1 - value",
        "email 1 - value",
      ]),
      phone: pickField(row, [
        "telefono",
        "movil",
        "phone",
        "phone 1 - value",
      ]),
      city: pickField(row, ["ciudad", "localidad", "city", "address 1 - city"]),
      address: pickField(row, [
        "direccion",
        "direccion postal",
        "address",
        "address 1 - formatted",
        "address 1 - street",
      ]),
      rgpdConsent,
      referralSource: pickField(row, ["como nos conocio", "origen", "procedencia"]),
      tags,
      notes: pickField(row, ["notas", "notes", "observaciones"]),
      validTaxId: Boolean(rawTax && isValidSpanishTaxId(rawTax)),
    });
  }

  return mapped;
}

export interface ParsedImportContactRow {
  fullName: string;
  contactType: ContactType;
  organization: string;
  barNumber: string;
  taxId: string;
  email: string;
  phone: string;
  city: string;
  notes: string;
}

export function mapCsvToContacts(rawCsv: string): ParsedImportContactRow[] {
  const rows = parseCsvRows(rawCsv);
  const mapped: ParsedImportContactRow[] = [];

  for (const row of rows) {
    const given = pickField(row, ["given name", "first name", "nombre"]);
    const family = pickField(row, ["family name", "last name", "apellidos"]);
    const fullDirect = pickField(row, [
      "nombre",
      "nombre completo",
      "name",
      "contacto",
    ]);
    const org = pickField(row, [
      "despacho, empresa u organo",
      "despacho",
      "empresa",
      "organo",
      "organization 1 - name",
    ]);

    const fullName =
      fullDirect && family && fullDirect === given
        ? `${given} ${family}`
        : fullDirect || [given, family].filter(Boolean).join(" ").trim() || org;
    if (!fullName || fullName.length < 2) continue;

    const rawType = normalizeSearchText(pickField(row, ["tipo", "categoria"]));
    let contactType: ContactType = "otro";
    if (rawType.includes("procurad")) contactType = "procurador";
    else if (rawType.includes("perit")) contactType = "perito";
    else if (rawType.includes("abogad") || rawType.includes("letrad"))
      contactType = "abogado_contrario";
    else if (rawType.includes("contrari")) contactType = "parte_contraria";
    else if (rawType.includes("juzgad") || rawType.includes("organo"))
      contactType = "juzgado";
    else if (rawType.includes("notari")) contactType = "notario";

    const rawTax = normalizeSpanishTaxId(
      pickField(row, ["nif / cif", "nif", "dni", "cif"])
    );

    mapped.push({
      fullName,
      contactType,
      organization: org,
      barNumber: pickField(row, [
        "n.º de colegiado",
        "no de colegiado",
        "colegiado",
        "num colegiado",
      ]),
      taxId: rawTax && isValidSpanishTaxId(rawTax) ? rawTax : "",
      email: pickField(row, [
        "correo electronico",
        "correo",
        "email",
        "e-mail 1 - value",
      ]),
      phone: pickField(row, ["telefono", "phone", "phone 1 - value"]),
      city: pickField(row, ["ciudad", "city", "address 1 - city"]),
      notes: pickField(row, ["notas", "notes"]),
    });
  }

  return mapped;
}

/**
 * Genera tarjeta vCard (.vcf) estándar compatible con Google Contacts, iOS y Android
 * para que el móvil del abogado identifique al cliente cuando llame.
 */
export function buildClientVCard(client: Client): string {
  const esc = (s: string) =>
    (s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${esc(client.full_name)}`,
    `N:${esc(client.full_name)};;;;`,
  ];
  if (client.client_type === "company") {
    lines.push(`ORG:${esc(client.full_name)}`);
  }
  if (client.phone) {
    lines.push(`TEL;TYPE=CELL,VOICE:${client.phone.trim()}`);
  }
  if (client.email) {
    lines.push(`EMAIL;TYPE=INTERNET:${client.email.trim()}`);
  }
  if (client.address || client.city) {
    lines.push(`ADR;TYPE=WORK:;;${esc(client.address)};${esc(client.city)};;;España`);
  }
  if (client.tax_id) {
    lines.push(`NOTE:Cliente Lexora — NIF/CIF: ${esc(client.tax_id)}`);
  }
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

export function downloadVCardFile(filename: string, vcard: string): void {
  const blob = new Blob([vcard], { type: "text/vcard;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".vcf") ? filename : `${filename}.vcf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
