import type { LetterheadConfig, Profile } from "@/types/database";
import { normalizeLetterheadConfig } from "@/lib/crm/constants";
import { MISSING_PLACEHOLDER_REGEX } from "@/lib/templates/variables";

function escHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderBodyWithHighlights(bodyText: string): string {
  const re = new RegExp(MISSING_PLACEHOLDER_REGEX.source, "g");
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bodyText)) !== null) {
    if (m.index > last) {
      out += escHtml(bodyText.slice(last, m.index));
    }
    out += `<mark style="background:#FFF3CD;color:#7A4419;padding:0 3px;border-radius:3px;font-weight:600;">${escHtml(
      m[0]
    )}</mark>`;
    last = m.index + m[0].length;
  }
  if (last < bodyText.length) {
    out += escHtml(bodyText.slice(last));
  }
  return out;
}

/**
 * Construye el HTML imprimible ("PDF con membrete") aplicando toda la
 * configuración de personalización del despacho.
 */
export function buildLetterheadPrintHtml(params: {
  title: string;
  bodyText: string;
  dateLabel?: string;
  firmProfile?: Pick<
    Profile,
    "full_name" | "firm_name" | "bar_number" | "bar_association" | "firm_city" | "letterhead_config"
  > | null;
  letterheadOverride?: Partial<LetterheadConfig> | null;
}): string {
  const lh = normalizeLetterheadConfig(
    params.letterheadOverride ?? params.firmProfile?.letterhead_config
  );
  const firmName = params.firmProfile?.firm_name?.trim() || "Despacho Jurídico";
  const lawyerLine = [
    params.firmProfile?.full_name?.trim(),
    params.firmProfile?.bar_number?.trim()
      ? `Col. ${params.firmProfile.bar_number.trim()}`
      : "",
    params.firmProfile?.bar_association?.trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  const alignCss =
    lh.logo_position === "center"
      ? "center"
      : lh.logo_position === "right"
      ? "right"
      : "left";
  const justifyCss =
    lh.logo_position === "center"
      ? "center"
      : lh.logo_position === "right"
      ? "flex-end"
      : "flex-start";

  const headerTextHtml = lh.header_text.trim()
    ? escHtml(lh.header_text.trim()).replace(/\r?\n/g, "<br/>")
    : `<strong>${escHtml(firmName)}</strong>${
        lawyerLine ? `<br/><span style="color:#6e675e;">${escHtml(lawyerLine)}</span>` : ""
      }`;

  const footerTextHtml = lh.footer_text.trim()
    ? escHtml(lh.footer_text.trim()).replace(/\r?\n/g, " · ")
    : "";

  const fontStack =
    lh.font_family === "Georgia" ||
    lh.font_family === "Times New Roman" ||
    lh.font_family === "Garamond"
      ? `"${lh.font_family}", Georgia, "Times New Roman", serif`
      : `"${lh.font_family}", system-ui, -apple-system, sans-serif`;

  const logoImgs = [
    lh.logo_url
      ? `<img src="${escHtml(lh.logo_url)}" alt="Logotipo del despacho" style="width:${lh.logo_width_px}px;max-height:76px;object-fit:contain;" />`
      : "",
    lh.secondary_logo_url
      ? `<img src="${escHtml(lh.secondary_logo_url)}" alt="Segundo logotipo" style="width:${Math.round(
          lh.logo_width_px * 0.75
        )}px;max-height:64px;object-fit:contain;" />`
      : "",
  ]
    .filter(Boolean)
    .join("");

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${escHtml(params.title)} — ${escHtml(firmName)}</title>
  <style>
    @page {
      size: A4;
      margin: 22mm 20mm 22mm 20mm;
      ${
        lh.show_page_numbers
          ? `@bottom-right { content: "Página " counter(page) " de " counter(pages); font-size: 9pt; color: #6e675e; font-family: ${fontStack}; }`
          : ""
      }
    }
    body {
      font-family: ${fontStack};
      font-size: ${lh.font_size_pt}pt;
      line-height: ${lh.line_spacing};
      color: #1a1917;
      margin: 0;
      padding: 28px 34px;
      background: #ffffff;
    }
    .letterhead {
      border-bottom: 1.5px solid #8E5A35;
      padding-bottom: 12px;
      margin-bottom: 22px;
      text-align: ${alignCss};
    }
    .logos {
      display: flex;
      align-items: center;
      justify-content: ${justifyCss};
      gap: 16px;
      margin-bottom: 8px;
    }
    .header-text {
      font-size: 9.5pt;
      line-height: 1.4;
      color: #3a3631;
    }
    .doc-meta {
      font-size: 9pt;
      color: #6e675e;
      margin-bottom: 14px;
      text-align: right;
    }
    .body {
      white-space: pre-wrap;
      text-align: justify;
    }
    .footer {
      margin-top: 32px;
      padding-top: 10px;
      border-top: 1px solid #d9d3cb;
      font-size: 8.5pt;
      color: #6e675e;
      text-align: center;
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <header class="letterhead">
    ${logoImgs ? `<div class="logos">${logoImgs}</div>` : ""}
    <div class="header-text">${headerTextHtml}</div>
  </header>
  ${params.dateLabel ? `<div class="doc-meta">${escHtml(params.dateLabel)}</div>` : ""}
  <main class="body">${renderBodyWithHighlights(params.bodyText)}</main>
  ${
    footerTextHtml || lh.show_page_numbers
      ? `<footer class="footer">${footerTextHtml}${
          footerTextHtml && lh.show_page_numbers ? " · " : ""
        }${lh.show_page_numbers ? "Documento con numeración de páginas" : ""}</footer>`
      : ""
  }
</body>
</html>`;
}
