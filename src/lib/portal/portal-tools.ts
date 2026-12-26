import type {
  FinancePortalStatus,
  Matter,
  MatterFinanceEntry,
  SignatureDocType,
} from "@/types/database";
import { computeEntryEffectiveAmount } from "@/lib/legal/matter-tools";

export const SIGNATURE_DOC_TYPE_LABELS: Record<SignatureDocType, string> = {
  presupuesto: "Presupuesto",
  hoja_encargo: "Hoja de encargo",
  contrato: "Contrato",
  autorizacion: "Autorización / Poder",
  otro: "Otro documento",
};

export const FINANCE_PORTAL_STATUS_LABELS: Record<FinancePortalStatus, string> = {
  borrador: "Borrador (solo despacho)",
  emitida: "Emitida",
  cobrada: "Cobrada",
};

export interface PortalInvoiceGroup {
  key: string;
  kind: "factura" | "provision";
  reference: string;
  matterId: string;
  matterRef: string;
  matterTitle: string;
  date: string;
  status: "emitida" | "cobrada";
  subtotalEur: number;
  ivaEur: number;
  totalEur: number;
  items: Array<{
    id: string;
    concept: string;
    entryDate: string;
    entryType: MatterFinanceEntry["entry_type"];
    minutes: number;
    amountEur: number;
  }>;
}

/**
 * Agrupa las partidas visibles del cliente (nunca borradores) en facturas emitidas/cobradas
 * y provisiones de fondos para mostrar en /portal/facturas y en la economía del asunto.
 */
export function buildPortalInvoicesAndProvisions(
  entries: MatterFinanceEntry[],
  matters: Pick<Matter, "id" | "reference_number" | "title" | "fee_type" | "fee_amount">[]
): PortalInvoiceGroup[] {
  const matterMap = new Map(matters.map((m) => [m.id, m]));
  const visible = entries.filter((entry) => {
    const status = entry.portal_status ?? "borrador";
    if (status !== "emitida" && status !== "cobrada") return false;
    return entry.entry_type === "provision" || entry.billed;
  });

  const groups = new Map<string, PortalInvoiceGroup>();

  for (const entry of visible) {
    const matter = matterMap.get(entry.matter_id);
    const defaultRate =
      matter?.fee_type === "horas" && matter.fee_amount && matter.fee_amount > 0
        ? Number(matter.fee_amount)
        : 0;
    const effAmount = computeEntryEffectiveAmount(entry, defaultRate);
    const status: "emitida" | "cobrada" =
      entry.portal_status === "cobrada" ? "cobrada" : "emitida";

    if (entry.entry_type === "provision") {
      const ref = entry.invoice_ref.trim() || `PROV-${entry.id.slice(0, 8).toUpperCase()}`;
      const key = `prov:${entry.id}`;
      groups.set(key, {
        key,
        kind: "provision",
        reference: ref,
        matterId: entry.matter_id,
        matterRef: matter?.reference_number ?? "Expediente",
        matterTitle: matter?.title ?? "",
        date: entry.entry_date,
        status,
        subtotalEur: effAmount,
        ivaEur: 0,
        totalEur: effAmount,
        items: [
          {
            id: entry.id,
            concept: entry.concept,
            entryDate: entry.entry_date,
            entryType: entry.entry_type,
            minutes: 0,
            amountEur: effAmount,
          },
        ],
      });
      continue;
    }

    const ref = entry.invoice_ref.trim() || `FAC-${entry.matter_id.slice(0, 6).toUpperCase()}`;
    const key = `fac:${entry.matter_id}:${ref}`;
    const existing = groups.get(key);
    if (!existing) {
      const iva = Math.round(effAmount * 0.21 * 100) / 100;
      groups.set(key, {
        key,
        kind: "factura",
        reference: ref,
        matterId: entry.matter_id,
        matterRef: matter?.reference_number ?? "Expediente",
        matterTitle: matter?.title ?? "",
        date: entry.entry_date,
        status,
        subtotalEur: effAmount,
        ivaEur: iva,
        totalEur: Math.round((effAmount + iva) * 100) / 100,
        items: [
          {
            id: entry.id,
            concept: entry.concept,
            entryDate: entry.entry_date,
            entryType: entry.entry_type,
            minutes: entry.minutes,
            amountEur: effAmount,
          },
        ],
      });
    } else {
      const nextSub = Math.round((existing.subtotalEur + effAmount) * 100) / 100;
      const nextIva = Math.round(nextSub * 0.21 * 100) / 100;
      existing.subtotalEur = nextSub;
      existing.ivaEur = nextIva;
      existing.totalEur = Math.round((nextSub + nextIva) * 100) / 100;
      if (entry.entry_date > existing.date) existing.date = entry.entry_date;
      if (status === "emitida") existing.status = "emitida";
      existing.items.push({
        id: entry.id,
        concept: entry.concept,
        entryDate: entry.entry_date,
        entryType: entry.entry_type,
        minutes: entry.minutes,
        amountEur: effAmount,
      });
    }
  }

  return Array.from(groups.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );
}

/**
 * Normaliza un texto a caracteres WinAnsi seguros para generar PDFs nativos
 * sin dependencias externas.
 */
function sanitizePdfText(input: string): string {
  return input
    .replace(/\r\n/g, "\n")
    .replace(/[€]/g, "EUR")
    .replace(/[—–]/g, "-")
    .replace(/[«»“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapLine(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Genera un archivo PDF 1.4 válido (A4, fuente Helvetica) con las líneas de texto
 * proporcionadas — usado para descargar PDFs reales de facturas, provisiones y
 * justificantes de firma electrónica avanzada sin dependencias nativas.
 */
export function generateSimplePdfBuffer(input: {
  title: string;
  subtitle?: string;
  lines: string[];
  footer?: string;
}): Buffer {
  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 50;
  const startY = 790;
  const minY = 64;
  const lineHeight = 14;

  const formattedLines: Array<{ text: string; size: number; bold?: boolean }> = [
    { text: sanitizePdfText(input.title), size: 15, bold: true },
  ];
  if (input.subtitle) {
    formattedLines.push({
      text: sanitizePdfText(input.subtitle),
      size: 10,
      bold: false,
    });
  }
  formattedLines.push({ text: "--------------------------------------------------------------------------------", size: 9 });

  for (const rawLine of input.lines) {
    const isHeading = rawLine.startsWith("## ");
    const clean = sanitizePdfText(isHeading ? rawLine.slice(3) : rawLine);
    const wrapped = wrapLine(clean, isHeading ? 72 : 84);
    for (const part of wrapped) {
      formattedLines.push({
        text: part,
        size: isHeading ? 11 : 10,
        bold: isHeading,
      });
    }
  }

  // Paginar líneas en páginas A4
  const pages: Array<Array<{ text: string; size: number; bold?: boolean; y: number }>> = [];
  let currentPage: Array<{ text: string; size: number; bold?: boolean; y: number }> = [];
  let y = startY;

  for (const entry of formattedLines) {
    const step = entry.size >= 14 ? 22 : entry.bold ? 18 : lineHeight;
    if (y - step < minY) {
      pages.push(currentPage);
      currentPage = [];
      y = startY;
    }
    currentPage.push({ ...entry, y });
    y -= step;
  }
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  // Objetos PDF:
  // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
  // Por cada página i: Page obj = 5 + i*2, Content stream obj = 6 + i*2
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(""); // placeholder para /Pages
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  const footerText = sanitizePdfText(
    input.footer || "Documento generado desde Lexora — Portal del Cliente"
  );

  pages.forEach((pageLines, idx) => {
    const pageObjNum = 5 + idx * 2;
    const contentObjNum = 6 + idx * 2;
    pageObjNums.push(pageObjNum);

    const commands: string[] = ["BT"];
    for (const ln of pageLines) {
      commands.push(`/${ln.bold ? "F2" : "F1"} ${ln.size} Tf`);
      commands.push(`1 0 0 1 ${marginX} ${ln.y} Tm`);
      commands.push(`(${ln.text}) Tj`);
    }
    // Pie de página
    commands.push("/F1 8 Tf");
    commands.push(`1 0 0 1 ${marginX} 36 Tm`);
    commands.push(`(${footerText} - Pagina ${idx + 1}/${pages.length}) Tj`);
    commands.push("ET");

    const stream = commands.join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`
    );
  });

  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];

  objects.forEach((obj, idx) => {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, "utf8");
}

export const PORTAL_ASSISTANT_STARTERS = [
  "¿Cómo va mi asunto?",
  "¿Tengo alguna cita próxima?",
  "¿Tengo facturas o provisiones pendientes?",
  "Quiero dejarle un mensaje a mi abogado",
] as const;

export const PORTAL_ASSISTANT_DISCLAIMER =
  "La IA puede equivocarse: revisa plazos y datos antes de actuar";
