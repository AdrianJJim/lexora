import { describe, expect, it } from "vitest";
import { buildDocxFromText, extractTextFromWordXml, readZipEntries } from "@/lib/templates/docx";
import {
  extractDocumentPages,
  locateExcerptInPages,
  splitTextIntoPages,
} from "@/lib/review/extract-pages";
import { runDeterministicChecks } from "@/lib/review/deterministic-checks";
import {
  parseAndValidateAiReviewPayload,
  runStructuredAiReview,
  validateAndMergeReviewIssues,
} from "@/lib/review/ai-review";
import {
  buildRevisedDocxFromText,
  patchDocxCopyWithCorrections,
} from "@/lib/review/docx-patcher";
import {
  compareDocumentReviews,
  computeReviewStats,
  deriveOverallReviewStatus,
  PENDING_LEGAL_VERIFICATION_TAG,
} from "@/lib/review/schema";
import {
  canUserAccessMatterContext,
  type AuthorizedMatterContext,
} from "@/lib/review/context-loader";
import type { DocumentReviewIssue } from "@/types/database";

function makeBaseContext(
  overrides: Partial<AuthorizedMatterContext> = {}
): AuthorizedMatterContext {
  return {
    matterId: "11111111-1111-4111-8111-111111111111",
    referenceNumber: "2026/0042",
    title: "Reclamación de cantidad por incumplimiento contractual",
    jurisdiction: "civil",
    jurisdictionLabel: "Civil",
    court: "Juzgado de Primera Instancia nº 4 de Madrid",
    caseNumber: "412/2025",
    nig: "28079-42-1-2025-0012345",
    proceduralPhase: "Demanda",
    procedureType: "Juicio ordinario",
    clientPosition: "Demandante",
    claimAmount: 4500,
    openedAt: "2025-01-10",
    opposingParty: "Empresa ABC S.L.",
    opposingCounsel: "Carlos Martín Ruiz",
    procurator: "Elena Gómez Serrano",
    accessLevel: "despacho",
    client: {
      id: "22222222-2222-4222-8222-222222222222",
      fullName: "Inversiones Norte S.L.",
      clientType: "company",
      taxId: "B12345678",
      address: "Calle Mayor 12",
      city: "Madrid",
      email: "legal@inversionesnorte.example",
      phone: "600112233",
    },
    lawyer: {
      fullName: "Ana López Vega",
      firmName: "López & Asociados",
      barNumber: "89210",
      barAssociation: "ICAM",
      firmCity: "Madrid",
    },
    parties: [
      {
        role: "parte_contraria",
        roleLabel: "Parte contraria",
        fullName: "Empresa ABC S.L.",
        taxId: "B87654321",
      },
    ],
    currentInstance: {
      stageType: "primera_instancia",
      stageLabel: "Primera instancia",
      court: "Juzgado de Primera Instancia nº 4 de Madrid",
      caseNumber: "412/2025",
      startedAt: "2025-02-01",
    },
    relevantDates: [
      {
        label: "Apertura del expediente",
        date: "2025-01-10",
        source: "Ficha expediente 2026/0042",
      },
    ],
    recentActivities: [],
    aiMemory: {
      facts: "Contrato de prestación de servicios firmado el 10 de marzo de 2024 por 4.500 €.",
      strategy: "Reclamar el principal de 4.500 € más intereses legales.",
      instructions: "",
    },
    sourceDocuments: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        name: "01-Factura-impagada-marzo.pdf",
        category: "prueba",
        folder: "03. Pruebas",
        createdAt: "2025-01-12T10:00:00Z",
        extractedText:
          "Factura nº F-2024-09 de fecha 15 de abril de 2024 por importe total de 4.500 €.",
      },
      {
        id: "44444444-4444-4444-8444-444444444444",
        name: "02-Contrato-prestacion-servicios.pdf",
        category: "contrato",
        folder: "03. Pruebas",
        createdAt: "2025-01-11T10:00:00Z",
        extractedText:
          "En Madrid, a 10 de marzo de 2024. Contrato de prestación de servicios entre Inversiones Norte S.L. y Empresa ABC S.L.",
      },
    ],
    ...overrides,
  };
}

describe("Revisor inteligente de escritos — 14 criterios de aceptación", () => {
  // 1. Detección de nombres de partes diferentes a los registrados en el expediente
  it("1. detecta nombres de partes diferentes a los registrados en el expediente (S.L. vs S.A.)", () => {
    const text =
      "AL JUZGADO DE PRIMERA INSTANCIA Nº 4 DE MADRID\n\nProcedimiento Ordinario nº 412/2025\n\nSe interpone demanda contra Empresa ABC S.A., con CIF B87654321, por incumplimiento contractual.";
    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "completa",
      context: makeBaseContext(),
    });

    const partyIssue = issues.find(
      (i) =>
        i.category === "datos_identificativos" &&
        i.description.includes("Empresa ABC S.L.") &&
        i.description.includes("Empresa ABC S.A.")
    );
    expect(partyIssue).toBeDefined();
    expect(partyIssue?.severity).toBe("critico");
    expect(partyIssue?.excerpt).toContain("Empresa ABC S.A.");
    expect(partyIssue?.source_reference).toContain("2026/0042");
  });

  // 2. Detección de números de procedimiento inconsistentes
  it("2. detecta números de procedimiento inconsistentes con el expediente e internamente", () => {
    const text =
      "AL JUZGADO DE PRIMERA INSTANCIA Nº 4 DE MADRID\n\nAutos nº 421/2025\n\nHECHOS\nEn el presente procedimiento nº 499/2025 se acredita la deuda.";
    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "datos_coherencia",
      context: makeBaseContext(),
    });

    const caseMismatch = issues.find(
      (i) =>
        i.category === "datos_identificativos" &&
        i.description.includes("421/2025") &&
        i.description.includes("412/2025")
    );
    const internalConflict = issues.find(
      (i) =>
        i.category === "coherencia_contenido" &&
        i.title.toLowerCase().includes("números de procedimiento")
    );

    expect(caseMismatch).toBeDefined();
    expect(caseMismatch?.severity).toBe("critico");
    expect(internalConflict).toBeDefined();
  });

  // 3. Detección de diferencias entre cantidades económicas
  it("3. detecta diferencias entre cantidades económicas (Hechos vs Suplico, letra vs cifra y sumas)", () => {
    const text = `HECHOS
PRIMERO.— Que la demandada adeuda a mi mandante la cantidad de cuatro mil quinientos euros (4.900 €) en concepto de servicios prestados, reclamándose 4.500 € de principal.

Desglose de facturas:
- Factura 1: 2.000 €
- Factura 2: 2.500 €
Total reclamado: 4.800 €

SUPLICO AL JUZGADO
Que condene a la demandada al abono de 5.400 € más intereses y costas.`;

    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "completa",
      context: makeBaseContext(),
    });

    const hechosSuplico = issues.find(
      (i) =>
        i.category === "cantidades_economicas" &&
        i.title.includes("Hechos") &&
        i.title.includes("Suplico")
    );
    const wordsVsNum = issues.find(
      (i) =>
        i.category === "cantidades_economicas" &&
        i.title.toLowerCase().includes("letra y en cifra")
    );
    const sumErr = issues.find(
      (i) =>
        i.category === "cantidades_economicas" &&
        i.title.toLowerCase().includes("suma")
    );

    expect(hechosSuplico).toBeDefined();
    expect(hechosSuplico?.severity).toBe("critico");
    expect(wordsVsNum).toBeDefined();
    expect(sumErr).toBeDefined();
  });

  // 4. Detección de fechas contradictorias
  it("4. detecta fechas contradictorias frente a documentos fuente y fechas inexistentes sin declarar caducidad automática", () => {
    const text = `HECHOS
PRIMERO.— El contrato de prestación de servicios fue suscrito el 18 de marzo de 2024.
SEGUNDO.— Se remitió requerimiento previo el 30 de febrero de 2025.`;

    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "completa",
      context: makeBaseContext(),
    });

    const invalidDate = issues.find(
      (i) =>
        i.category === "cronologia_fechas" &&
        i.description.includes("30 de febrero de 2025")
    );
    const sourceDateConflict = issues.find(
      (i) =>
        i.category === "cronologia_fechas" &&
        i.description.includes("18 de marzo de 2024") &&
        i.description.includes("10 de marzo de 2024")
    );

    expect(invalidDate).toBeDefined();
    expect(sourceDateConflict).toBeDefined();
    expect(sourceDateConflict?.severity).toBe("advertencia");
    expect(sourceDateConflict?.source_reference).toContain(
      "02-Contrato-prestacion-servicios.pdf"
    );
  });

  // 5. Detección de referencias a anexos no localizados en los documentos seleccionados
  it("5. detecta referencias a anexos no localizados en los archivos seleccionados sin asumir que faltan del procedimiento", () => {
    const text = `HECHOS
Se acompaña como Documento nº 1 la factura impagada de marzo.
Se acompaña como Documento nº 3 el burofax certificado con acuse de recibo.`;

    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "anexos_documentacion",
      context: makeBaseContext(),
    });

    const missingDoc3 = issues.find(
      (i) =>
        i.category === "anexos_documentacion" &&
        i.title.includes("Documento n.º 3")
    );
    const gapDoc2 = issues.find(
      (i) =>
        i.category === "anexos_documentacion" &&
        i.title.toLowerCase().includes("salto en la numeración")
    );
    const doc1Missing = issues.find(
      (i) =>
        i.category === "anexos_documentacion" &&
        i.title.includes("Documento n.º 1")
    );

    expect(missingDoc3).toBeDefined();
    expect(missingDoc3?.severity).toBe("critico");
    expect(missingDoc3?.description.toLowerCase()).toContain(
      "no se ha localizado"
    );
    expect(missingDoc3?.description.toLowerCase()).toContain(
      "no implica necesariamente que falte en el procedimiento"
    );
    expect(gapDoc2).toBeDefined();
    // Documento nº 1 sí coincide con 01-Factura-impagada-marzo.pdf
    expect(doc1Missing).toBeUndefined();
  });

  // 6. Detección de campos pendientes de completar
  it("6. detecta campos pendientes de completar ([COMPLETAR], [NOMBRE], XXX, {{variable}})", () => {
    const text = `AL JUZGADO
Don [NOMBRE DEL PROCURADOR], en representación de [COMPLETAR: cliente], con DNI XXX y domicilio en {{direccion_cliente}}.`;

    const pages = splitTextIntoPages(text);
    const issues = runDeterministicChecks({
      pages,
      fullText: text,
      reviewType: "redaccion_ortografia",
      context: null,
    });

    const placeholders = issues.filter(
      (i) =>
        i.category === "redaccion_ortografia" &&
        i.title.startsWith("Campo pendiente de completar")
    );
    expect(placeholders.length).toBeGreaterThanOrEqual(4);
    expect(placeholders.every((p) => p.severity === "critico")).toBe(true);
  });

  // 7. Identificación correcta de fragmentos y páginas (+ filtro anti-alucinación)
  it("7. identifica correctamente fragmentos y páginas reales y descarta citas alucinadas de la IA", () => {
    const raw = `--- PÁGINA 1 ---
AL JUZGADO DE PRIMERA INSTANCIA Nº 4 DE MADRID
HECHOS
PRIMERO.— Se celebró contrato con fecha 10 de marzo de 2024.

--- PÁGINA 2 ---
FUNDAMENTOS DE DERECHO
Resulta de aplicación el art. 1124 del Código Civil.

--- PÁGINA 3 ---
SUPLICO AL JUZGADO
Que condene al pago de 5.400 € a la demandada.`;

    const pages = splitTextIntoPages(raw);
    expect(pages.length).toBe(3);

    const locP2 = locateExcerptInPages(
      "Resulta de aplicación el art. 1124 del Código Civil.",
      pages
    );
    expect(locP2.found).toBe(true);
    expect(locP2.page).toBe(2);
    expect(locP2.locationHint).toContain("Página 2");

    const locP3 = locateExcerptInPages("condene al pago de 5.400 €", pages);
    expect(locP3.found).toBe(true);
    expect(locP3.page).toBe(3);

    const { mergedIssues, droppedUnverifiedCount } = validateAndMergeReviewIssues({
      deterministicIssues: [],
      aiRawIssues: [
        {
          severity: "info",
          category: "referencias_juridicas",
          title: "Verificar vigencia art. 1124 CC",
          description: "Cita del artículo 1124 CC.",
          excerpt: "Resulta de aplicación el art. 1124 del Código Civil.",
          page: 1, // aunque la IA diga página 1, el validador corrige a página 2 real
          location_hint: "",
          detection_reason: "Cita normativa detectada.",
          source_reference: null,
          suggested_fix: "Comprobar redacción vigente en BOE.",
          proposed_correction: null,
          legal_verification_pending: true,
        },
        {
          severity: "critico",
          category: "coherencia_contenido",
          title: "Hallazgo inventado sin respaldo",
          description: "Este fragmento no existe en el escrito.",
          excerpt: "Cláusula novena inexistente sobre arrendamiento financiero.",
          page: 2,
          location_hint: "",
          detection_reason: "Alucinación simulada",
          source_reference: null,
          suggested_fix: "N/A",
          proposed_correction: null,
          legal_verification_pending: false,
        },
      ],
      pages,
      reviewType: "completa",
    });

    expect(droppedUnverifiedCount).toBe(1);
    expect(mergedIssues.length).toBe(1);
    expect(mergedIssues[0].page).toBe(2);
    expect(mergedIssues[0].description).toContain(PENDING_LEGAL_VERIFICATION_TAG);
  });

  // 8 y 9. Clasificación por gravedad + marcar como resueltas/descartadas
  it("8 y 9. clasifica por gravedad y actualiza estadísticas al marcar incidencias como resueltas o descartadas", () => {
    const sampleIssues: DocumentReviewIssue[] = [
      {
        id: "det-1",
        severity: "critico",
        category: "datos_identificativos",
        title: "Autos incorrectos",
        description: "Discrepancia en autos.",
        excerpt: "Autos 421/2025",
        page: 1,
        location_hint: "Página 1",
        detection_reason: "Contraste con ficha",
        source_reference: "Exp. 2026/0042",
        suggested_fix: "Corregir a 412/2025",
        status: "pendiente",
        engine: "determinista",
      },
      {
        id: "det-2",
        severity: "advertencia",
        category: "cronologia_fechas",
        title: "Fecha dudosa",
        description: "Contrastar fecha.",
        excerpt: "18 de marzo de 2024",
        page: 1,
        location_hint: "Página 1",
        detection_reason: "Contraste fuente",
        source_reference: "Contrato",
        suggested_fix: "Verificar",
        status: "revisada",
        engine: "determinista",
      },
      {
        id: "det-3",
        severity: "info",
        category: "redaccion_ortografia",
        title: "Palabra repetida",
        description: "de de",
        excerpt: "contrato de de servicios",
        page: 2,
        location_hint: "Página 2",
        detection_reason: "Duplicación",
        source_reference: null,
        suggested_fix: "Quitar repetición",
        status: "pendiente",
        engine: "determinista",
      },
    ];

    expect(deriveOverallReviewStatus(sampleIssues)).toBe("critico");
    const initialStats = computeReviewStats(sampleIssues);
    expect(initialStats).toEqual({
      total: 3,
      critical: 1,
      warning: 1,
      info: 1,
      pending: 2,
      reviewed: 1,
      resolved: 0,
      dismissed: 0,
    });

    // Marcar la crítica como resuelta y la advertencia como descartada
    const updated = sampleIssues.map((i) =>
      i.id === "det-1"
        ? { ...i, status: "resuelta" as const }
        : i.id === "det-2"
        ? { ...i, status: "descartada" as const }
        : i
    );
    const updatedStats = computeReviewStats(updated);
    expect(updatedStats.resolved).toBe(1);
    expect(updatedStats.dismissed).toBe(1);
    expect(deriveOverallReviewStatus(updated)).toBe("listo_con_reservas");
  });

  // 10. Generación de propuestas de corrección y copia DOCX sin alterar el original
  it("10. genera una copia DOCX corregida conservando el original completamente intacto", async () => {
    const originalBuffer = await buildDocxFromText({
      title: "Demanda original",
      bodyText:
        "AL JUZGADO DE PRIMERA INSTANCIA Nº 4\n\nDemanda frente a Empresa ABC S.A. reclamando 5.400 €.",
    });
    const originalSnapshotHex = originalBuffer.toString("hex");

    const patched = patchDocxCopyWithCorrections(originalBuffer, [
      {
        issueId: "det-1",
        originalExcerpt: "Empresa ABC S.A.",
        replacementText: "Empresa ABC S.L.",
      },
      {
        issueId: "det-2",
        originalExcerpt: "5.400 €",
        replacementText: "4.500 €",
      },
    ]);

    expect(patched.mode).toBe("ooxml_preserved");
    expect(patched.appliedCount).toBe(2);
    expect(patched.skippedIssueIds).toEqual([]);

    // Verificar que el buffer original NO fue mutado en absoluto
    expect(originalBuffer.toString("hex")).toBe(originalSnapshotHex);

    // Extraer texto de la copia revisada y comprobar los reemplazos
    const entries = readZipEntries(patched.buffer);
    const docXml = entries
      .find((e) => e.path === "word/document.xml")!
      .data.toString("utf-8");
    const revisedText = extractTextFromWordXml(docXml);
    expect(revisedText).toContain("Empresa ABC S.L.");
    expect(revisedText).toContain("4.500 €");
    expect(revisedText).not.toContain("Empresa ABC S.A.");

    // También probar generación DOCX desde texto (para originales PDF)
    const fromPdfCopy = await buildRevisedDocxFromText({
      title: "Escrito PDF revisado",
      originalText: "Se demanda a Empresa ABC S.A. por 5.400 €.",
      patches: [
        {
          issueId: "det-1",
          originalExcerpt: "Empresa ABC S.A.",
          replacementText: "Empresa ABC S.L.",
        },
      ],
    });
    expect(fromPdfCopy.mode).toBe("generated_from_text");
    expect(fromPdfCopy.appliedCount).toBe(1);
  });

  // 11. Conservación del historial y comparación entre versiones
  it("11. compara revisiones de distintas versiones detectando incidencias resueltas, persistentes y nuevas", () => {
    const v1: DocumentReviewIssue[] = [
      {
        id: "1",
        severity: "critico",
        category: "datos_identificativos",
        title: "Nombre incorrecto",
        description: "S.A. vs S.L.",
        excerpt: "Empresa ABC S.A.",
        page: 1,
        location_hint: "Página 1",
        detection_reason: "Contraste",
        source_reference: "Exp",
        suggested_fix: "Cambiar a S.L.",
        status: "pendiente",
        engine: "determinista",
      },
      {
        id: "2",
        severity: "advertencia",
        category: "anexos_documentacion",
        title: "Documento n.º 3 no localizado",
        description: "No localizado",
        excerpt: "Documento nº 3",
        page: 2,
        location_hint: "Página 2",
        detection_reason: "Contraste",
        source_reference: "Anexos",
        suggested_fix: "Adjuntar",
        status: "pendiente",
        engine: "determinista",
      },
    ];

    const v2: DocumentReviewIssue[] = [
      v1[1], // persiste
      {
        id: "3",
        severity: "info",
        category: "redaccion_ortografia",
        title: "Palabra repetida",
        description: "de de",
        excerpt: "contrato de de servicios",
        page: 1,
        location_hint: "Página 1",
        detection_reason: "Estilo",
        source_reference: null,
        suggested_fix: "Corregir",
        status: "pendiente",
        engine: "determinista",
      },
    ];

    const diff = compareDocumentReviews(v1, v2, "rev-v1", "rev-v2");
    expect(diff.resolvedCount).toBe(1);
    expect(diff.persistingCount).toBe(1);
    expect(diff.newCount).toBe(1);
    expect(diff.resolvedIssues[0].title).toBe("Nombre incorrecto");
    expect(diff.newIssues[0].title).toBe("Palabra repetida");
  });

  // 12. Respeto de permisos y aislamiento entre despachos
  it("12. bloquea el acceso a expedientes de otro despacho y respeta expedientes reservados", () => {
    const otherFirmCheck = canUserAccessMatterContext({
      matter: {
        user_id: "lawyer-a",
        access_level: "despacho",
        authorized_members: [],
      },
      actorUserId: "lawyer-b",
      actorName: "Otro Abogado",
      actorEmail: "otro@despacho.example",
    });
    expect(otherFirmCheck.allowed).toBe(false);

    const reservedDenied = canUserAccessMatterContext({
      matter: {
        user_id: "lawyer-a",
        access_level: "reservado",
        authorized_members: ["Socia Directora"],
      },
      actorUserId: "lawyer-a",
      actorName: "Abogado Junior",
      actorEmail: "junior@despacho.example",
    });
    expect(reservedDenied.allowed).toBe(false);

    const reservedAllowed = canUserAccessMatterContext({
      matter: {
        user_id: "lawyer-a",
        access_level: "reservado",
        authorized_members: ["Socia Directora", "Ana López Vega"],
      },
      actorUserId: "lawyer-a",
      actorName: "Ana López Vega",
      actorEmail: "ana@despacho.example",
    });
    expect(reservedAllowed.allowed).toBe(true);
  });

  // 13. Gestión correcta de DOCX, PDF y documentos escaneados (OCR fallback)
  it("13. extrae correctamente DOCX, rechaza formatos no admitidos y usa OCR en PDF escaneados", async () => {
    const docxBuf = await buildDocxFromText({
      title: "Escrito de trámite",
      bodyText:
        "AL JUZGADO DE PRIMERA INSTANCIA Nº 4\n\nSe solicita la unión de los documentos adjuntos.",
    });
    const docxExtracted = await extractDocumentPages({
      buffer: docxBuf,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      fileName: "escrito-tramite.docx",
    });
    expect(docxExtracted.format).toBe("docx");
    expect(docxExtracted.ocrUsed).toBe(false);
    expect(docxExtracted.fullText).toContain("Se solicita la unión");

    // PDF escaneado sin texto embebido -> dispara ocrRunner reutilizando el flujo OCR
    let ocrCalled = false;
    const scannedPdfExtracted = await extractDocumentPages({
      buffer: Buffer.from("%PDF-1.4 scanned binary without text layer"),
      mimeType: "application/pdf",
      fileName: "demanda-escaneada.pdf",
      ocrRunner: async () => {
        ocrCalled = true;
        return "--- PÁGINA 1 ---\nDemanda escaneada página uno.\n--- PÁGINA 2 ---\nSuplico en página dos.";
      },
    });
    expect(ocrCalled).toBe(true);
    expect(scannedPdfExtracted.format).toBe("pdf");
    expect(scannedPdfExtracted.ocrUsed).toBe(true);
    expect(scannedPdfExtracted.pageCount).toBe(2);

    // Formato no compatible (.xlsx) debe rechazarse claramente
    await expect(
      extractDocumentPages({
        buffer: Buffer.from("fake"),
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileName: "calculos.xlsx",
      })
    ).rejects.toThrow(/Formato no compatible/);
  });

  // 14. Gestión de errores y respuestas incompletas del modelo
  it("14. falla explícitamente ante respuestas incompletas, JSON truncado o errores del modelo sin emitir revisión parcial", async () => {
    expect(() => parseAndValidateAiReviewPayload("")).toThrow(/vacía|incompleta/i);
    expect(() =>
      parseAndValidateAiReviewPayload('{"summary": "Texto truncado", "issues": [{')
    ).toThrow(/incompleta|mal formada/i);
    expect(() =>
      parseAndValidateAiReviewPayload(
        JSON.stringify({ summary: "ok", issues: [{ severity: "invalida" }] })
      )
    ).toThrow(/validación de esquema/i);

    const pages = splitTextIntoPages(
      "AL JUZGADO\nEscrito completo de prueba para validar errores del proveedor."
    );

    await expect(
      runStructuredAiReview({
        documentName: "escrito.docx",
        pages,
        reviewType: "completa",
        context: null,
        deterministicIssues: [],
        anonymize: true,
        locale: "es",
        aiRunner: async () => ({ text: '{"summary":"incompleto', model: "test" }),
      })
    ).rejects.toThrow(/incompleta|mal formada/i);

    await expect(
      runStructuredAiReview({
        documentName: "escrito.docx",
        pages,
        reviewType: "completa",
        context: null,
        deterministicIssues: [],
        anonymize: true,
        locale: "es",
        aiRunner: async () => {
          throw new Error("503 Service Unavailable");
        },
      })
    ).rejects.toThrow();
  });
});
