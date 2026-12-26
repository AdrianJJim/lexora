import { createHash } from "node:crypto";
import { extractText } from "unpdf";
import mammoth from "mammoth";

const MAX_EXTRACTED_CHARS = 120_000;

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/png",
  "image/jpeg",
  "image/webp",
  "message/rfc822",
]);

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024; // 50 MB

function sanitizeExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

/**
 * Extrae encabezados clave y cuerpo legible de un correo electrónico estándar (.eml).
 */
export function extractEmlText(rawBuffer: Buffer): string {
  const raw = rawBuffer.toString("utf-8");
  const splitIdx = raw.search(/\r?\n\r?\n/);
  const headersBlock = splitIdx >= 0 ? raw.slice(0, splitIdx) : raw;
  const bodyBlock = splitIdx >= 0 ? raw.slice(splitIdx).trim() : "";

  const unfoldedHeaders = headersBlock.replace(/\r?\n[ \t]+/g, " ");
  const pickHeader = (name: string): string => {
    const match = unfoldedHeaders.match(
      new RegExp(`^${name}:\\s*(.+)$`, "im")
    );
    return match ? match[1].trim() : "";
  };

  const from = pickHeader("From");
  const to = pickHeader("To");
  const date = pickHeader("Date");
  const subject = pickHeader("Subject");

  // Limpiar HTML o encabezados MIME básicos del cuerpo
  const cleanBody = bodyBlock
    .replace(/=\r?\n/g, "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/Content-Type:[^\n]+/gi, "")
    .replace(/Content-Transfer-Encoding:[^\n]+/gi, "")
    .replace(/--+[A-Za-z0-9_=.-]+--*/g, "");

  const lines = [
    subject ? `Asunto: ${subject}` : "",
    from ? `De: ${from}` : "",
    to ? `Para: ${to}` : "",
    date ? `Fecha: ${date}` : "",
    "",
    cleanBody.trim(),
  ].filter((l, idx) => l !== "" || idx === 4);

  return sanitizeExtractedText(lines.join("\n"));
}

/**
 * Calcula hash SHA-256 del archivo para avisar «Ya estaba subido» en duplicados exactos.
 */
export function computeSha256Hex(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

/**
 * Extrae texto buscable de PDF, DOCX, TXT o correos .eml en el servidor.
 * Nunca lanza excepción no controlada: si un archivo es escaneado o binario no legible,
 * devuelve cadena vacía para que la subida siempre funcione sin romperse.
 */
export async function extractDocumentText(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<string> {
  const lowerName = fileName.toLowerCase();

  try {
    if (mimeType === "message/rfc822" || lowerName.endsWith(".eml")) {
      return extractEmlText(buffer);
    }

    if (mimeType === "text/plain" || lowerName.endsWith(".txt")) {
      return sanitizeExtractedText(buffer.toString("utf-8"));
    }

    if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: true,
      });
      const text = Array.isArray(result.text)
        ? result.text.join("\n\n")
        : String(result.text ?? "");
      return sanitizeExtractedText(text);
    }

    if (
      mimeType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      lowerName.endsWith(".docx")
    ) {
      const result = await mammoth.extractRawText({ buffer });
      return sanitizeExtractedText(result.value ?? "");
    }

    return "";
  } catch {
    return "";
  }
}

export function sanitizeStorageFileName(originalName: string): string {
  const normalized = originalName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_");
  return normalized.slice(0, 120) || "documento";
}
