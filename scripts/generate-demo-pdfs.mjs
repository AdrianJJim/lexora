/**
 * Generador local (sin dependencias externas) de documentos PDF 100% ficticios
 * para pruebas de Lexora: extracción de texto con unpdf, Ctrl+K, visor y Análisis IA.
 *
 * Uso: node scripts/generate-demo-pdfs.mjs
 */
import fs from "node:fs";
import path from "node:path";

const OUT_DIR = path.resolve(
  process.cwd(),
  "supabase/seeds/documentos-ficticios"
);

/**
 * Codifica texto UTF-8 en bytes WinAnsi (Latin-1 para español: áéíóúüñÁÉÍÓÚÜÑºª¿¡)
 * y escapa paréntesis y barras invertidas para literales PDF.
 */
function toPdfLiteral(text) {
  const normalized = text
    .replace(/\u20AC/g, "EUR")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-");

  const out = ["("];
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code === 0x28 || code === 0x29 || code === 0x5c) {
      out.push("\\" + normalized[i]);
    } else if (code >= 0x20 && code <= 0x7e) {
      out.push(normalized[i]);
    } else if (code >= 0xa0 && code <= 0xff) {
      out.push("\\" + code.toString(8).padStart(3, "0"));
    } else {
      out.push(" ");
    }
  }
  out.push(")");
  return out.join("");
}

function buildPdfBuffer({ title, lines }) {
  // Construir stream de contenido PDF en A4 (595 x 842 pt)
  const ops = [];
  let y = 785;
  const leftMargin = 54;

  for (const item of lines) {
    if (item.spacer) {
      y -= item.spacer;
      continue;
    }
    const font = item.bold ? "/F2" : "/F1";
    const size = item.size ?? 10.5;
    const lineHeight = item.leading ?? Math.round(size * 1.45);
    ops.push("BT");
    ops.push(`${font} ${size} Tf`);
    ops.push(`1 0 0 1 ${leftMargin} ${y} Tm`);
    ops.push(`${toPdfLiteral(item.text)} Tj`);
    ops.push("ET");
    y -= lineHeight;
    if (y < 54) break;
  }

  const contentStream = ops.join("\n");
  const contentByteLen = Buffer.byteLength(contentStream, "latin1");

  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n",
    `6 0 obj\n<< /Length ${contentByteLen} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    `7 0 obj\n<< /Title ${toPdfLiteral(title)} /Creator (Lexora Demo Generator) >>\nendobj\n`,
  ];

  const chunks = ["%PDF-1.4\n%\xE2\xE3\xCF\xD3\n"];
  const offsets = [0];
  let currentOffset = Buffer.byteLength(chunks[0], "latin1");

  for (const obj of objects) {
    offsets.push(currentOffset);
    chunks.push(obj);
    currentOffset += Buffer.byteLength(obj, "latin1");
  }

  const xrefStart = currentOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");
  for (let i = 1; i < offsets.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  return Buffer.from(chunks.join(""), "latin1");
}

const DEMO_DOCS = [
  {
    filename: "01-Decreto-Admision-Desahucio-2026-0011.pdf",
    title: "Decreto de Admisión - Expediente 2026/0011",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "JUZGADO DE PRIMERA INSTANCIA N.º 6 DE SEVILLA", size: 13, bold: true },
      { text: "Procedimiento: Juicio Verbal de Desahucio por Falta de Pago 418/2026", size: 10.5, bold: true },
      { text: "NIG: 4109142120260004182  |  Referencia despacho: 2026/0011", size: 10 },
      { spacer: 12 },
      { text: "DECRETO DE ADMISIÓN A TRÁMITE", size: 12, bold: true },
      { spacer: 6 },
      { text: "En Sevilla, a 15 de diciembre de 2026.", size: 10.5 },
      { spacer: 8 },
      { text: "PARTE DEMANDANTE: INMOBILIARIA TRIANA NORTE S.L. (CIF B90114588)", size: 10.5, bold: true },
      { text: "Procuradora: Dña. Carmen Ortiz Luna  |  Letrado: D. Pedro Navarro", size: 10 },
      { text: "PARTE DEMANDADA: HOSTELERÍA SOL DEL SUR S.L.", size: 10.5, bold: true },
      { spacer: 10 },
      { text: "ANTECEDENTES DE HECHO", size: 11, bold: true },
      { text: "ÚNICO.- Por la representación procesal de Inmobiliaria Triana Norte S.L. se presentó", size: 10 },
      { text: "demanda de juicio verbal de desahucio y reclamación acumulada de rentas por importe", size: 10 },
      { text: "de 14.750,00 EUR correspondientes a cinco mensualidades del local sito en C/ Betis.", size: 10 },
      { spacer: 10 },
      { text: "PARTE DISPOSITIVA — ACUERDO:", size: 11, bold: true },
      { text: "1. Admitir a trámite la demanda presentada frente a Hostelería Sol del Sur S.L.", size: 10 },
      { text: "2. Requerir a la parte demandada para que en el plazo de DIEZ (10) DÍAS HÁBILES", size: 10, bold: true },
      { text: "   desaloje el inmueble, pague o enerve la acción, o formule oposición (art. 438.5 LEC).", size: 10 },
      { text: "3. Se señala como fecha orientativa de vista el 22 de enero de 2027 a las 10:30 horas,", size: 10 },
      { text: "   y de lanzamiento eventual el 18 de febrero de 2027 si no hubiera oposición.", size: 10 },
      { text: "4. Plazo para que la parte actora aporte apoderamiento apud acta electrónico: 5 días", size: 10 },
      { text: "   hábiles desde la notificación de la presente resolución (art. 231 LEC).", size: 10 },
      { spacer: 14 },
      { text: "Lo acuerda y firma el/la Letrado/a de la Administración de Justicia. Doy fe.", size: 10 },
    ],
  },
  {
    filename: "02-Carta-Despido-Disciplinario-2026-0012.pdf",
    title: "Carta de Despido Disciplinario - Expediente 2026/0012",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "LOGÍSTICA COSTA DEL SOL S.A.", size: 13, bold: true },
      { text: "Departamento de Recursos Humanos  |  Málaga", size: 10 },
      { spacer: 12 },
      { text: "NOTIFICACIÓN DE DESPIDO DISCIPLINARIO", size: 12, bold: true },
      { spacer: 6 },
      { text: "En Málaga, a 10 de diciembre de 2026.", size: 10.5 },
      { text: "Trabajador destinatario: D. Martín Herrera Campos (DNI 75410988Z)", size: 10.5, bold: true },
      { text: "Categoría profesional: Jefe de Turno Logístico  |  Antigüedad: 14/03/2019", size: 10 },
      { spacer: 10 },
      { text: "Muy Sr. nuestro:", size: 10.5 },
      { spacer: 6 },
      { text: "Por medio de la presente le comunicamos la decisión de la empresa de extinguir", size: 10 },
      { text: "su contrato de trabajo mediante despido disciplinario con efectos desde hoy, día", size: 10 },
      { text: "10 de diciembre de 2026, al amparo del artículo 54.2.e) del Estatuto de los", size: 10 },
      { text: "Trabajadores por supuesta disminución continuada y voluntaria del rendimiento.", size: 10 },
      { spacer: 8 },
      { text: "HECHOS IMPUTADOS POR LA EMPRESA:", size: 10.5, bold: true },
      { text: "- Retraso en el cierre de expediciones del turno de tarde durante noviembre de 2026.", size: 10 },
      { text: "- No consta expediente sancionador previo ni amonestación escrita anterior.", size: 10 },
      { spacer: 10 },
      { text: "LIQUIDACIÓN Y ACCIONES LEGALES (EXPEDIENTE 2026/0012):", size: 10.5, bold: true },
      { text: "Se pone a su disposición el saldo y finiquito por importe neto de 2.410,00 EUR.", size: 10 },
      { text: "Nota procesal importante: el trabajador dispone de un plazo de caducidad de", size: 10 },
      { text: "VEINTE (20) DÍAS HÁBILES (art. 59.3 ET y art. 103 LRJS) desde el 10/12/2026 para", size: 10, bold: true },
      { text: "presentar papeleta de conciliación ante el CMAC y demanda ante el Juzgado de lo Social.", size: 10 },
    ],
  },
  {
    filename: "03-Contrato-Suministro-Industrial-2026-0013.pdf",
    title: "Contrato de Suministro Industrial - Expediente 2026/0013",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "CONTRATO MERCANTIL DE SUMINISTRO INDUSTRIAL", size: 13, bold: true },
      { text: "Referencia vinculada: Expediente 2026/0013  |  Juzgado de lo Mercantil n.º 1", size: 10 },
      { spacer: 12 },
      { text: "En Dos Hermanas (Sevilla), a 2 de septiembre de 2026.", size: 10.5 },
      { spacer: 8 },
      { text: "REUNIDOS:", size: 11, bold: true },
      { text: "1. TALLERES GUADALQUIVIR S.L. (CIF B41982307), cliente comprador, representada por", size: 10 },
      { text: "   D. Javier Morales (Pol. Ind. La Isla, Nave 14, Dos Hermanas).", size: 10 },
      { text: "2. COMPONENTES METÁLICOS IBÉRICOS S.L., parte proveedora obligada al suministro.", size: 10 },
      { spacer: 10 },
      { text: "CLÁUSULAS PRINCIPALES:", size: 11, bold: true },
      { text: "PRIMERA.- Objeto: Suministro de 400 piezas mecanizadas serie GM-90 conforme a plano.", size: 10 },
      { text: "SEGUNDA.- Plazo de entrega y subsanación: Las entregas deberán realizarse antes del", size: 10 },
      { text: "   15 de octubre de 2026. Ante defectos técnicos, la proveedora dispondrá de un plazo", size: 10 },
      { text: "   improrrogable de QUINCE (15) DÍAS NATURALES tras el requerimiento para reponer el lote.", size: 10, bold: true },
      { text: "TERCERA.- Cláusula penal y daños: El incumplimiento o parada de línea de montaje", size: 10 },
      { text: "   devengará indemnización por daños emergentes y lucro cesante cuantificada en", size: 10 },
      { text: "   4.266,66 EUR por día de paralización (38.400,00 EUR por 9 días acreditados).", size: 10 },
      { text: "CUARTA.- Fuero: Juzgados y Tribunales de Sevilla capital.", size: 10 },
      { spacer: 12 },
      { text: "Nota de seguimiento: Contestación a la demanda en juicio ordinario (20 días hábiles).", size: 10 },
    ],
  },
  {
    filename: "04-Acuerdo-Transaccional-Humedades-2026-0015.pdf",
    title: "Acuerdo Transaccional Extrajudicial - Expediente 2026/0015",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "ACUERDO TRANSACCIONAL EXTRAJUDICIAL (ART. 1809 CC)", size: 13, bold: true },
      { text: "Referencia vinculada: Expediente 2026/0015  |  Asunto cerrado con acuerdo", size: 10 },
      { spacer: 12 },
      { text: "En Sevilla, a 4 de diciembre de 2026.", size: 10.5 },
      { spacer: 8 },
      { text: "PARTES INTERVINIENTES:", size: 11, bold: true },
      { text: "- Dña. Alba Serrano Domínguez (DNI 28945112A), propietaria reclamante.", size: 10 },
      { text: "- PROMOTORA RESIDENCIAL ALCORES S.L., promotora constructora responsable.", size: 10 },
      { spacer: 10 },
      { text: "ACUERDOS ALCANZADOS:", size: 11, bold: true },
      { text: "1. La promotora reconoce las filtraciones y humedades en terraza detectadas a los", size: 10 },
      { text: "   cuatro meses de la compraventa según informe técnico pericial aportado.", size: 10 },
      { text: "2. Ejecución de obras: Promotora Residencial Alcores S.L. asumirá íntegramente", size: 10 },
      { text: "   los trabajos de impermeabilización de la terraza y reposición de solería antes del", size: 10 },
      { text: "   15 de enero de 2027, otorgando garantía adicional de 5 años sobre la reparación.", size: 10 },
      { text: "3. Reembolso de gastos: La promotora abona en este acto 1.150,00 EUR por el informe", size: 10 },
      { text: "   pericial de arquitecto técnico contratado por Dña. Alba Serrano Domínguez.", size: 10 },
      { spacer: 10 },
      { text: "Firmado de conformidad por ambas partes en duplicado ejemplar.", size: 10 },
    ],
  },
  {
    filename: "05-Decreto-Admision-Fianza-Adrian.pdf",
    title: "Decreto de Admisión - Reclamación de Fianza (Adrián Jiménez Morales)",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "JUZGADO DE PRIMERA INSTANCIA N.º 9 DE SEVILLA", size: 13, bold: true },
      { text: "Procedimiento: Juicio Verbal 612/2026  |  NIG: 4109142120260009124", size: 10.5, bold: true },
      { spacer: 12 },
      { text: "DECRETO DE ADMISIÓN A TRÁMITE Y SEÑALAMIENTO", size: 12, bold: true },
      { spacer: 6 },
      { text: "En Sevilla, a 18 de diciembre de 2026.", size: 10.5 },
      { spacer: 8 },
      { text: "PARTE DEMANDANTE: D. ADRIÁN JIMÉNEZ MORALES (DNI 53418926T)", size: 10.5, bold: true },
      { text: "Procuradora: Dña. Beatriz Delgado Reina  |  Letrado: D. Pedro Martínez", size: 10 },
      { text: "PARTE DEMANDADA: ARRENDAMIENTOS NERVIÓN SUR S.L. (CIF B91472837)", size: 10.5, bold: true },
      { spacer: 10 },
      { text: "ANTECEDENTES Y CUANTÍA RECLAMADA:", size: 11, bold: true },
      { text: "Se admite la demanda de juicio verbal en reclamación de 4.650,00 EUR en concepto de", size: 10 },
      { text: "devolución de fianza legal (1.900 EUR), depósito adicional (950 EUR) y reparación", size: 10 },
      { text: "urgente abonada por el arrendatario (1.800 EUR) en la vivienda de C/ Luis Montoto 86.", size: 10 },
      { spacer: 10 },
      { text: "PARTE DISPOSITIVA — ACUERDO:", size: 11, bold: true },
      { text: "1. Dar traslado de la demanda a la parte demandada para contestación en DIEZ (10) DÍAS", size: 10, bold: true },
      { text: "   HÁBILES (art. 438.1 LEC).", size: 10, bold: true },
      { text: "2. Se concede a las partes plazo de CINCO (5) DÍAS HÁBILES previos a la vista para", size: 10 },
      { text: "   proponer la citación judicial de testigos y peritos (art. 440.1 LEC).", size: 10 },
      { spacer: 14 },
      { text: "Lo acuerda y firma el/la Letrado/a de la Administración de Justicia. Doy fe.", size: 10 },
    ],
  },
  {
    filename: "06-Citacion-CMAC-Conciliacion-Adrian.pdf",
    title: "Citación CMAC Sevilla - Reclamación Salarial (Adrián Jiménez Morales)",
    lines: [
      { text: "DOCUMENTO FICTICIO DE PRUEBA (LEXORA CRM)", size: 9, bold: true },
      { spacer: 8 },
      { text: "CENTRO DE MEDIACIÓN, ARBITRAJE Y CONCILIACIÓN (CMAC) DE SEVILLA", size: 12, bold: true },
      { text: "Expediente CMAC: 4410/2026  |  Jurisdicción Social", size: 10.5, bold: true },
      { spacer: 12 },
      { text: "CÉDULA DE CITACIÓN PARA ACTO DE CONCILIACIÓN PREVIA", size: 12, bold: true },
      { spacer: 6 },
      { text: "En Sevilla, a 22 de diciembre de 2026.", size: 10.5 },
      { spacer: 8 },
      { text: "SOLICITANTE: D. ADRIÁN JIMÉNEZ MORALES (DNI 53418926T)", size: 10.5, bold: true },
      { text: "EMPRESA RECLAMADA: LOGÍSTICA ANDALUZA EXPRESS S.L. (CIF B41839267)", size: 10.5, bold: true },
      { spacer: 10 },
      { text: "OBJETO DE LA PAPELETA DE CONCILIACIÓN:", size: 11, bold: true },
      { text: "Reclamación de cantidad por 168 horas extraordinarias no abonadas y diferencias de", size: 10 },
      { text: "convenio colectivo de los últimos doce meses por importe total de 3.820,00 EUR,", size: 10 },
      { text: "más el 10 % de interés anual por mora salarial (art. 29.3 Estatuto de los Trabajadores).", size: 10 },
      { spacer: 10 },
      { text: "CONVOCATORIA:", size: 11, bold: true },
      { text: "Se cita a las partes a las 10:15 horas en la sede del CMAC de Sevilla (C/ Santo Tomás).", size: 10, bold: true },
      { text: "Deberán comparecer provistas de DNI/NIF original y documentación acreditativa de", size: 10 },
      { text: "nóminas y registro diario de jornada.", size: 10 },
    ],
  },
];

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const doc of DEMO_DOCS) {
  const outPath = path.join(OUT_DIR, doc.filename);
  const buf = buildPdfBuffer(doc);
  fs.writeFileSync(outPath, buf);
  console.log(`[OK] Generado ${doc.filename} (${buf.length} bytes)`);
}
