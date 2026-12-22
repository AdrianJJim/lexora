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
]);

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB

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
 * Extrae texto buscable de PDF, DOCX o TXT en el servidor.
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
