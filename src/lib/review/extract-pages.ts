import { extractText } from "unpdf";
import mammoth from "mammoth";
import {
  extractTextFromWordXml,
  readZipEntries,
} from "@/lib/templates/docx";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
} from "@/lib/ai/gemini";

export const MAX_REVIEW_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_REVIEW_OCR_BYTES = 10 * 1024 * 1024; // 10 MB para OCR multimodal
export const MAX_REVIEW_TEXT_CHARS = 120_000;
const CHARS_PER_ESTIMATED_DOCX_PAGE = 2_800;

export interface ExtractedDocumentPage {
  pageNumber: number; // 1-based
  text: string;
  startOffset: number;
  endOffset: number;
}

export interface ExtractedDocumentContent {
  format: "pdf" | "docx" | "other";
  pages: ExtractedDocumentPage[];
  fullText: string;
  pageCount: number;
  ocrUsed: boolean;
  truncated: boolean;
}

export interface ExcerptLocation {
  found: boolean;
  page: number;
  matchedExcerpt: string;
  locationHint: string;
  charOffset: number;
}

function cleanPageText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function isSupportedReviewDocument(
  mimeType: string,
  fileName: string
): "pdf" | "docx" | null {
  const lower = fileName.toLowerCase().trim();
  if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lower.endsWith(".docx")
  ) {
    return "docx";
  }
  return null;
}

/**
 * Divide un texto plano en páginas estimadas respetando párrafos (fallback para DOCX sin saltos explícitos o OCR).
 */
export function splitTextIntoPages(
  rawText: string,
  charsPerPage = CHARS_PER_ESTIMATED_DOCX_PAGE
): ExtractedDocumentPage[] {
  const clean = cleanPageText(rawText);
  if (!clean) {
    return [{ pageNumber: 1, text: "", startOffset: 0, endOffset: 0 }];
  }

  // Si ya trae marcadores explícitos de página (ej. --- PÁGINA 2 ---), dividir por ellos
  const explicitMarker = /\n?---+\s*P[ÁA]GINA\s+\d+\s*---+\n?/i;
  if (explicitMarker.test(clean)) {
    const chunks = clean
      .split(/\n?---+\s*P[ÁA]GINA\s+\d+\s*---+\n?/i)
      .map((c) => c.trim())
      .filter(Boolean);
    return buildOffsetsFromPageTexts(chunks);
  }

  const paragraphs = clean.split(/\n\n+/);
  const pageTexts: string[] = [];
  let current = "";

  for (const para of paragraphs) {
    if (current.length > 0 && current.length + para.length + 2 > charsPerPage) {
      pageTexts.push(current.trim());
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  if (current.trim()) {
    pageTexts.push(current.trim());
  }

  return buildOffsetsFromPageTexts(pageTexts.length > 0 ? pageTexts : [clean]);
}

function buildOffsetsFromPageTexts(
  rawPages: string[]
): ExtractedDocumentPage[] {
  const pages: ExtractedDocumentPage[] = [];
  let offset = 0;
  let totalChars = 0;

  for (let i = 0; i < rawPages.length; i++) {
    const remaining = MAX_REVIEW_TEXT_CHARS - totalChars;
    if (remaining <= 0) break;

    const cleaned = cleanPageText(rawPages[i] ?? "").slice(0, remaining);
    const startOffset = offset;
    const endOffset = startOffset + cleaned.length;
    pages.push({
      pageNumber: i + 1,
      text: cleaned,
      startOffset,
      endOffset,
    });
    offset = endOffset + 2; // "\n\n" separator in fullText
    totalChars += cleaned.length;
  }

  if (pages.length === 0) {
    return [{ pageNumber: 1, text: "", startOffset: 0, endOffset: 0 }];
  }

  return pages;
}

/**
 * Extrae páginas de un DOCX aprovechando los saltos de página reales (<w:br w:type="page"/>
 * y <w:lastRenderedPageBreak/>) de word/document.xml cuando existen.
 */
function extractDocxPagesFromXml(buffer: Buffer): ExtractedDocumentPage[] | null {
  try {
    const entries = readZipEntries(buffer);
    const docEntry = entries.find(
      (e) => e.path.toLowerCase() === "word/document.xml"
    );
    if (!docEntry) return null;

    const xml = docEntry.data.toString("utf-8");
    const pageSplitRegex =
      /<w:br[^>]*w:type="page"[^>]*\/>|<w:lastRenderedPageBreak\s*\/>/gi;

    if (pageSplitRegex.test(xml)) {
      const xmlChunks = xml.split(
        /<w:br[^>]*w:type="page"[^>]*\/>|<w:lastRenderedPageBreak\s*\/>/gi
      );
      const pageTexts = xmlChunks
        .map((chunk) => extractTextFromWordXml(chunk))
        .filter((t) => t.length > 0);
      if (pageTexts.length > 0) {
        return buildOffsetsFromPageTexts(pageTexts);
      }
    }

    const full = extractTextFromWordXml(xml);
    if (!full) return null;
    return splitTextIntoPages(full);
  } catch {
    return null;
  }
}

export type OcrRunner = (buffer: Buffer, mimeType: string) => Promise<string>;

async function defaultGeminiOcrRunner(
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  if (!isAiConfigured() || buffer.length > MAX_REVIEW_OCR_BYTES) {
    return "";
  }
  const ai = getGeminiClient();
  const { response } = await generateContentWithFallback(ai, {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Transcribe fielmente todo el texto visible de este documento jurídico escaneado sin añadir comentarios ni resúmenes. Si hay varias páginas, separa cada página con una línea exacta: --- PÁGINA N ---.",
          },
          {
            inlineData: {
              mimeType,
              data: buffer.toString("base64"),
            },
          },
        ],
      },
    ],
  });
  return (response.text ?? "").trim().slice(0, MAX_REVIEW_TEXT_CHARS);
}

/**
 * Extrae el contenido estructurado por páginas de un PDF o DOCX.
 * Para PDFs escaneados sin texto embebido reutiliza el OCR existente basado en Gemini.
 */
export async function extractDocumentPages(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  cachedExtractedText?: string;
  ocrRunner?: OcrRunner;
}): Promise<ExtractedDocumentContent> {
  const { buffer, mimeType, fileName, cachedExtractedText, ocrRunner } = params;

  if (buffer.length === 0) {
    throw new Error("El documento está vacío y no puede analizarse.");
  }
  if (buffer.length > MAX_REVIEW_FILE_BYTES) {
    throw new Error(
      "El documento supera el límite máximo de 25 MB para revisión inteligente."
    );
  }

  const format = isSupportedReviewDocument(mimeType, fileName);
  if (!format) {
    throw new Error(
      "Formato no compatible para revisión. Utiliza archivos PDF o Word (.docx)."
    );
  }

  if (format === "docx") {
    let pages = extractDocxPagesFromXml(buffer);
    if (!pages || pages.every((p) => p.text.length === 0)) {
      const result = await mammoth.extractRawText({ buffer });
      const raw = cleanPageText(result.value ?? "");
      if (raw) {
        pages = splitTextIntoPages(raw);
      }
    }
    if (!pages || pages.every((p) => p.text.length === 0)) {
      if (cachedExtractedText && cachedExtractedText.trim().length > 0) {
        pages = splitTextIntoPages(cachedExtractedText);
      } else {
        throw new Error(
          "No se ha podido extraer texto legible del archivo DOCX."
        );
      }
    }

    const fullText = pages.map((p) => p.text).join("\n\n");
    return {
      format: "docx",
      pages,
      fullText,
      pageCount: pages.length,
      ocrUsed: false,
      truncated: fullText.length >= MAX_REVIEW_TEXT_CHARS,
    };
  }

  // PDF: extraer página por página con unpdf
  let pdfPageTexts: string[] = [];
  try {
    const res = await extractText(new Uint8Array(buffer), {
      mergePages: false,
    });
    const rawPages: unknown = res.text;
    if (Array.isArray(rawPages)) {
      pdfPageTexts = rawPages.map((p) => cleanPageText(String(p ?? "")));
    } else if (typeof rawPages === "string" && rawPages.trim()) {
      pdfPageTexts = [cleanPageText(rawPages)];
    }
  } catch {
    pdfPageTexts = [];
  }

  const totalExtractedChars = pdfPageTexts.reduce((acc, t) => acc + t.length, 0);

  if (totalExtractedChars >= 30) {
    const pages = buildOffsetsFromPageTexts(pdfPageTexts);
    const fullText = pages.map((p) => p.text).join("\n\n");
    return {
      format: "pdf",
      pages,
      fullText,
      pageCount: pages.length,
      ocrUsed: false,
      truncated: totalExtractedChars > MAX_REVIEW_TEXT_CHARS,
    };
  }

  // Si ya había texto OCR guardado al subir el archivo, aprovecharlo primero
  const cachedClean = cleanPageText(cachedExtractedText ?? "");
  if (cachedClean.length >= 30) {
    const pages = splitTextIntoPages(cachedClean);
    const fullText = pages.map((p) => p.text).join("\n\n");
    return {
      format: "pdf",
      pages,
      fullText,
      pageCount: pages.length,
      ocrUsed: true,
      truncated: cachedClean.length > MAX_REVIEW_TEXT_CHARS,
    };
  }

  // Documento escaneado sin texto embebido -> reutilizar OCR con Gemini
  const runOcr = ocrRunner ?? defaultGeminiOcrRunner;
  const ocrText = cleanPageText(await runOcr(buffer, "application/pdf"));
  if (ocrText.length < 15) {
    throw new Error(
      "El PDF parece escaneado y no se pudo extraer texto legible mediante OCR. Verifica la calidad del escaneo o que el archivo no supere 10 MB."
    );
  }

  const pages = splitTextIntoPages(ocrText);
  const fullText = pages.map((p) => p.text).join("\n\n");
  return {
    format: "pdf",
    pages,
    fullText,
    pageCount: pages.length,
    ocrUsed: true,
    truncated: ocrText.length > MAX_REVIEW_TEXT_CHARS,
  };
}

function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function detectSectionHeadingBefore(pageText: string, charPos: number): string {
  const before = pageText.slice(0, charPos);
  const lines = before
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (
      line.length <= 90 &&
      /^(AL\s+JUZGADO|HECHOS|FUNDAMENTOS\s+DE\s+DERECHO|SUPLICO|OTROS[ÍI]|PRIMERO|SEGUNDO|TERCERO|CUARTO|QUINTO|SEXTO|S[ÉE]PTIMO|ANTECEDENTES|ALEGACIONES|PETITUM|EXPONE|SOLICITA|CL[ÁA]USULA)/i.test(
        line
      )
    ) {
      return line.replace(/[.:—–-]+$/, "").slice(0, 56);
    }
  }
  return "";
}

/**
 * Localiza un fragmento real dentro de las páginas extraídas del documento.
 * Permite validar que ninguna incidencia generada por IA sea alucinada y calcular
 * página + ubicación aproximada (sección / zona superior-media-inferior).
 */
export function locateExcerptInPages(
  excerpt: string,
  pages: ExtractedDocumentPage[]
): ExcerptLocation {
  const cleanExcerpt = excerpt.trim();
  if (!cleanExcerpt || pages.length === 0) {
    return {
      found: false,
      page: 1,
      matchedExcerpt: cleanExcerpt,
      locationHint: "Página 1",
      charOffset: -1,
    };
  }

  // 1. Coincidencia exacta (case-insensitive)
  const lowerNeedle = cleanExcerpt.toLowerCase();
  for (const page of pages) {
    const idx = page.text.toLowerCase().indexOf(lowerNeedle);
    if (idx !== -1) {
      const exactSlice = page.text.slice(idx, idx + cleanExcerpt.length);
      return {
        found: true,
        page: page.pageNumber,
        matchedExcerpt: exactSlice,
        locationHint: buildLocationHint(page, idx),
        charOffset: page.startOffset + idx,
      };
    }
  }

  // 2. Coincidencia normalizada (colapsando saltos de línea/espacios y tildes)
  const normNeedle = normalizeForMatch(cleanExcerpt);
  if (normNeedle.length >= 6) {
    for (const page of pages) {
      const normPage = normalizeForMatch(page.text);
      const normIdx = normPage.indexOf(normNeedle);
      if (normIdx !== -1) {
        const approxRatio = normIdx / Math.max(1, normPage.length);
        const approxCharPos = Math.floor(approxRatio * page.text.length);
        return {
          found: true,
          page: page.pageNumber,
          matchedExcerpt: cleanExcerpt,
          locationHint: buildLocationHint(page, approxCharPos),
          charOffset: page.startOffset + approxCharPos,
        };
      }
    }

    // 3. Coincidencia por ancla (primeros 45 caracteres normalizados si el fragmento es largo)
    if (normNeedle.length > 48) {
      const anchor = normNeedle.slice(0, 45);
      for (const page of pages) {
        const normPage = normalizeForMatch(page.text);
        const normIdx = normPage.indexOf(anchor);
        if (normIdx !== -1) {
          const approxRatio = normIdx / Math.max(1, normPage.length);
          const approxCharPos = Math.floor(approxRatio * page.text.length);
          return {
            found: true,
            page: page.pageNumber,
            matchedExcerpt: cleanExcerpt,
            locationHint: buildLocationHint(page, approxCharPos),
            charOffset: page.startOffset + approxCharPos,
          };
        }
      }
    }
  }

  return {
    found: false,
    page: 1,
    matchedExcerpt: cleanExcerpt,
    locationHint: "Ubicación no verificada",
    charOffset: -1,
  };
}

function buildLocationHint(
  page: ExtractedDocumentPage,
  charPos: number
): string {
  const ratio = charPos / Math.max(1, page.text.length);
  const zone =
    ratio < 0.33
      ? "parte superior"
      : ratio < 0.67
      ? "parte media"
      : "parte inferior";
  const heading = detectSectionHeadingBefore(page.text, charPos);
  return heading
    ? `Página ${page.pageNumber} · ${heading} (${zone})`
    : `Página ${page.pageNumber} (${zone})`;
}
