"use client";

import { sanitizeDownloadFilename } from "./preview-html";

function extractFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // continuar con fallback
    }
  }
  const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) return quotedMatch[1].trim();
  const plainMatch = header.match(/filename\s*=\s*([^;]+)/i);
  if (plainMatch?.[1]) return plainMatch[1].trim();
  return null;
}

/**
 * Descarga un documento de Lexora de forma fiable usando fetch + Blob + <a download>,
 * evitando bloqueos de popups (`window.open` tras `await`).
 */
export async function downloadDocumentById(
  documentId: string,
  fallbackName?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(
      `/api/documents/${encodeURIComponent(documentId)}?mode=download`,
      { cache: "no-store" }
    );

    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        ok: false,
        error: data.error ?? "No se pudo descargar el documento.",
      };
    }

    const blob = await res.blob();
    const headerName = extractFilenameFromHeader(
      res.headers.get("Content-Disposition")
    );
    const filename =
      headerName || sanitizeDownloadFilename(fallbackName ?? "documento").utf8;

    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Error de conexión al descargar el documento.",
    };
  }
}
