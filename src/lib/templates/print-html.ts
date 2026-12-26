/**
 * Utilidad fiable para abrir el diálogo de impresión / "Guardar como PDF"
 * desde un HTML completo (con membrete, logotipos y estilos @page) sin depender
 * de `window.open(..., "width=...")`, que suele ser bloqueado por bloqueadores
 * de popups o fallar en carrera antes de cargar imágenes.
 */

const PRINT_FRAME_ATTR = "data-lexora-print-frame";

export function sanitizePdfTitle(rawTitle: string): string {
  const cleaned = rawTitle
    .trim()
    .replace(/\.(docx?|pdf|txt|eml|rtf)$/i, "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "documento-membrete";
}

function waitForImages(doc: Document, timeoutMs = 1500): Promise<void> {
  const images = Array.from(doc.images ?? []).filter((img) => !img.complete);
  if (images.length === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    let remaining = images.length;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const onOneDone = () => {
      remaining -= 1;
      if (remaining <= 0) finish();
    };
    for (const img of images) {
      img.addEventListener("load", onOneDone, { once: true });
      img.addEventListener("error", onOneDone, { once: true });
    }
    window.setTimeout(finish, timeoutMs);
  });
}

function nextAnimationFrames(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (typeof window.requestAnimationFrame !== "function") {
      window.setTimeout(resolve, 32);
      return;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

function removeExistingPrintFrames() {
  const existing = document.querySelectorAll(`iframe[${PRINT_FRAME_ATTR}="1"]`);
  existing.forEach((node) => node.remove());
}

function openBlobFallback(html: string): boolean {
  try {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) {
      URL.revokeObjectURL(url);
      return false;
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  } catch {
    return false;
  }
}

export async function printHtmlDocument(
  html: string,
  options?: { documentTitle?: string }
): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { ok: false, error: "Impresión solo disponible en el navegador." };
  }

  removeExistingPrintFrames();

  const iframe = document.createElement("iframe");
  iframe.setAttribute(PRINT_FRAME_ATTR, "1");
  iframe.setAttribute("aria-hidden", "true");
  iframe.title = "Imprimir PDF con membrete";
  // Importante: no usar display:none ni visibility:hidden porque Safari/WebKit imprime en blanco
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  let restoredTitle = false;
  const originalTitle = document.title;

  const restoreTitle = () => {
    if (restoredTitle) return;
    restoredTitle = true;
    document.title = originalTitle;
  };

  let cleanedUp = false;
  const cleanup = () => {
    restoreTitle();
    if (cleanedUp) return;
    cleanedUp = true;
    iframe.remove();
  };

  try {
    const loaded = new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      iframe.addEventListener("load", done, { once: true });
      window.setTimeout(done, 2000);
    });

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
    await loaded;

    const frameWindow = iframe.contentWindow;
    const frameDoc = iframe.contentDocument;

    if (!frameWindow || !frameDoc) {
      cleanup();
      if (openBlobFallback(html)) return { ok: true };
      return {
        ok: false,
        error: "No se pudo preparar el documento para imprimir en PDF.",
      };
    }

    // Fallback si el navegador ignoró srcdoc
    if (!frameDoc.body || !frameDoc.body.innerHTML.trim()) {
      frameDoc.open();
      frameDoc.write(html);
      frameDoc.close();
    }

    await waitForImages(frameDoc, 1500);
    await nextAnimationFrames();

    if (options?.documentTitle) {
      document.title = sanitizePdfTitle(options.documentTitle);
    }

    const onAfterPrint = () => {
      restoreTitle();
      window.setTimeout(cleanup, 300);
    };

    frameWindow.addEventListener("afterprint", onAfterPrint, { once: true });
    window.addEventListener("afterprint", onAfterPrint, { once: true });
    // Limpieza de seguridad si afterprint no se dispara en algún navegador
    window.setTimeout(restoreTitle, 3000);
    window.setTimeout(cleanup, 60_000);

    frameWindow.focus();
    frameWindow.print();

    return { ok: true };
  } catch {
    cleanup();
    if (openBlobFallback(html)) {
      return { ok: true };
    }
    return {
      ok: false,
      error:
        "No se pudo abrir el diálogo de impresión PDF. Revisa si tu navegador bloquea la impresión o las ventanas emergentes.",
    };
  }
}
