import { describe, expect, it } from "vitest";
import {
  buildContentDisposition,
  buildDocumentPreviewHtml,
  sanitizeDownloadFilename,
  sanitizePreviewHtml,
} from "./preview-html";

describe("document preview & download helpers", () => {
  it("sanea nombres de archivo con barras, acentos y guiones largos", () => {
    const res = sanitizeDownloadFilename(
      "Escrito de personación — 2026/0032.docx"
    );
    expect(res.utf8).toBe("Escrito de personación — 2026-0032.docx");
    expect(res.ascii).toBe("Escrito de personacion - 2026-0032.docx");
  });

  it("construye Content-Disposition válido en RFC 5987 para attachment e inline", () => {
    const header = buildContentDisposition(
      "attachment",
      "Escrito de personación — 2026/0032.docx"
    );
    expect(header).toContain(
      'attachment; filename="Escrito de personacion - 2026-0032.docx"'
    );
    expect(header).toContain("filename*=UTF-8''");
    expect(header).not.toContain("/0032");
  });

  it("elimina etiquetas peligrosas y manejadores inline del HTML de preview", () => {
    const clean = sanitizePreviewHtml(
      '<p onclick="alert(1)">Hola</p><script>evil()</script><a href="javascript:void(0)">x</a>'
    );
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain("<p>Hola</p>");
  });

  it("genera página HTML de vista previa con barra superior solo cuando no está embebida", () => {
    const standalone = buildDocumentPreviewHtml({
      title: "Demanda.docx",
      bodyHtml: "<p>Contenido</p>",
      downloadUrl: "/api/documents/123?mode=download",
    });
    expect(standalone).toContain('class="topbar"');
    expect(standalone).toContain("/api/documents/123?mode=download");

    const embedded = buildDocumentPreviewHtml({
      title: "Demanda.docx",
      bodyHtml: "<p>Contenido</p>",
      downloadUrl: "/api/documents/123?mode=download",
      embed: true,
    });
    expect(embedded).not.toContain('<header class="topbar">');
    expect(embedded).toContain("<p>Contenido</p>");
  });
});
