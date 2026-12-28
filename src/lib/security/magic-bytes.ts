/**
 * Validación de firmas binarias (magic bytes) para los archivos subidos a Lexora,
 * evitando que se suban archivos HTML/ejecutables disfrazados con un MIME falso.
 */

export function validateUploadedFileSignature(
  buffer: Buffer,
  declaredMime: string,
  fileName: string
): { ok: boolean; error?: string } {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "El archivo está vacío." };
  }

  const mime = declaredMime.toLowerCase().trim();
  const lowerName = fileName.toLowerCase().trim();

  // PDF: %PDF-
  if (mime === "application/pdf" || lowerName.endsWith(".pdf")) {
    const header = buffer.subarray(0, Math.min(1024, buffer.length)).toString("ascii");
    if (!header.includes("%PDF-")) {
      return {
        ok: false,
        error: "El archivo no corresponde a un documento PDF válido.",
      };
    }
    return { ok: true };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mime === "image/png") {
    if (
      buffer.length < 8 ||
      buffer[0] !== 0x89 ||
      buffer[1] !== 0x50 ||
      buffer[2] !== 0x4e ||
      buffer[3] !== 0x47 ||
      buffer[4] !== 0x0d ||
      buffer[5] !== 0x0a ||
      buffer[6] !== 0x1a ||
      buffer[7] !== 0x0a
    ) {
      return {
        ok: false,
        error: "El archivo no corresponde a una imagen PNG válida.",
      };
    }
    return { ok: true };
  }

  // JPEG: FF D8 FF
  if (mime === "image/jpeg") {
    if (
      buffer.length < 3 ||
      buffer[0] !== 0xff ||
      buffer[1] !== 0xd8 ||
      buffer[2] !== 0xff
    ) {
      return {
        ok: false,
        error: "El archivo no corresponde a una imagen JPEG válida.",
      };
    }
    return { ok: true };
  }

  // WEBP: RIFF....WEBP
  if (mime === "image/webp") {
    if (
      buffer.length < 12 ||
      buffer.subarray(0, 4).toString("ascii") !== "RIFF" ||
      buffer.subarray(8, 12).toString("ascii") !== "WEBP"
    ) {
      return {
        ok: false,
        error: "El archivo no corresponde a una imagen WEBP válida.",
      };
    }
    return { ok: true };
  }

  // DOCX: PKZIP (50 4B 03 04 o 50 4B 05 06)
  if (
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lowerName.endsWith(".docx")
  ) {
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      (buffer[2] === 0x03 || buffer[2] === 0x05) &&
      (buffer[3] === 0x04 || buffer[3] === 0x06);
    if (!isZip) {
      return {
        ok: false,
        error: "El archivo no corresponde a un documento Word (.docx) válido.",
      };
    }
    return { ok: true };
  }

  // DOC antiguo: OLE2 (D0 CF 11 E0 A1 B1 1A E1), RTF ({\rtf) o PKZIP
  if (mime === "application/msword" || lowerName.endsWith(".doc")) {
    const isOle2 =
      buffer.length >= 8 &&
      buffer[0] === 0xd0 &&
      buffer[1] === 0xcf &&
      buffer[2] === 0x11 &&
      buffer[3] === 0xe0 &&
      buffer[4] === 0xa1 &&
      buffer[5] === 0xb1 &&
      buffer[6] === 0x1a &&
      buffer[7] === 0xe1;
    const isRtf = buffer.subarray(0, 5).toString("ascii") === "{\\rtf";
    const isZip =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isOle2 && !isRtf && !isZip) {
      return {
        ok: false,
        error: "El archivo no corresponde a un documento Word (.doc) válido.",
      };
    }
    return { ok: true };
  }

  // TXT / EML: comprobar que no contiene bytes NUL (ejecutable/binario disfrazado)
  if (mime === "text/plain" || mime === "message/rfc822") {
    const sample = buffer.subarray(0, Math.min(8192, buffer.length));
    if (sample.includes(0x00)) {
      return {
        ok: false,
        error: "El archivo de texto o correo contiene datos binarios no válidos.",
      };
    }
    return { ok: true };
  }

  return { ok: false, error: "Formato de archivo no permitido." };
}
