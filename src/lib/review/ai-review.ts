import { Type } from "@google/genai";
import type {
  DocumentReviewCategory,
  DocumentReviewIssue,
  DocumentReviewType,
} from "@/types/database";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import {
  createPiiSession,
  type KnownEntity,
  type PrivacyReport,
} from "@/lib/ai/anonymizer";
import {
  aiCorrectionResponseSchema,
  aiReviewResponseSchema,
  PENDING_LEGAL_VERIFICATION_TAG,
  REVIEW_TYPE_META,
} from "@/lib/review/schema";
import {
  locateExcerptInPages,
  type ExtractedDocumentPage,
} from "@/lib/review/extract-pages";
import type { AuthorizedMatterContext } from "@/lib/review/context-loader";
import { getAiLanguageDirective, type AppLocale } from "@/lib/i18n/locale";

export interface AiReviewExecutionResult {
  summary: string;
  issues: DocumentReviewIssue[];
  modelUsed: string;
  privacyReport: PrivacyReport;
  droppedUnverifiedCount: number;
}

function extractJsonString(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  if (cleaned.startsWith("{") && cleaned.endsWith("}")) {
    return cleaned;
  }
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) {
    return cleaned.slice(first, last + 1);
  }
  return cleaned;
}

function buildKnownEntities(
  context: AuthorizedMatterContext | null
): KnownEntity[] {
  if (!context) return [];
  const entities: KnownEntity[] = [];
  if (context.client?.fullName) {
    entities.push({ role: "CLIENTE", value: context.client.fullName });
  }
  if (context.opposingParty) {
    entities.push({ role: "CONTRARIO", value: context.opposingParty });
  }
  if (context.opposingCounsel) {
    entities.push({ role: "LETRADO", value: context.opposingCounsel });
  }
  if (context.procurator) {
    entities.push({ role: "PROCURADOR", value: context.procurator });
  }
  if (context.lawyer?.fullName) {
    entities.push({ role: "ABOGADO", value: context.lawyer.fullName });
  }
  if (context.lawyer?.firmName) {
    entities.push({ role: "DESPACHO", value: context.lawyer.firmName });
  }
  for (const p of context.parties) {
    if (!p.fullName) continue;
    const role: KnownEntity["role"] =
      p.role === "parte_contraria"
        ? "CONTRARIO"
        : p.role === "abogado_contrario"
        ? "LETRADO"
        : p.role === "procurador"
        ? "PROCURADOR"
        : "CLIENTE";
    entities.push({ role, value: p.fullName });
  }
  return entities;
}

function buildCompactContextPayload(
  context: AuthorizedMatterContext | null,
  anonymizeFn: (text: string) => string
): Record<string, unknown> | null {
  if (!context) return null;
  return {
    expediente: {
      referencia: context.referenceNumber,
      titulo: anonymizeFn(context.title),
      jurisdiccion: context.jurisdictionLabel,
      juzgado: context.court,
      numero_procedimiento: context.caseNumber,
      nig: context.nig,
      fase_procesal: context.proceduralPhase,
      tipo_procedimiento: context.procedureType,
      posicion_cliente: context.clientPosition,
      cuantia_eur: context.claimAmount,
      fecha_apertura: context.openedAt,
    },
    cliente: context.client
      ? {
          nombre: anonymizeFn(context.client.fullName),
          nif_cif: anonymizeFn(context.client.taxId),
          ciudad: context.client.city,
        }
      : null,
    abogado_y_procurador: {
      abogado: context.lawyer ? anonymizeFn(context.lawyer.fullName) : "",
      colegiado: context.lawyer?.barNumber ?? "",
      despacho: context.lawyer ? anonymizeFn(context.lawyer.firmName) : "",
      ciudad_despacho: context.lawyer?.firmCity ?? "",
      procurador: anonymizeFn(context.procurator),
      abogado_contrario: anonymizeFn(context.opposingCounsel),
    },
    parte_contraria_principal: anonymizeFn(context.opposingParty),
    partes_registradas: context.parties.map((p) => ({
      rol: p.roleLabel,
      nombre: anonymizeFn(p.fullName),
      nif_cif: p.taxId ? anonymizeFn(p.taxId) : "",
      referencia: p.externalReference ?? "",
    })),
    instancia_actual: context.currentInstance,
    fechas_relevantes: context.relevantDates.slice(0, 12).map((d) => ({
      etiqueta: anonymizeFn(d.label),
      fecha: d.date,
      fuente: d.source,
    })),
    actuaciones_recientes: context.recentActivities.slice(0, 8).map((a) => ({
      fecha: a.date,
      tipo: a.type,
      titulo: anonymizeFn(a.title),
      detalle: anonymizeFn(a.body.slice(0, 260)),
    })),
    memoria_ia: {
      hechos: anonymizeFn(context.aiMemory.facts.slice(0, 2000)),
      estrategia: anonymizeFn(context.aiMemory.strategy.slice(0, 1000)),
      instrucciones: anonymizeFn(context.aiMemory.instructions.slice(0, 800)),
    },
    documentos_fuente_seleccionados: context.sourceDocuments.map((d) => ({
      nombre: anonymizeFn(d.name),
      categoria: d.category,
      carpeta: d.folder,
      extracto: anonymizeFn(d.extractedText.slice(0, 3200)),
    })),
  };
}

/**
 * Parsea y valida estrictamente la salida JSON del modelo con Zod.
 * Lanza error explícito si la respuesta está vacía, truncada o no cumple el esquema.
 */
export function parseAndValidateAiReviewPayload(rawText: string) {
  const jsonStr = extractJsonString(rawText);
  if (!jsonStr) {
    throw new Error(
      "El modelo de IA devolvió una respuesta vacía o incompleta. No se puede emitir una revisión fiable."
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonStr);
  } catch {
    throw new Error(
      "La respuesta estructurada de la IA llegó incompleta o mal formada. Reintenta el análisis."
    );
  }

  const validated = aiReviewResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error(
      "La respuesta de la IA no superó la validación de esquema estructurado. Reintenta el análisis."
    );
  }

  return validated.data;
}

const SEVERITY_ORDER = { critico: 0, advertencia: 1, info: 2 } as const;

function issueSimilarityKey(issue: DocumentReviewIssue): string {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${issue.category}::${issue.page}::${norm(issue.excerpt).slice(0, 48)}`;
}

/**
 * Verifica que cada incidencia generada por IA esté respaldada por un fragmento
 * real existente en el documento, calcula su página real y la fusiona sin duplicados
 * con las comprobaciones deterministas.
 */
export function validateAndMergeReviewIssues(params: {
  deterministicIssues: DocumentReviewIssue[];
  aiRawIssues: Array<
    ReturnType<typeof parseAndValidateAiReviewPayload>["issues"][number]
  >;
  pages: ExtractedDocumentPage[];
  reviewType: DocumentReviewType;
}): {
  mergedIssues: DocumentReviewIssue[];
  droppedUnverifiedCount: number;
} {
  const allowedCategories = new Set<DocumentReviewCategory>(
    REVIEW_TYPE_META[params.reviewType].categories
  );

  const merged: DocumentReviewIssue[] = [...params.deterministicIssues];
  const existingKeys = new Set(merged.map(issueSimilarityKey));
  let droppedUnverifiedCount = 0;
  let aiSeq = 0;

  for (const raw of params.aiRawIssues) {
    if (!allowedCategories.has(raw.category)) continue;

    // Anti-alucinación: todo fragmento debe existir realmente en el documento
    const location = locateExcerptInPages(raw.excerpt, params.pages);
    if (!location.found) {
      droppedUnverifiedCount++;
      continue;
    }

    const isLegalRef = raw.category === "referencias_juridicas";
    const description =
      isLegalRef &&
      !raw.description
        .toLowerCase()
        .includes("pendiente de verificación jurídica")
        ? `${raw.description.trim()} (${PENDING_LEGAL_VERIFICATION_TAG}).`
        : raw.description.trim();

    aiSeq++;
    const candidate: DocumentReviewIssue = {
      id: `ai-${aiSeq}`,
      severity: raw.severity,
      category: raw.category,
      title: raw.title.trim(),
      description,
      excerpt: location.matchedExcerpt,
      page: location.page,
      location_hint: raw.location_hint?.trim()
        ? `Página ${location.page} · ${raw.location_hint.trim()}`
        : location.locationHint,
      detection_reason: raw.detection_reason.trim(),
      source_reference:
        raw.source_reference?.trim() ||
        (isLegalRef ? PENDING_LEGAL_VERIFICATION_TAG : null),
      suggested_fix: raw.suggested_fix.trim(),
      status: "pendiente",
      proposed_correction: raw.proposed_correction?.trim() || null,
      accepted_correction: null,
      engine: "ia",
      legal_verification_pending:
        Boolean(raw.legal_verification_pending) || isLegalRef,
    };

    const simKey = issueSimilarityKey(candidate);
    if (existingKeys.has(simKey)) continue;
    existingKeys.add(simKey);
    merged.push(candidate);
  }

  merged.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.page !== b.page) return a.page - b.page;
    return a.id.localeCompare(b.id);
  });

  return { mergedIssues: merged, droppedUnverifiedCount };
}

export type AiTextRunner = (params: {
  systemInstruction: string;
  userPrompt: string;
}) => Promise<{ text: string; model: string }>;

async function defaultAiReviewRunner(params: {
  systemInstruction: string;
  userPrompt: string;
}): Promise<{ text: string; model: string }> {
  const ai = getGeminiClient();
  const { response, model } = await generateContentWithFallback(ai, {
    contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          issues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: { type: Type.STRING },
                category: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                excerpt: { type: Type.STRING },
                page: { type: Type.INTEGER },
                location_hint: { type: Type.STRING },
                detection_reason: { type: Type.STRING },
                source_reference: { type: Type.STRING, nullable: true },
                suggested_fix: { type: Type.STRING },
                proposed_correction: { type: Type.STRING, nullable: true },
                legal_verification_pending: { type: Type.BOOLEAN },
              },
              required: [
                "severity",
                "category",
                "title",
                "description",
                "excerpt",
                "detection_reason",
                "suggested_fix",
              ],
            },
          },
        },
        required: ["summary", "issues"],
      },
    },
  });

  const text = response.text?.trim() ?? "";
  if (!text) {
    throw new Error(
      "El proveedor de IA devolvió una respuesta vacía durante la revisión."
    );
  }
  return { text, model };
}

/**
 * Ejecuta el análisis jurídico estructurado con IA, aplicando escudo PII reversible,
 * validación estricta por Zod y verificación real de fragmentos contra el documento.
 */
export async function runStructuredAiReview(params: {
  documentName: string;
  pages: ExtractedDocumentPage[];
  reviewType: DocumentReviewType;
  context: AuthorizedMatterContext | null;
  deterministicIssues: DocumentReviewIssue[];
  anonymize: boolean;
  locale: AppLocale;
  aiRunner?: AiTextRunner;
}): Promise<AiReviewExecutionResult> {
  if (!params.aiRunner && !isAiConfigured()) {
    throw new Error(
      "Falta configurar GEMINI_API_KEY en el servidor para completar la revisión inteligente con IA."
    );
  }

  const knownEntities = params.anonymize
    ? buildKnownEntities(params.context)
    : [];
  const pii = createPiiSession(knownEntities);
  const maybeAnonymize = (s: string) =>
    params.anonymize ? pii.anonymize(s) : s;

  const allowedCategories = REVIEW_TYPE_META[params.reviewType].categories;

  // Preparar documento paginado (límite seguro para latencia y ventana de contexto)
  const paginatedDocument = params.pages
    .map(
      (p) =>
        `=== PÁGINA ${p.pageNumber} ===\n${maybeAnonymize(p.text.slice(0, 14_000))}`
    )
    .join("\n\n")
    .slice(0, 58_000);

  const contextPayload = buildCompactContextPayload(
    params.context,
    maybeAnonymize
  );

  const deterministicSummary = params.deterministicIssues.map((i) => ({
    category: i.category,
    severity: i.severity,
    title: maybeAnonymize(i.title),
    page: i.page,
  }));

  const systemInstruction = `Eres el Revisor Inteligente de Escritos de Lexora, un especialista en revisión documental jurídica para abogados.
${getAiLanguageDirective(params.locale)}

REGLAS OBLIGATORIAS DE RIGOR Y SEGURIDAD:
1. Analiza exclusivamente el documento entregado y, cuando exista, el contexto autorizado del expediente. NO inventes documentos, citas, páginas, artículos, sentencias ni datos.
2. Cada incidencia DEBE incluir un "excerpt" LITERAL y EXACTO copiado tal cual del texto del documento (entre 15 y 220 caracteres). Si no puedes citar un fragmento real del texto, NO generes la incidencia.
3. Si aparecen marcadores de privacidad entre corchetes como [CLIENTE_1], [CONTRARIO_1], [NIF_1], [EMAIL_1], [TELEFONO_1] o [IBAN_1], consérvalos EXACTAMENTE con sus corchetes sin modificarlos.
4. No presentes una discrepancia como error confirmado cuando sea una diferencia que requiere verificación profesional: preséntala como incidencia a revisar citando ambos valores y su fuente.
5. Nunca declares automáticamente caducidad, prescripción o validez procesal de un plazo.
6. Para anexos no encontrados entre los documentos seleccionados, indica que «no se ha localizado entre los archivos utilizados para la revisión», nunca que falta del procedimiento.
7. Para referencias jurídicas (leyes, artículos, sentencias), nunca afirmes que una norma o sentencia está vigente sin fuente oficial; marca legal_verification_pending: true e incluye «${PENDING_LEGAL_VERIFICATION_TAG}».
8. Limítate estrictamente a estas categorías permitidas para el tipo de revisión "${params.reviewType}": ${allowedCategories.join(", ")}.
9. Niveles de gravedad permitidos: "critico", "advertencia", "info".
10. No repitas incidencias ya listadas en "hallazgos_deterministas_previos" salvo que aportes un matiz claramente distinto y adicional.
11. Devuelve EXCLUSIVAMENTE JSON válido acorde al esquema.`;

  const userPrompt = JSON.stringify(
    {
      documento: {
        nombre: maybeAnonymize(params.documentName),
        tipo_revision: params.reviewType,
        total_paginas: params.pages.length,
        contenido_por_paginas: paginatedDocument,
      },
      contexto_autorizado_expediente: contextPayload,
      hallazgos_deterministas_previos: deterministicSummary,
    },
    null,
    2
  );

  const runner = params.aiRunner ?? defaultAiReviewRunner;
  let rawOutput: { text: string; model: string };
  try {
    rawOutput = await runner({ systemInstruction, userPrompt });
  } catch (err) {
    throw new Error(mapAiError(err));
  }

  const validatedRaw = parseAndValidateAiReviewPayload(rawOutput.text);
  const rehydrated = params.anonymize
    ? pii.rehydrateDeep(validatedRaw)
    : validatedRaw;

  const { mergedIssues, droppedUnverifiedCount } = validateAndMergeReviewIssues(
    {
      deterministicIssues: params.deterministicIssues,
      aiRawIssues: rehydrated.issues,
      pages: params.pages,
      reviewType: params.reviewType,
    }
  );

  const privacyReport: PrivacyReport = params.anonymize
    ? pii.report()
    : {
        enabled: false,
        mode: "unprotected",
        protectedCount: 0,
        categories: { names: 0, taxIds: 0, emails: 0, phones: 0, ibans: 0 },
        summary: "Pseudonimización PII desactivada manualmente para esta revisión.",
      };

  return {
    summary: rehydrated.summary,
    issues: mergedIssues,
    modelUsed: rawOutput.model,
    privacyReport,
    droppedUnverifiedCount,
  };
}

/**
 * Genera una propuesta de corrección EXCLUSIVAMENTE para el fragmento afectado
 * por una incidencia («Corregir con Lexor IA»), sin modificar jamás el documento original.
 */
export async function generateIssueCorrectionWithAi(params: {
  issue: DocumentReviewIssue;
  surroundingContext: string;
  matterContext: AuthorizedMatterContext | null;
  anonymize: boolean;
  locale: AppLocale;
  aiRunner?: AiTextRunner;
}): Promise<{
  proposedText: string;
  rationale: string;
  cautionNote: string;
  modelUsed: string;
}> {
  if (!params.aiRunner && !isAiConfigured()) {
    throw new Error(
      "Falta configurar GEMINI_API_KEY en el servidor para generar correcciones asistidas."
    );
  }

  const pii = createPiiSession(
    params.anonymize ? buildKnownEntities(params.matterContext) : []
  );
  const maybeAnon = (s: string) => (params.anonymize ? pii.anonymize(s) : s);

  const systemInstruction = `Eres Lexor IA ayudando a un abogado a corregir EXCLUSIVAMENTE un fragmento concreto de un escrito jurídico.
${getAiLanguageDirective(params.locale)}
Reglas:
- Devuelve una propuesta de sustitución precisa y formal únicamente para el fragmento afectado ("proposed_text"), manteniendo el tono procesal del escrito.
- Conserva intactos los marcadores [CLIENTE_1], [CONTRARIO_1], [NIF_1], etc. si aparecen.
- No inventes hechos, fechas, artículos ni importes que no figuren en la incidencia o en el contexto autorizado.
- Si falta un dato que solo el abogado conoce, deja un marcador claro [VERIFICAR: ...] en lugar de inventarlo.
- Devuelve EXCLUSIVAMENTE JSON válido con: { "proposed_text": "...", "rationale": "...", "caution_note": "..." }.`;

  const userPrompt = JSON.stringify(
    {
      incidencia: {
        categoria: params.issue.category,
        gravedad: params.issue.severity,
        titulo: maybeAnon(params.issue.title),
        descripcion: maybeAnon(params.issue.description),
        fragmento_original: maybeAnon(params.issue.excerpt),
        motivo: maybeAnon(params.issue.detection_reason),
        fuente_contraste: params.issue.source_reference
          ? maybeAnon(params.issue.source_reference)
          : null,
        accion_recomendada: maybeAnon(params.issue.suggested_fix),
      },
      contexto_cercano_documento: maybeAnon(
        params.surroundingContext.slice(0, 2500)
      ),
      datos_expediente: buildCompactContextPayload(
        params.matterContext,
        maybeAnon
      ),
    },
    null,
    2
  );

  const runner =
    params.aiRunner ??
    (async ({ systemInstruction: si, userPrompt: up }) => {
      const ai = getGeminiClient();
      const { response, model } = await generateContentWithFallback(ai, {
        contents: [{ role: "user", parts: [{ text: up }] }],
        config: {
          systemInstruction: si,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              proposed_text: { type: Type.STRING },
              rationale: { type: Type.STRING },
              caution_note: { type: Type.STRING },
            },
            required: ["proposed_text", "rationale"],
          },
        },
      });
      return { text: response.text?.trim() ?? "", model };
    });

  let res: { text: string; model: string };
  try {
    res = await runner({ systemInstruction, userPrompt });
  } catch (err) {
    throw new Error(mapAiError(err));
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(extractJsonString(res.text));
  } catch {
    throw new Error("No se pudo interpretar la propuesta de corrección de la IA.");
  }

  const validated = aiCorrectionResponseSchema.safeParse(parsedRaw);
  if (!validated.success) {
    throw new Error(
      "La propuesta de corrección generada por la IA no es válida."
    );
  }

  const rehydrated = params.anonymize
    ? pii.rehydrateDeep(validated.data)
    : validated.data;

  return {
    proposedText: rehydrated.proposed_text,
    rationale: rehydrated.rationale,
    cautionNote:
      rehydrated.caution_note ||
      "Propuesta orientativa: revisa y valida el texto antes de incorporarlo al escrito definitivo.",
    modelUsed: res.model,
  };
}
