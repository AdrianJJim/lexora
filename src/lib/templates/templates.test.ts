import { describe, expect, it } from "vitest";
import mammoth from "mammoth";
import { buildZipArchive } from "@/lib/documents/zip";
import {
  buildAvailableVariables,
  CORE_TEMPLATE_VARIABLES,
  extractTemplateVariables,
  findUnknownTemplateVariables,
  formatDateInSpanishLong,
  renderTemplateText,
  splitHighlightedPreview,
} from "@/lib/templates/variables";
import {
  buildSelectableTemplates,
  COMMON_TEMPLATES,
} from "@/lib/templates/common-templates";
import {
  buildDocxFromText,
  fillDocxTemplate,
  MAX_TEMPLATE_DOCX_BYTES,
  validateAndInspectDocx,
} from "@/lib/templates/docx";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import type { Client, DocumentTemplate, Matter, Profile } from "@/types/database";

const MOCK_MATTER: Matter = {
  id: "m-1",
  user_id: "u-1",
  client_id: "c-1",
  reference_number: "2026/0014",
  title: "Reclamación de cantidad por impago",
  jurisdiction: "civil",
  status: "en_tramite",
  court: "Juzgado de Primera Instancia n.º 4 de Sevilla",
  case_number: "312/2026",
  nig: "4109142120260004567",
  opposing_party: "Construcciones Sur, S.L.",
  opposing_counsel: "D. Luis Pérez",
  procurator: "D.ª Carmen Delgado",
  procedural_phase: "Audiencia previa",
  description: "Impago de tres facturas.",
  procedure_type: "Juicio Ordinario",
  responsible_name: "Pedro Morales",
  custom_fields: { numero_poliza: "POL-9988" },
  created_at: "2026-01-10T10:00:00Z",
  updated_at: "2026-01-15T10:00:00Z",
};

const MOCK_CLIENT: Client = {
  id: "c-1",
  user_id: "u-1",
  full_name: "Elena Prieto Navarro",
  client_type: "individual",
  tax_id: "48592104G",
  email: "elena@example.com",
  phone: "600112233",
  address: "Avda. de la Constitución 18",
  city: "Sevilla",
  status: "active",
  rgpd_consent: true,
  notes: "",
  custom_fields: { cuenta_cliente: "ES00-DEMO" },
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-01T10:00:00Z",
};

const MOCK_PROFILE: Profile = {
  id: "u-1",
  first_name: "Pedro",
  last_name: "Morales",
  full_name: "Pedro Morales",
  firm_name: "Morales Abogados",
  bar_number: "12345",
  bar_association: "ICAS Sevilla",
  firm_city: "Sevilla",
  avatar_url: "",
  letterhead_config: {
    header_text: "Morales Abogados · Sevilla",
    footer_text: "Secreto profesional",
    font_family: "Georgia",
    font_size_pt: 11,
    line_spacing: 1.5,
    show_page_numbers: true,
  },
  created_at: "2026-01-01T10:00:00Z",
  updated_at: "2026-01-01T10:00:00Z",
};

describe("Plantillas y escritos — variables y renderizado", () => {
  it("expone exactamente las 17 variables oficiales y soporta campos personalizados", () => {
    expect(CORE_TEMPLATE_VARIABLES).toHaveLength(17);

    const extended = buildAvailableVariables(
      [{ field_key: "cuenta_cliente", label: "Cuenta bancaria" }],
      [{ field_key: "numero_poliza", label: "N.º de póliza" }]
    );
    expect(extended).toHaveLength(19);
    expect(extended.some((v) => v.key === "cliente.campo.cuenta_cliente")).toBe(
      true
    );
    expect(extended.some((v) => v.key === "expediente.campo.numero_poliza")).toBe(
      true
    );
  });

  it("detecta variables existentes y avisa de variables mal escritas", () => {
    const text =
      "Cliente {{cliente.nombre_completo}}, autos {{expediente.numero_autos}}, error {{cliente.inexistente}}";
    expect(extractTemplateVariables(text)).toEqual([
      "cliente.nombre_completo",
      "expediente.numero_autos",
      "cliente.inexistente",
    ]);
    expect(findUnknownTemplateVariables(text)).toEqual(["cliente.inexistente"]);
  });

  it("rellena datos reales, marca faltantes con [COMPLETAR: …] e inserta extra antes de SUPLICO", () => {
    const partialMatter: Matter = { ...MOCK_MATTER, nig: "" };
    const tpl = `AL {{expediente.organo_judicial}}
Autos: {{expediente.numero_autos}} · NIG: {{expediente.nig}}
Cliente: {{cliente.nombre_completo}} ({{cliente.nif}}) · Póliza: {{expediente.campo.numero_poliza}}
Fecha: {{fecha.hoy_en_letra}}

Por lo expuesto,
SUPLICO AL JUZGADO que admita este escrito.`;

    const res = renderTemplateText(tpl, {
      matter: partialMatter,
      client: MOCK_CLIENT,
      profile: MOCK_PROFILE,
      matterCustomFields: [{ field_key: "numero_poliza", label: "N.º póliza" }],
      extraText: "Se aporta factura n.º 2026-01.",
      now: new Date(2026, 11, 26),
    });

    expect(res.renderedText).toContain("Juzgado de Primera Instancia n.º 4 de Sevilla");
    expect(res.renderedText).toContain("Elena Prieto Navarro");
    expect(res.renderedText).toContain("POL-9988");
    expect(res.renderedText).toContain("26 de diciembre de 2026");
    expect(res.renderedText).toContain("[COMPLETAR: NIG]");
    expect(res.missingCount).toBe(1);

    const extraPos = res.renderedText.indexOf("Se aporta factura n.º 2026-01.");
    const suplicoPos = res.renderedText.indexOf("SUPLICO AL JUZGADO");
    expect(extraPos).toBeGreaterThan(-1);
    expect(extraPos).toBeLessThan(suplicoPos);

    const segments = splitHighlightedPreview(res.renderedText);
    expect(segments.filter((s) => s.isMissing).map((s) => s.text)).toEqual([
      "[COMPLETAR: NIG]",
    ]);
  });

  it("prioriza las plantillas del despacho y sustituye la común duplicada", () => {
    const firmCopy: DocumentTemplate = {
      id: "tpl-firm-1",
      user_id: "u-1",
      name: "Personación (mi despacho)",
      template_type: "escrito_tramite",
      jurisdiction: "civil",
      description: "",
      source_kind: "text",
      content: "Texto propio {{cliente.nombre_completo}}",
      storage_path: "",
      original_filename: "",
      size_bytes: 0,
      variables: ["cliente.nombre_completo"],
      base_common_key: "personacion",
      archived_at: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    const list = buildSelectableTemplates([firmCopy]);
    expect(list[0].id).toBe("tpl-firm-1");
    expect(list[0].originLabel).toBe("del despacho");
    expect(list.some((t) => t.id === "common:personacion")).toBe(false);
    expect(list.length).toBe(COMMON_TEMPLATES.length);
  });

  it("formatea la fecha en español largo correctamente", () => {
    expect(formatDateInSpanishLong(new Date(2026, 0, 5))).toBe(
      "5 de enero de 2026"
    );
  });
});

describe("Plantillas y escritos — motor DOCX y membrete", () => {
  it("genera un .docx real legible por mammoth y con membrete aplicado", async () => {
    const buf = await buildDocxFromText({
      title: "Escrito de prueba",
      bodyText:
        "AL JUZGADO\n\nTexto del escrito con [COMPLETAR: Firma].\n\nSUPLICO AL JUZGADO.",
      firmProfile: MOCK_PROFILE,
    });

    const check = validateAndInspectDocx(buf, "escrito-prueba.docx");
    expect(check.ok).toBe(true);
    expect(check.extractedText).toContain("Texto del escrito");
    expect(check.extractedText).toContain("Morales Abogados");

    const mammothRes = await mammoth.extractRawText({ buffer: buf });
    expect(mammothRes.value).toContain("Texto del escrito");
    expect(mammothRes.value).toContain("[COMPLETAR: Firma]");
  });

  it("rechaza .docm, extensiones ajenas, archivos > 3,5 MB y .docx con macros VBA", () => {
    const fakeDocxWithMacros = buildZipArchive([
      {
        path: "[Content_Types].xml",
        data: Buffer.from(
          '<Types><Override PartName="/word/document.xml" ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/></Types>'
        ),
      },
      {
        path: "word/document.xml",
        data: Buffer.from("<w:document><w:body><w:p/></w:body></w:document>"),
      },
      {
        path: "word/vbaProject.bin",
        data: Buffer.from("FAKE_MACRO"),
      },
    ]);

    expect(validateAndInspectDocx(Buffer.from("x"), "modelo.docm").ok).toBe(
      false
    );
    expect(validateAndInspectDocx(Buffer.from("x"), "hoja.xlsx").ok).toBe(
      false
    );
    expect(
      validateAndInspectDocx(
        Buffer.alloc(MAX_TEMPLATE_DOCX_BYTES + 10),
        "grande.docx"
      ).ok
    ).toBe(false);

    const macroRes = validateAndInspectDocx(fakeDocxWithMacros, "trampa.docx");
    expect(macroRes.ok).toBe(false);
    expect(macroRes.error?.toLowerCase()).toContain("macros");
  });

  it("rellena variables divididas entre varios <w:t> en un .docx subido sin romper su diseño", () => {
    const splitRunDocXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:r><w:t xml:space="preserve">Cliente: </w:t></w:r>
      <w:r><w:t>{{</w:t></w:r>
      <w:r><w:t>cliente.nombre_completo</w:t></w:r>
      <w:r><w:t>}}</w:t></w:r>
      <w:r><w:t xml:space="preserve"> · Autos: {{expediente.numero_autos}}</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:t>SUPLICO AL JUZGADO que tenga por presentado este escrito.</w:t></w:r>
    </w:p>
  </w:body>
</w:document>`;

    const customWordTemplate = buildZipArchive([
      {
        path: "[Content_Types].xml",
        data: Buffer.from(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
        ),
      },
      {
        path: "word/document.xml",
        data: Buffer.from(splitRunDocXml, "utf-8"),
      },
    ]);

    const inspected = validateAndInspectDocx(customWordTemplate, "propio.docx");
    expect(inspected.ok).toBe(true);
    expect(inspected.variables).toEqual([
      "cliente.nombre_completo",
      "expediente.numero_autos",
    ]);

    const filled = fillDocxTemplate(customWordTemplate, {
      matter: MOCK_MATTER,
      client: MOCK_CLIENT,
      profile: MOCK_PROFILE,
      extraText: "Párrafo específico añadido.",
    });

    expect(filled.missingCount).toBe(0);
    expect(filled.extractedText).toContain("Cliente: Elena Prieto Navarro");
    expect(filled.extractedText).toContain("Autos: 312/2026");
    expect(filled.extractedText).toContain("Párrafo específico añadido.");
    expect(filled.extractedText.indexOf("Párrafo específico añadido.")).toBeLessThan(
      filled.extractedText.indexOf("SUPLICO AL JUZGADO")
    );
  });

  it("construye HTML imprimible con membrete y resaltado de [COMPLETAR]", () => {
    const html = buildLetterheadPrintHtml({
      title: "Personación",
      bodyText: "Cuerpo con [COMPLETAR: Juzgado]",
      dateLabel: "26/12/2026",
      firmProfile: MOCK_PROFILE,
    });
    expect(html).toContain("Morales Abogados");
    expect(html).toContain("Secreto profesional");
    expect(html).toContain("<mark");
    expect(html).toContain("[COMPLETAR: Juzgado]");
  });
});
