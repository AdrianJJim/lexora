import { inflateRawSync } from "node:zlib";
import { buildZipArchive, type ZipEntryInput } from "@/lib/documents/zip";
import type { LetterheadConfig, Profile } from "@/types/database";
import { normalizeLetterheadConfig } from "@/lib/crm/constants";
import { fetchSafeRemoteImage } from "@/lib/security/remote-fetch-guard";
import {
  buildTemplateVariableMap,
  extractTemplateVariables,
  MISSING_PLACEHOLDER_REGEX,
  type TemplateRenderContext,
} from "@/lib/templates/variables";

/** Tamaño máximo permitido para plantillas Word propias (.docx): 3,5 MB */
export const MAX_TEMPLATE_DOCX_BYTES = Math.floor(3.5 * 1024 * 1024);

/** Límites anti-ZIP bomb al descomprimir archivos OOXML (.docx) */
const MAX_ZIP_ENTRIES = 250;
const MAX_SINGLE_ENTRY_UNCOMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB por entrada
const MAX_TOTAL_UNCOMPRESSED_BYTES = 18 * 1024 * 1024; // 18 MB acumulados por archivo

export interface ZipFileEntry {
  path: string;
  data: Buffer;
}

/**
 * Lector PKZIP ligero y puro en Node.js (soporta métodos STORE=0 y DEFLATE=8)
 * para inspeccionar y rellenar plantillas .docx reales sin dependencias externas.
 */
export function readZipEntries(buffer: Buffer): ZipFileEntry[] {
  if (buffer.length < 22) {
    throw new Error("El archivo no es un paquete .docx (ZIP) válido.");
  }

  // Localizar firma EOCD (0x06054b50) buscando desde el final (máx. 64 KB de comentario)
  const minPos = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let pos = buffer.length - 22; pos >= minPos; pos--) {
    if (buffer.readUInt32LE(pos) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw new Error("El archivo .docx está dañado o no es un Word moderno (.docx).");
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error("El archivo .docx contiene demasiadas entradas internas.");
  }

  if (centralDirOffset >= buffer.length) {
    throw new Error("Estructura ZIP inválida en el archivo .docx.");
  }

  const entries: ZipFileEntry[] = [];
  let cursor = centralDirOffset;
  let totalUncompressedBytes = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buffer.length) break;
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("Cabecera de directorio central inválida en .docx.");
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const declaredUncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const path = buffer
      .subarray(cursor + 46, cursor + 46 + nameLen)
      .toString("utf-8");

    cursor += 46 + nameLen + extraLen + commentLen;

    // Ignorar entradas de directorio vacías
    if (path.endsWith("/")) continue;

    if (declaredUncompressedSize > MAX_SINGLE_ENTRY_UNCOMPRESSED_BYTES) {
      throw new Error("El archivo .docx supera el tamaño descomprimido seguro permitido.");
    }

    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new Error(`Entrada local corrupta dentro del .docx (${path}).`);
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buffer.length) {
      throw new Error(`Datos truncados dentro del .docx (${path}).`);
    }

    const compressedData = buffer.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (compressionMethod === 0) {
      if (compressedData.length > MAX_SINGLE_ENTRY_UNCOMPRESSED_BYTES) {
        throw new Error("El archivo .docx supera el tamaño descomprimido seguro permitido.");
      }
      data = Buffer.from(compressedData);
    } else if (compressionMethod === 8) {
      try {
        data = inflateRawSync(compressedData, {
          maxOutputLength: MAX_SINGLE_ENTRY_UNCOMPRESSED_BYTES,
        });
      } catch {
        throw new Error("El archivo .docx supera el límite de descompresión seguro.");
      }
    } else {
      throw new Error(
        `Método de compresión ZIP no soportado (${compressionMethod}) en ${path}.`
      );
    }

    totalUncompressedBytes += data.length;
    if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new Error("El archivo .docx supera el límite total descomprimido permitido.");
    }

    entries.push({ path, data });
  }

  return entries;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function isWordXmlPart(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower === "word/document.xml" ||
    /^word\/header\d*\.xml$/.test(lower) ||
    /^word\/footer\d*\.xml$/.test(lower)
  );
}

/**
 * Extrae texto legible por párrafos desde un fragmento WordprocessingML XML.
 * Conserva saltos de párrafo para que las variables divididas entre varios <w:t>
 * queden contiguas.
 */
export function extractTextFromWordXml(xml: string): string {
  const paragraphs: string[] = [];
  const pRegex = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
  let pMatch: RegExpExecArray | null;

  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pXml = pMatch[0];
    const parts: string[] = [];
    const tokenRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\/>/g;
    let tok: RegExpExecArray | null;
    while ((tok = tokenRegex.exec(pXml)) !== null) {
      if (tok[0].startsWith("<w:tab")) {
        parts.push("\t");
      } else if (tok[0].startsWith("<w:br")) {
        parts.push("\n");
      } else {
        parts.push(decodeXmlEntities(tok[1] ?? ""));
      }
    }
    paragraphs.push(parts.join(""));
  }

  return paragraphs.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export interface DocxValidationResult {
  ok: boolean;
  error?: string;
  extractedText?: string;
  variables?: string[];
}

/**
 * Valida una plantilla Word (.docx) subida por el usuario:
 * - Solo formato .docx (no .docm, no .xlsx, no .pptx)
 * - Tamaño máximo 3,5 MB
 * - Sin macros (rechaza vbaProject.bin / macroEnabled)
 * - Extrae texto y variables {{...}} incluso si Word dividió los runs XML.
 */
export function validateAndInspectDocx(
  buffer: Buffer,
  fileName: string
): DocxValidationResult {
  const lower = fileName.toLowerCase().trim();
  if (lower.endsWith(".docm")) {
    return {
      ok: false,
      error: "No se admiten archivos de Word con macros (.docm). Guárdalo como .docx sin macros.",
    };
  }
  if (!lower.endsWith(".docx")) {
    return {
      ok: false,
      error: "Solo se admiten plantillas de Word en formato .docx (no Excel ni PowerPoint).",
    };
  }
  if (buffer.length === 0) {
    return { ok: false, error: "El archivo .docx está vacío." };
  }
  if (buffer.length > MAX_TEMPLATE_DOCX_BYTES) {
    return {
      ok: false,
      error: "El archivo supera el límite máximo de 3,5 MB para plantillas Word.",
    };
  }

  let entries: ZipFileEntry[];
  try {
    entries = readZipEntries(buffer);
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo leer el archivo .docx.",
    };
  }

  const hasDocumentXml = entries.some(
    (e) => e.path.toLowerCase() === "word/document.xml"
  );
  if (!hasDocumentXml) {
    return {
      ok: false,
      error: "El archivo no contiene un documento de Word válido (falta word/document.xml).",
    };
  }

  // Detección estricta de macros VBA
  const hasMacroBinary = entries.some((e) => {
    const p = e.path.toLowerCase();
    return (
      p.includes("vbaproject") ||
      p.includes("vbadata") ||
      p.endsWith(".bin") && p.includes("vba")
    );
  });
  const contentTypesEntry = entries.find(
    (e) => e.path.toLowerCase() === "[content_types].xml"
  );
  const hasMacroContentType =
    contentTypesEntry !== undefined &&
    /macroEnabled/i.test(contentTypesEntry.data.toString("utf-8"));

  if (hasMacroBinary || hasMacroContentType) {
    return {
      ok: false,
      error:
        "El archivo Word contiene macros. Por seguridad, guarda el modelo en .docx sin macros y vuelve a subirlo.",
    };
  }

  // Extraer texto y variables de cuerpo, cabeceras y pies
  const textBlocks: string[] = [];
  for (const entry of entries) {
    if (!isWordXmlPart(entry.path)) continue;
    const xml = entry.data.toString("utf-8");
    const txt = extractTextFromWordXml(xml);
    if (txt) textBlocks.push(txt);
  }

  const extractedText = textBlocks.join("\n\n").trim();
  const variables = extractTemplateVariables(extractedText);

  return {
    ok: true,
    extractedText,
    variables,
  };
}

/**
 * Reemplaza variables {{...}} dentro de un párrafo XML de Word (<w:p>)
 * incluso cuando Word dividió la variable en varios nodos <w:r><w:t>.
 */
function replaceVariablesInParagraphXml(
  paragraphXml: string,
  valueMap: Record<string, string>,
  onVariableFound?: (key: string) => void
): string {
  if (!paragraphXml.includes("{")) return paragraphXml;

  interface TNode {
    matchStart: number;
    matchEnd: number;
    openTag: string;
    rawText: string;
    plainText: string;
    plainStart: number;
    plainEnd: number;
  }

  const nodes: TNode[] = [];
  const tRegex = /(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
  let m: RegExpExecArray | null;
  let combined = "";

  while ((m = tRegex.exec(paragraphXml)) !== null) {
    const plain = decodeXmlEntities(m[2] ?? "");
    const plainStart = combined.length;
    combined += plain;
    nodes.push({
      matchStart: m.index,
      matchEnd: m.index + m[0].length,
      openTag: m[1],
      rawText: m[2] ?? "",
      plainText: plain,
      plainStart,
      plainEnd: combined.length,
    });
  }

  if (nodes.length === 0 || !combined.includes("{{")) {
    return paragraphXml;
  }

  const varRegex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  let vm: RegExpExecArray | null;

  while ((vm = varRegex.exec(combined)) !== null) {
    const key = vm[1].trim();
    onVariableFound?.(key);
    const replacementValue = Object.prototype.hasOwnProperty.call(valueMap, key)
      ? valueMap[key]
      : `[COMPLETAR: ${key}]`;
    replacements.push({
      start: vm.index,
      end: vm.index + vm[0].length,
      value: replacementValue,
    });
  }

  if (replacements.length === 0) return paragraphXml;

  // Aplicar reemplazos de atrás hacia adelante sobre los textos de los nodos <w:t>
  const updatedTexts = nodes.map((n) => n.plainText);
  const nodeRanges = nodes.map((n) => ({
    start: n.plainStart,
    end: n.plainEnd,
  }));

  for (let r = replacements.length - 1; r >= 0; r--) {
    const rep = replacements[r];
    let firstNodeIdx = -1;
    let lastNodeIdx = -1;

    for (let i = 0; i < nodeRanges.length; i++) {
      if (nodeRanges[i].end > rep.start && nodeRanges[i].start < rep.end) {
        if (firstNodeIdx === -1) firstNodeIdx = i;
        lastNodeIdx = i;
      }
    }

    if (firstNodeIdx === -1 || lastNodeIdx === -1) continue;

    if (firstNodeIdx === lastNodeIdx) {
      const localStart = rep.start - nodeRanges[firstNodeIdx].start;
      const localEnd = rep.end - nodeRanges[firstNodeIdx].start;
      const cur = updatedTexts[firstNodeIdx];
      updatedTexts[firstNodeIdx] =
        cur.slice(0, localStart) + rep.value + cur.slice(localEnd);
    } else {
      const firstLocalStart = rep.start - nodeRanges[firstNodeIdx].start;
      const lastLocalEnd = rep.end - nodeRanges[lastNodeIdx].start;
      updatedTexts[firstNodeIdx] =
        updatedTexts[firstNodeIdx].slice(0, firstLocalStart) + rep.value;
      for (let i = firstNodeIdx + 1; i < lastNodeIdx; i++) {
        updatedTexts[i] = "";
      }
      updatedTexts[lastNodeIdx] = updatedTexts[lastNodeIdx].slice(lastLocalEnd);
    }
  }

  // Reconstruir el párrafo XML respetando xml:space="preserve" cuando proceda
  let result = "";
  let prevOffset = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const newText = updatedTexts[i];
    let openTag = node.openTag;
    if (
      (newText.startsWith(" ") || newText.endsWith(" ")) &&
      !openTag.includes("xml:space")
    ) {
      openTag = '<w:t xml:space="preserve">';
    }
    const encoded = newText.includes("\n")
      ? newText
          .split(/\r?\n/)
          .map((line) => escapeXml(line))
          .join("</w:t><w:br/><w:t xml:space=\"preserve\">")
      : escapeXml(newText);

    result +=
      paragraphXml.slice(prevOffset, node.matchStart) +
      openTag +
      encoded +
      "</w:t>";
    prevOffset = node.matchEnd;
  }
  result += paragraphXml.slice(prevOffset);
  return result;
}

function buildSimpleWordParagraphXml(line: string): string {
  const clean = line.trim();
  if (!clean) return "<w:p/>";
  return `<w:p><w:r><w:t xml:space="preserve">${escapeXml(clean)}</w:t></w:r></w:p>`;
}

/**
 * Rellena una plantilla Word (.docx) propia conservando intacto su diseño,
 * membrete, estilos, encabezados, pies y tablas.
 */
export function fillDocxTemplate(
  docxBuffer: Buffer,
  ctx: TemplateRenderContext
): {
  buffer: Buffer;
  extractedText: string;
  missingTokens: string[];
  missingCount: number;
} {
  const entries = readZipEntries(docxBuffer);
  const valueMap = buildTemplateVariableMap(ctx);
  let sawExplicitExtra = false;

  const updatedEntries: ZipEntryInput[] = entries.map((entry) => {
    if (!isWordXmlPart(entry.path)) {
      return { path: entry.path, data: entry.data };
    }

    let xml = entry.data.toString("utf-8");
    xml = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml) =>
      replaceVariablesInParagraphXml(pXml, valueMap, (key) => {
        if (key === "extra") sawExplicitExtra = true;
      })
    );

    return { path: entry.path, data: Buffer.from(xml, "utf-8") };
  });

  // Si el usuario escribió texto específico y el Word no tenía {{extra}}, insertarlo antes del SUPLICO
  const cleanExtra = (ctx.extraText ?? "").trim();
  if (cleanExtra && !sawExplicitExtra) {
    const docIdx = updatedEntries.findIndex(
      (e) => e.path.toLowerCase() === "word/document.xml"
    );
    if (docIdx >= 0) {
      let docXml = updatedEntries[docIdx].data.toString("utf-8");
      const extraParagraphsXml = cleanExtra
        .split(/\r?\n/)
        .map((l) => buildSimpleWordParagraphXml(l))
        .join("");

      let inserted = false;
      docXml = docXml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml) => {
        if (!inserted && /\bSUPLICO\b/i.test(extractTextFromWordXml(pXml))) {
          inserted = true;
          return extraParagraphsXml + pXml;
        }
        return pXml;
      });

      if (!inserted) {
        if (docXml.includes("<w:sectPr")) {
          docXml = docXml.replace("<w:sectPr", `${extraParagraphsXml}<w:sectPr`);
        } else {
          docXml = docXml.replace("</w:body>", `${extraParagraphsXml}</w:body>`);
        }
      }

      updatedEntries[docIdx] = {
        path: updatedEntries[docIdx].path,
        data: Buffer.from(docXml, "utf-8"),
      };
    }
  }

  // Extraer texto final y contar [COMPLETAR: ...]
  const finalTexts: string[] = [];
  for (const entry of updatedEntries) {
    if (isWordXmlPart(entry.path)) {
      const txt = extractTextFromWordXml(entry.data.toString("utf-8"));
      if (txt) finalTexts.push(txt);
    }
  }
  const extractedText = finalTexts.join("\n\n").trim();

  const missingTokens: string[] = [];
  const missingRe = new RegExp(MISSING_PLACEHOLDER_REGEX.source, "g");
  let mm: RegExpExecArray | null;
  while ((mm = missingRe.exec(extractedText)) !== null) {
    missingTokens.push(mm[0]);
  }

  return {
    buffer: buildZipArchive(updatedEntries),
    extractedText,
    missingTokens,
    missingCount: missingTokens.length,
  };
}

// =============================================================================
// GENERADOR DE DOCX REAL DESDE TEXTO CON MEMBRETE DEL DESPACHO
// =============================================================================

interface EmbeddedLogoImage {
  rId: string;
  filename: string;
  extension: "png" | "jpeg";
  data: Buffer;
  widthEmu: number;
  heightEmu: number;
}

function parseImageDimensions(buf: Buffer, ext: "png" | "jpeg"): { w: number; h: number } {
  try {
    if (ext === "png" && buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47) {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      if (w > 0 && h > 0) return { w, h };
    }
    if (ext === "jpeg" && buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i++;
          continue;
        }
        const marker = buf[i + 1];
        const segLen = buf.readUInt16BE(i + 2);
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2
        ) {
          const h = buf.readUInt16BE(i + 5);
          const w = buf.readUInt16BE(i + 7);
          if (w > 0 && h > 0) return { w, h };
          break;
        }
        if (segLen < 2) break;
        i += 2 + segLen;
      }
    }
  } catch {
    // fallback silencioso
  }
  return { w: 300, h: 100 };
}

async function resolveLogoBuffer(
  url: string
): Promise<{ data: Buffer; extension: "png" | "jpeg" } | null> {
  const clean = url.trim();
  if (!clean) return null;

  try {
    if (clean.startsWith("data:image/")) {
      const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/i.exec(clean);
      if (!m) return null;
      const rawExt = m[1].toLowerCase();
      if (rawExt === "webp") return null; // Word antiguo prefiere PNG/JPEG
      return {
        data: Buffer.from(m[2], "base64"),
        extension: rawExt === "png" ? "png" : "jpeg",
      };
    }

    if (/^https:\/\//i.test(clean)) {
      const fetched = await fetchSafeRemoteImage(clean, {
        maxBytes: 2 * 1024 * 1024,
        timeoutMs: 5000,
      });
      if (!fetched) return null;
      const { data, contentType } = fetched;
      const isPng =
        contentType.includes("png") ||
        (data.length >= 4 && data.readUInt32BE(0) === 0x89504e47);
      const isJpeg =
        contentType.includes("jpeg") ||
        contentType.includes("jpg") ||
        (data.length >= 2 && data[0] === 0xff && data[1] === 0xd8);
      if (!isPng && !isJpeg) return null;
      return { data, extension: isPng ? "png" : "jpeg" };
    }
  } catch {
    return null;
  }
  return null;
}

function buildInlineDrawingXml(img: EmbeddedLogoImage, docPrId: number): string {
  return `<w:drawing>
  <wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
    <wp:extent cx="${img.widthEmu}" cy="${img.heightEmu}"/>
    <wp:docPr id="${docPrId}" name="${escapeXml(img.filename)}"/>
    <wp:cNvGraphicFramePr>
      <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
    </wp:cNvGraphicFramePr>
    <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
        <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
          <pic:nvPicPr>
            <pic:cNvPr id="${docPrId}" name="${escapeXml(img.filename)}"/>
            <pic:cNvPicPr/>
          </pic:nvPicPr>
          <pic:blipFill>
            <a:blip r:embed="${img.rId}"/>
            <a:stretch><a:fillRect/></a:stretch>
          </pic:blipFill>
          <pic:spPr>
            <a:xfrm>
              <a:off x="0" y="0"/>
              <a:ext cx="${img.widthEmu}" cy="${img.heightEmu}"/>
            </a:xfrm>
            <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          </pic:spPr>
        </pic:pic>
      </a:graphicData>
    </a:graphic>
  </wp:inline>
</w:drawing>`;
}

function buildStyledBodyParagraphXml(
  line: string,
  font: string,
  sizeHalfPoints: number,
  lineSpacingTwips: number
): string {
  const trimmed = line.trim();
  const jc =
    trimmed.startsWith("AL ") ||
    trimmed.startsWith("HOJA DE ENCARGO") ||
    trimmed.startsWith("REQUERIMIENTO ")
      ? "center"
      : trimmed.startsWith("Fdo.:") || trimmed.startsWith("En ")
      ? "left"
      : "both";
  const isBoldHeading =
    /^(AL |SUPLICO|PRIMERO\.—|SEGUNDO\.—|TERCERO\.—|CUARTO\.—|QUINTO\.—|HECHOS|FUNDAMENTOS DE DERECHO|REUNIDOS|EXPONEN Y PACTAN|HOJA DE ENCARGO|REQUERIMIENTO )/.test(
      trimmed
    );

  if (!trimmed) {
    return `<w:p><w:pPr><w:spacing w:after="100" w:line="${lineSpacingTwips}" w:lineRule="auto"/></w:pPr></w:p>`;
  }

  // Resaltar en amarillo suave los [COMPLETAR: ...] para que nunca se pasen por alto en Word
  const re = new RegExp(MISSING_PLACEHOLDER_REGEX.source, "g");
  const runs: string[] = [];
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  const makeRun = (text: string, highlight: boolean, bold: boolean) => {
    if (!text) return "";
    const rPr = `<w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}" w:cs="${escapeXml(font)}"/>${
      bold ? "<w:b/>" : ""
    }${
      highlight ? '<w:highlight w:val="yellow"/><w:color w:val="7A4419"/>' : '<w:color w:val="1A1917"/>'
    }<w:sz w:val="${sizeHalfPoints}"/><w:szCs w:val="${sizeHalfPoints}"/></w:rPr>`;
    return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
  };

  while ((m = re.exec(line)) !== null) {
    if (m.index > lastIdx) {
      runs.push(makeRun(line.slice(lastIdx, m.index), false, isBoldHeading));
    }
    runs.push(makeRun(m[0], true, true));
    lastIdx = m.index + m[0].length;
  }

  if (lastIdx < line.length) {
    runs.push(makeRun(line.slice(lastIdx), false, isBoldHeading));
  }

  return `<w:p>
  <w:pPr>
    <w:jc w:val="${jc}"/>
    <w:spacing w:after="120" w:line="${lineSpacingTwips}" w:lineRule="auto"/>
  </w:pPr>
  ${runs.join("")}
</w:p>`;
}

export interface BuildDocxOptions {
  title: string;
  bodyText: string;
  firmProfile?: Pick<
    Profile,
    "full_name" | "firm_name" | "bar_number" | "bar_association" | "firm_city" | "letterhead_config"
  > | null;
  letterheadOverride?: Partial<LetterheadConfig> | null;
}

/**
 * Genera un archivo Word (.docx) 100 % válido (OOXML) con el membrete oficial del despacho:
 * logotipos (hasta 2), posición, ancho, cabecera, pie de página, numeración de páginas,
 * tipografía, tamaño e interlineado.
 */
export async function buildDocxFromText(
  options: BuildDocxOptions
): Promise<Buffer> {
  const lh = normalizeLetterheadConfig(
    options.letterheadOverride ?? options.firmProfile?.letterhead_config
  );
  const firmName =
    options.firmProfile?.firm_name?.trim() || "Despacho Jurídico";
  const font = lh.font_family;
  const sizeHalfPoints = Math.round(lh.font_size_pt * 2);
  const lineSpacingTwips = Math.round(lh.line_spacing * 240);

  // Resolver logotipos (si hay)
  const embeddedLogos: EmbeddedLogoImage[] = [];
  const logoSpecs: Array<{ url: string; rId: string; baseName: string }> = [
    { url: lh.logo_url, rId: "rIdLogo1", baseName: "logo1" },
    { url: lh.secondary_logo_url, rId: "rIdLogo2", baseName: "logo2" },
  ];

  for (const spec of logoSpecs) {
    if (!spec.url) continue;
    const resolved = await resolveLogoBuffer(spec.url);
    if (!resolved) continue;
    const dims = parseImageDimensions(resolved.data, resolved.extension);
    const targetWidthPx =
      spec.rId === "rIdLogo2"
        ? Math.max(56, Math.round(lh.logo_width_px * 0.72))
        : lh.logo_width_px;
    const aspect = dims.h / Math.max(1, dims.w);
    const targetHeightPx = Math.max(
      24,
      Math.min(110, Math.round(targetWidthPx * aspect))
    );
    embeddedLogos.push({
      rId: spec.rId,
      filename: `${spec.baseName}.${resolved.extension === "png" ? "png" : "jpg"}`,
      extension: resolved.extension,
      data: resolved.data,
      widthEmu: targetWidthPx * 9525,
      heightEmu: targetHeightPx * 9525,
    });
  }

  const headerAlign = lh.logo_position;
  const headerTextLines = (lh.header_text.trim() || firmName)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const logoDrawingsXml =
    embeddedLogos.length > 0
      ? `<w:p>
      <w:pPr><w:jc w:val="${headerAlign}"/><w:spacing w:after="60"/></w:pPr>
      ${embeddedLogos
        .map(
          (img, idx) =>
            `<w:r>${buildInlineDrawingXml(img, idx + 1)}</w:r>${
              idx < embeddedLogos.length - 1
                ? '<w:r><w:t xml:space="preserve">    </w:t></w:r>'
                : ""
            }`
        )
        .join("")}
    </w:p>`
      : "";

  const headerTextXml = `<w:p>
    <w:pPr>
      <w:jc w:val="${headerAlign}"/>
      <w:pBdr><w:bottom w:val="single" w:sz="8" w:space="6" w:color="8E5A35"/></w:pBdr>
      <w:spacing w:after="160"/>
    </w:pPr>
    ${headerTextLines
      .map(
        (line, idx) =>
          `<w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/>${
            idx === 0 ? "<w:b/>" : ""
          }<w:color w:val="${idx === 0 ? "1A1917" : "5C574F"}"/><w:sz w:val="${
            idx === 0 ? 20 : 17
          }"/></w:rPr><w:t xml:space="preserve">${escapeXml(line)}</w:t>${
            idx < headerTextLines.length - 1 ? "<w:br/>" : ""
          }</w:r>`
      )
      .join("")}
  </w:p>`;

  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${logoDrawingsXml}
  ${headerTextXml}
</w:hdr>`;

  const footerText = lh.footer_text.trim();
  const pageNumberRuns = lh.show_page_numbers
    ? `<w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${
        footerText ? "   ·   " : ""
      }Página </w:t></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve"> de </w:t></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r>
       <w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>`
    : "";

  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr>
      <w:jc w:val="center"/>
      <w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="D5CEC5"/></w:pBdr>
    </w:pPr>
    ${
      footerText
        ? `<w:r><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:color w:val="6E675E"/><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">${escapeXml(footerText)}</w:t></w:r>`
        : ""
    }
    ${pageNumberRuns}
  </w:p>
</w:ftr>`;

  const bodyParagraphsXml = options.bodyText
    .split(/\r?\n/)
    .map((line) =>
      buildStyledBodyParagraphXml(line, font, sizeHalfPoints, lineSpacingTwips)
    )
    .join("\n");

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>
    ${bodyParagraphsXml}
    <w:sectPr>
      <w:headerReference w:type="default" r:id="rIdHeader1"/>
      <w:footerReference w:type="default" r:id="rIdFooter1"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1360" w:bottom="1440" w:left="1360" w:header="680" w:footer="680" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}" w:cs="${escapeXml(font)}"/>
        <w:sz w:val="${sizeHalfPoints}"/>
        <w:szCs w:val="${sizeHalfPoints}"/>
        <w:lang w:val="es-ES"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  const hasPng = embeddedLogos.some((l) => l.extension === "png");
  const hasJpg = embeddedLogos.some((l) => l.extension === "jpeg");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ""}
  ${hasJpg ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ""}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rIdHeader1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rIdFooter1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  const headerRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${embeddedLogos
    .map(
      (img) =>
        `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.filename}"/>`
    )
    .join("\n  ")}
</Relationships>`;

  const zipEntries: ZipEntryInput[] = [
    { path: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf-8") },
    { path: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf-8") },
    { path: "word/document.xml", data: Buffer.from(documentXml, "utf-8") },
    { path: "word/styles.xml", data: Buffer.from(stylesXml, "utf-8") },
    { path: "word/header1.xml", data: Buffer.from(headerXml, "utf-8") },
    { path: "word/footer1.xml", data: Buffer.from(footerXml, "utf-8") },
    { path: "word/_rels/document.xml.rels", data: Buffer.from(docRelsXml, "utf-8") },
  ];

  if (embeddedLogos.length > 0) {
    zipEntries.push({
      path: "word/_rels/header1.xml.rels",
      data: Buffer.from(headerRelsXml, "utf-8"),
    });
    for (const img of embeddedLogos) {
      zipEntries.push({
        path: `word/media/${img.filename}`,
        data: img.data,
      });
    }
  }

  return buildZipArchive(zipEntries);
}
