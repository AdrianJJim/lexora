/**
 * Utilidades para servir descargas seguras (Content-Disposition RFC 5987)
 * y vistas previas HTML limpias (Word .docx vía mammoth, texto y correos .eml)
 * sin disparar descargas involuntarias al abrir en pestaña nueva.
 */

export function sanitizeDownloadFilename(rawName: string): {
  utf8: string;
  ascii: string;
} {
  const utf8 = rawName
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  const safeUtf8 = utf8 || "documento";

  const ascii = safeUtf8
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[—–]/g, "-")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/["\\;]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    utf8: safeUtf8,
    ascii: ascii || "documento",
  };
}

export function buildContentDisposition(
  disposition: "attachment" | "inline",
  rawName: string
): string {
  const { utf8, ascii } = sanitizeDownloadFilename(rawName);
  const encodedUtf8 = encodeURIComponent(utf8).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodedUtf8}`;
}

function escHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Saneado defensivo sobre HTML generado por mammoth antes de servirlo como preview.
 */
export function sanitizePreviewHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|form|input|button)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|input|link|meta|base)[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function buildDocumentPreviewHtml(params: {
  title: string;
  bodyHtml?: string;
  plainText?: string;
  downloadUrl: string;
  embed?: boolean;
  notice?: string;
}): string {
  const safeTitle = escHtml(params.title || "Documento");
  const safeDownloadUrl = escHtml(params.downloadUrl);
  const safeNotice = params.notice ? escHtml(params.notice) : "";

  const contentBlock = params.bodyHtml?.trim()
    ? `<article class="doc-rich">${sanitizePreviewHtml(params.bodyHtml)}</article>`
    : params.plainText?.trim()
    ? `<pre class="doc-plain">${escHtml(params.plainText)}</pre>`
    : `<div class="doc-empty">
        <p>Este formato de archivo no admite vista previa directa en el navegador.</p>
        <a class="btn-primary" href="${safeDownloadUrl}">Descargar archivo original</a>
      </div>`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} · Vista previa — Lexora</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif;
      background: ${params.embed ? "#f4f2ee" : "#121211"};
      color: #1a1917;
      min-height: 100vh;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 20px;
      background: #1a1917;
      border-bottom: 1px solid #34302b;
      color: #f3f0ea;
    }
    .topbar-title {
      font-size: 14px;
      font-weight: 600;
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 60vw;
    }
    .topbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border-radius: 8px;
      border: 1px solid #494139;
      background: #211f1c;
      color: #f3f0ea;
      padding: 7px 12px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }
    .btn:hover { background: #2c2925; }
    .btn-primary {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border-radius: 8px;
      border: 1px solid #b9825a;
      background: #b9825a;
      color: #121211;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      cursor: pointer;
    }
    .btn-primary:hover { background: #c99168; }
    .stage {
      padding: ${params.embed ? "16px" : "28px 16px 48px"};
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }
    .notice {
      width: 100%;
      max-width: 820px;
      background: ${params.embed ? "#ffffff" : "#211f1c"};
      color: ${params.embed ? "#5a534a" : "#c7bfb5"};
      border: 1px solid ${params.embed ? "#ddd6cc" : "#34302b"};
      border-radius: 8px;
      padding: 10px 14px;
      font-size: 12px;
    }
    .paper {
      width: 100%;
      max-width: 820px;
      min-height: ${params.embed ? "auto" : "70vh"};
      background: #ffffff;
      color: #1a1917;
      border-radius: 8px;
      border: 1px solid ${params.embed ? "#ded8cf" : "#2d2a26"};
      padding: 44px 52px;
      box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
    }
    .doc-rich {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 11.5pt;
      line-height: 1.6;
      color: #1a1917;
      word-break: break-word;
    }
    .doc-rich h1, .doc-rich h2, .doc-rich h3 {
      margin-top: 1.2em;
      margin-bottom: 0.5em;
      color: #121211;
    }
    .doc-rich p { margin: 0 0 0.85em 0; }
    .doc-rich img { max-width: 100%; height: auto; }
    .doc-rich table {
      width: 100%;
      border-collapse: collapse;
      margin: 1em 0;
      font-size: 10.5pt;
    }
    .doc-rich th, .doc-rich td {
      border: 1px solid #d4cec5;
      padding: 6px 10px;
      text-align: left;
      vertical-align: top;
    }
    .doc-plain {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 11.5pt;
      line-height: 1.65;
      color: #1a1917;
    }
    .doc-empty {
      text-align: center;
      padding: 48px 16px;
      color: #5a534a;
      font-size: 14px;
    }
    .doc-empty p { margin-bottom: 18px; }
    @media (max-width: 640px) {
      .paper { padding: 24px 20px; }
    }
    @media print {
      body { background: #ffffff; }
      .topbar, .notice { display: none !important; }
      .stage { padding: 0; }
      .paper {
        max-width: none;
        border: none;
        box-shadow: none;
        padding: 0;
      }
    }
  </style>
</head>
<body>
  ${
    params.embed
      ? ""
      : `<header class="topbar">
    <h1 class="topbar-title">${safeTitle}</h1>
    <div class="topbar-actions">
      <button type="button" class="btn" onclick="window.print()">Imprimir / PDF</button>
      <a class="btn-primary" href="${safeDownloadUrl}">Descargar archivo</a>
    </div>
  </header>`
  }
  <main class="stage">
    ${safeNotice ? `<div class="notice">${safeNotice}</div>` : ""}
    <div class="paper">${contentBlock}</div>
  </main>
</body>
</html>`;
}
