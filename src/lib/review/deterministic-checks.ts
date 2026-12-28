import type {
  DocumentReviewCategory,
  DocumentReviewIssue,
  DocumentReviewSeverity,
  DocumentReviewType,
} from "@/types/database";
import {
  PENDING_LEGAL_VERIFICATION_TAG,
  REVIEW_TYPE_META,
} from "@/lib/review/schema";
import {
  locateExcerptInPages,
  type ExtractedDocumentPage,
} from "@/lib/review/extract-pages";
import type { AuthorizedMatterContext } from "@/lib/review/context-loader";

export interface DeterministicReviewInput {
  pages: ExtractedDocumentPage[];
  fullText: string;
  reviewType: DocumentReviewType;
  context: AuthorizedMatterContext | null;
}

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractContextExcerpt(
  text: string,
  matchStart: number,
  matchLen: number,
  radius = 60
): string {
  const start = Math.max(0, matchStart - radius);
  const end = Math.min(text.length, matchStart + matchLen + radius);
  return text.slice(start, end).replace(/\s+/g, " ").trim();
}

function makeIssueFactory(pages: ExtractedDocumentPage[]) {
  let seq = 0;
  const seenKeys = new Set<string>();
  const issues: DocumentReviewIssue[] = [];

  function push(params: {
    dedupeKey?: string;
    severity: DocumentReviewSeverity;
    category: DocumentReviewCategory;
    title: string;
    description: string;
    excerpt: string;
    detection_reason: string;
    source_reference: string | null;
    suggested_fix: string;
    proposed_correction?: string | null;
    legal_verification_pending?: boolean;
  }) {
    const key =
      params.dedupeKey ??
      `${params.category}::${normalizeText(params.title)}::${normalizeText(
        params.excerpt
      ).slice(0, 50)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);

    const loc = locateExcerptInPages(params.excerpt, pages);
    seq += 1;
    issues.push({
      id: `det-${seq}`,
      severity: params.severity,
      category: params.category,
      title: params.title,
      description: params.description,
      excerpt: loc.found ? loc.matchedExcerpt : params.excerpt.trim(),
      page: loc.page,
      location_hint: loc.locationHint,
      detection_reason: params.detection_reason,
      source_reference: params.source_reference,
      suggested_fix: params.suggested_fix,
      status: "pendiente",
      proposed_correction: params.proposed_correction ?? null,
      accepted_correction: null,
      engine: "determinista",
      legal_verification_pending: Boolean(params.legal_verification_pending),
    });
  }

  return { issues, push };
}

// ============================================================================
// A. DATOS IDENTIFICATIVOS (partes, NIF/CIF, autos, NIG, juzgado, colegiado)
// ============================================================================

const CORP_FORM_SUFFIX_REGEX =
  /,?\s+(S\.?\s*L\.?\s*U\.?|S\.?\s*L\.?\s*P\.?|S\.?\s*L\.?|S\.?\s*A\.?\s*U\.?|S\.?\s*A\.?|S\.?\s*C\.?|S\.?\s*Coop\.?)\b/i;

function normalizeCorpSuffix(raw: string): string {
  return raw.replace(/[\s.,]+/g, "").toUpperCase();
}

function stripCorpSuffix(name: string): { root: string; suffix: string } {
  const m = CORP_FORM_SUFFIX_REGEX.exec(name);
  if (!m) return { root: name.trim(), suffix: "" };
  const root = name.slice(0, m.index).trim();
  return { root, suffix: normalizeCorpSuffix(m[1]) };
}

function checkPartyNameDiscrepancies(
  fullText: string,
  context: AuthorizedMatterContext,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const expectedParties: Array<{
    name: string;
    role: string;
    source: string;
  }> = [];

  if (context.client?.fullName) {
    expectedParties.push({
      name: context.client.fullName,
      role: "Cliente",
      source: `Ficha de cliente (${context.client.fullName})`,
    });
  }
  if (context.opposingParty) {
    expectedParties.push({
      name: context.opposingParty,
      role: "Parte contraria",
      source: `Ficha de expediente ${context.referenceNumber} (parte contraria)`,
    });
  }
  if (context.procurator) {
    expectedParties.push({
      name: context.procurator,
      role: "Procurador",
      source: `Ficha de expediente ${context.referenceNumber} (procurador)`,
    });
  }
  if (context.opposingCounsel) {
    expectedParties.push({
      name: context.opposingCounsel,
      role: "Abogado contrario",
      source: `Ficha de expediente ${context.referenceNumber} (letrado contrario)`,
    });
  }
  for (const party of context.parties) {
    if (
      party.fullName &&
      !expectedParties.some(
        (ep) => normalizeText(ep.name) === normalizeText(party.fullName)
      )
    ) {
      expectedParties.push({
        name: party.fullName,
        role: party.roleLabel,
        source: `Partes del expediente ${context.referenceNumber} (${party.roleLabel})`,
      });
    }
  }

  for (const expected of expectedParties) {
    const cleanExpected = expected.name.trim();
    if (cleanExpected.length < 4) continue;

    // 1. Discrepancia en forma societaria (ej. "Empresa ABC S.L." en Lexora vs "Empresa ABC S.A." en el escrito)
    const { root, suffix } = stripCorpSuffix(cleanExpected);
    if (root.length >= 4 && suffix) {
      const rootRe = new RegExp(
        `${escapeRegExp(root)}[,\\s]+(S\\.?\\s*L\\.?\\s*U\\.?|S\\.?\\s*L\\.?\\s*P\\.?|S\\.?\\s*L\\.?|S\\.?\\s*A\\.?\\s*U\\.?|S\\.?\\s*A\\.?|S\\.?\\s*C\\.?|S\\.?\\s*Coop\\.?)`,
        "gi"
      );
      let m: RegExpExecArray | null;
      while ((m = rootRe.exec(fullText)) !== null) {
        const foundFull = m[0].trim();
        const foundSuffix = normalizeCorpSuffix(m[1]);
        if (foundSuffix !== suffix) {
          push({
            dedupeKey: `party-corp::${normalizeText(root)}::${foundSuffix}`,
            severity: "critico",
            category: "datos_identificativos",
            title: `Posible discrepancia en la denominación de ${expected.role.toLowerCase()}`,
            description: `En el expediente figura «${cleanExpected}», pero en el escrito aparece «${foundFull}» (diferencia en la forma societaria: ${foundSuffix} frente a ${suffix}).`,
            excerpt: extractContextExcerpt(fullText, m.index, m[0].length, 55),
            detection_reason: `Contraste directo entre la denominación registrada en Lexora («${cleanExpected}») y la mención localizada en el documento («${foundFull}»).`,
            source_reference: expected.source,
            suggested_fix: `Verificar la escritura o poderes y unificar la denominación a «${cleanExpected}» si corresponde.`,
            proposed_correction: foundFull.replace(m[0], cleanExpected),
          });
        }
      }
    }

    // 2. Personas físicas: nombre + primer apellido coinciden, pero segundo apellido difiere
    const tokens = cleanExpected.split(/\s+/).filter((t) => t.length >= 2);
    if (!suffix && tokens.length >= 3) {
      const prefixTokens = tokens.slice(0, 2).join("\\s+");
      const expectedLast = tokens[2];
      const personRe = new RegExp(
        `\\b(${prefixTokens})\\s+([A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]{2,})\\b`,
        "g"
      );
      let pm: RegExpExecArray | null;
      while ((pm = personRe.exec(fullText)) !== null) {
        const foundLast = pm[2];
        if (
          normalizeText(foundLast) !== normalizeText(expectedLast) &&
          !/^(con|del|por|para|ante|que|como|contra|vecino|mayor|titular)$/i.test(
            foundLast
          )
        ) {
          const foundName = pm[0].trim();
          push({
            dedupeKey: `party-person::${normalizeText(cleanExpected)}::${normalizeText(foundName)}`,
            severity: "critico",
            category: "datos_identificativos",
            title: `Posible discrepancia en el nombre de ${expected.role.toLowerCase()}`,
            description: `En Lexora consta «${cleanExpected}», mientras que en el escrito aparece «${foundName}». Conviene comprobar cuál es la identidad exacta.`,
            excerpt: extractContextExcerpt(fullText, pm.index, pm[0].length, 55),
            detection_reason: `Coincidencia parcial del nombre de ${expected.role.toLowerCase()} con diferencia en el segundo apellido.`,
            source_reference: expected.source,
            suggested_fix: `Confirmar el nombre completo en el DNI/poder y corregir «${foundName}» por «${cleanExpected}» si procede.`,
            proposed_correction: cleanExpected,
          });
        }
      }
    }
  }
}

function checkTaxIds(
  fullText: string,
  context: AuthorizedMatterContext,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const knownTaxIds: Array<{ value: string; owner: string; source: string }> =
    [];

  if (context.client?.taxId) {
    knownTaxIds.push({
      value: context.client.taxId.replace(/[\s-]+/g, "").toUpperCase(),
      owner: context.client.fullName,
      source: `Ficha de cliente (${context.client.fullName})`,
    });
  }
  for (const p of context.parties) {
    if (p.taxId) {
      knownTaxIds.push({
        value: p.taxId.replace(/[\s-]+/g, "").toUpperCase(),
        owner: p.fullName,
        source: `Parte del expediente (${p.roleLabel}: ${p.fullName})`,
      });
    }
  }

  if (knownTaxIds.length === 0) return;

  const taxIdRe =
    /\b(?:DNI|NIF|NIE|CIF|N\.I\.F\.|C\.I\.F\.|D\.N\.I\.)[\s:nº°.]*([XYZ]-?\d{7}-?[A-Z]|\d{8}-?[A-Z]|[ABCDEFGHJNPQRSUVW]-?\d{7}-?[0-9A-J])\b/gi;

  let m: RegExpExecArray | null;
  while ((m = taxIdRe.exec(fullText)) !== null) {
    const foundClean = m[1].replace(/[\s-]+/g, "").toUpperCase();
    const surrounding = fullText.slice(
      Math.max(0, m.index - 120),
      Math.min(fullText.length, m.index + m[0].length + 80)
    );
    const normSurrounding = normalizeText(surrounding);

    for (const known of knownTaxIds) {
      if (known.value === foundClean) continue;
      const ownerWords = normalizeText(known.owner)
        .split(" ")
        .filter((w) => w.length >= 4);
      const mentionsOwner =
        ownerWords.length > 0 &&
        ownerWords.slice(0, 2).every((w) => normSurrounding.includes(w));

      if (mentionsOwner) {
        push({
          dedupeKey: `taxid::${known.value}::${foundClean}`,
          severity: "critico",
          category: "datos_identificativos",
          title: `Posible discrepancia en DNI/NIE/CIF de ${known.owner}`,
          description: `El escrito atribuye a ${known.owner} el identificador «${m[1]}», pero en Lexora figura «${known.value}».`,
          excerpt: extractContextExcerpt(fullText, m.index, m[0].length, 65),
          detection_reason: `Diferencia entre el identificador fiscal del escrito («${foundClean}») y el registrado en Lexora («${known.value}»).`,
          source_reference: known.source,
          suggested_fix: `Verificar el DNI/NIE/CIF en la documentación identificativa y sustituir «${m[1]}» por «${known.value}» si corresponde.`,
          proposed_correction: known.value,
        });
      }
    }
  }
}

function checkCaseNumberAndCourt(
  fullText: string,
  context: AuthorizedMatterContext | null,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const caseRegex =
    /\b(?:autos|procedimiento(?:\s+ordinario|\s+verbal|\s+monitorio|\s+ejecutivo|\s+abreviado)?|juicio(?:\s+ordinario|\s+verbal)?|diligencias\s+previas|expediente\s+judicial|n[úu]m\.?\s*de\s*autos|rollo(?:\s+de\s+apelaci[óo]n)?)\s*(?:n\.?º|n[úu]m\.?|nº|#|:)?\s*(\d{1,6}\s*\/\s*\d{2,4})\b/gi;

  const foundCases: Array<{
    normalized: string;
    raw: string;
    index: number;
    length: number;
  }> = [];

  let m: RegExpExecArray | null;
  while ((m = caseRegex.exec(fullText)) !== null) {
    const rawNum = m[1].replace(/\s+/g, "");
    foundCases.push({
      normalized: rawNum,
      raw: m[0],
      index: m.index,
      length: m[0].length,
    });
  }

  // 1. Contraste con número de procedimiento del expediente / instancia actual
  const expectedCase = (
    context?.currentInstance?.caseNumber ||
    context?.caseNumber ||
    ""
  ).replace(/\s+/g, "");

  if (context && expectedCase) {
    const expectedDigitsMatch = /(\d{1,6}\/\d{2,4})/.exec(expectedCase);
    const expectedNum = expectedDigitsMatch
      ? expectedDigitsMatch[1]
      : expectedCase;

    for (const found of foundCases) {
      if (found.normalized !== expectedNum) {
        push({
          dedupeKey: `case-num::${expectedNum}::${found.normalized}`,
          severity: "critico",
          category: "datos_identificativos",
          title: `Número de procedimiento distinto al registrado en el expediente`,
          description: `En el escrito figura «${found.normalized}» (${found.raw}), mientras que en el expediente ${context.referenceNumber} consta «${expectedCase}».`,
          excerpt: extractContextExcerpt(
            fullText,
            found.index,
            found.length,
            55
          ),
          detection_reason: `Discrepancia entre el número de procedimiento detectado en el escrito («${found.normalized}») y el registrado en Lexora («${expectedCase}»).`,
          source_reference: context.currentInstance?.caseNumber
            ? `Instancia actual (${context.currentInstance.stageLabel}) · Exp. ${context.referenceNumber}`
            : `Ficha de expediente ${context.referenceNumber} (n.º de autos)`,
          suggested_fix: `Confirmar la carátula o decreto de admisión y actualizar el número de procedimiento a «${expectedCase}» si corresponde.`,
          proposed_correction: found.raw.replace(found.normalized, expectedNum),
        });
      }
    }
  }

  // 2. Coherencia interna: más de un número de procedimiento distinto dentro del mismo escrito
  const distinctCases = Array.from(new Set(foundCases.map((c) => c.normalized)));
  if (distinctCases.length > 1) {
    const second = foundCases.find((c) => c.normalized !== distinctCases[0])!;
    push({
      dedupeKey: `internal-case::${distinctCases.sort().join("|")}`,
      severity: "critico",
      category: "coherencia_contenido",
      title: "Referencias a números de procedimiento distintos dentro del mismo escrito",
      description: `El documento cita distintos números de procedimiento (${distinctCases.join(" y ")}). Conviene verificar si se refiere a otro asunto relacionado o si existe un error de transcripción.`,
      excerpt: extractContextExcerpt(
        fullText,
        second.index,
        second.length,
        65
      ),
      detection_reason: `Se han detectado ${distinctCases.length} números de procedimiento diferentes a lo largo del documento.`,
      source_reference: expectedCase
        ? `Expediente ${context?.referenceNumber}: ${expectedCase}`
        : "Contraste interno del propio documento",
      suggested_fix:
        "Comprobar que todas las menciones al número de autos correspondan al procedimiento correcto o aclarar si se cita un asunto conexo.",
    });
  }

  // 3. Juzgado nº X en el expediente vs Juzgado nº Y en el escrito
  const expectedCourt = context?.currentInstance?.court || context?.court || "";
  if (context && expectedCourt) {
    const expCourtNumMatch = /(?:n\.?º|n[úu]m\.?|nº|número)\s*(\d{1,3})\b/i.exec(
      expectedCourt
    );
    if (expCourtNumMatch) {
      const expNum = expCourtNumMatch[1];
      const courtRe =
        /juzgado\s+(?:de\s+[\w\sáéíóúüñ]{3,40}?)\s*(?:n\.?º|n[úu]m\.?|nº|número)\s*(\d{1,3})\b/gi;
      let cm: RegExpExecArray | null;
      while ((cm = courtRe.exec(fullText)) !== null) {
        if (cm[1] !== expNum) {
          push({
            dedupeKey: `court-num::${expNum}::${cm[1]}`,
            severity: "critico",
            category: "datos_identificativos",
            title: "Número de juzgado diferente al registrado en el expediente",
            description: `El escrito menciona «${cm[0]}» (n.º ${cm[1]}), pero en Lexora el órgano registrado es «${expectedCourt}» (n.º ${expNum}).`,
            excerpt: extractContextExcerpt(fullText, cm.index, cm[0].length, 55),
            detection_reason: `Número de juzgado distinto entre el escrito (${cm[1]}) y la ficha del expediente (${expNum}).`,
            source_reference: `Ficha de expediente ${context.referenceNumber} (órgano judicial)`,
            suggested_fix: `Verificar el juzgado competente en la resolución de reparto y corregir a «${expectedCourt}» si procede.`,
            proposed_correction: expectedCourt,
          });
        }
      }
    }
  }

  // 4. NIG si está registrado en Lexora
  if (context?.nig && context.nig.trim().length >= 8) {
    const expectedNig = context.nig.replace(/[\s-]+/g, "").toUpperCase();
    const nigRe = /\bN\.?I\.?G\.?[\s:nº°.]*([0-9A-Z-]{10,28})\b/gi;
    let nm: RegExpExecArray | null;
    while ((nm = nigRe.exec(fullText)) !== null) {
      const foundNig = nm[1].replace(/[\s-]+/g, "").toUpperCase();
      if (foundNig !== expectedNig) {
        push({
          dedupeKey: `nig::${expectedNig}::${foundNig}`,
          severity: "advertencia",
          category: "datos_identificativos",
          title: "NIG diferente al registrado en el expediente",
          description: `El escrito indica el NIG «${nm[1]}», mientras que en el expediente figura «${context.nig}».`,
          excerpt: extractContextExcerpt(fullText, nm.index, nm[0].length, 55),
          detection_reason: "Contraste entre el NIG del documento y la ficha del expediente.",
          source_reference: `Ficha de expediente ${context.referenceNumber} (NIG)`,
          suggested_fix: `Comprobar el NIG oficial y actualizar a «${context.nig}» si corresponde.`,
          proposed_correction: context.nig,
        });
      }
    }
  }
}

// ============================================================================
// B. COHERENCIA INTERNA DEL CONTENIDO (formas societarias internas)
// ============================================================================

function checkInternalPartyConsistency(
  fullText: string,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const entityRe =
    /\b([A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9&.-]{2,}(?:\s+[A-ZÁÉÍÓÚÜÑ][A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9&.-]{1,}){0,4})[,\s]+(S\.?\s*L\.?\s*U\.?|S\.?\s*L\.?\s*P\.?|S\.?\s*L\.?|S\.?\s*A\.?\s*U\.?|S\.?\s*A\.?|S\.?\s*C\.?)\b/g;

  const map = new Map<
    string,
    Array<{ full: string; suffix: string; index: number; len: number }>
  >();

  let m: RegExpExecArray | null;
  while ((m = entityRe.exec(fullText)) !== null) {
    const root = normalizeText(m[1]);
    if (root.length < 4) continue;
    const suffix = normalizeCorpSuffix(m[2]);
    const list = map.get(root) ?? [];
    list.push({ full: m[0].trim(), suffix, index: m.index, len: m[0].length });
    map.set(root, list);
  }

  for (const [root, occurrences] of map.entries()) {
    const suffixes = Array.from(new Set(occurrences.map((o) => o.suffix)));
    if (suffixes.length > 1) {
      const first = occurrences[0];
      const second = occurrences.find((o) => o.suffix !== first.suffix)!;
      push({
        dedupeKey: `internal-corp::${root}::${suffixes.sort().join("|")}`,
        severity: "advertencia",
        category: "coherencia_contenido",
        title: "Inconsistencia interna en la forma societaria de una misma parte",
        description: `Una misma entidad aparece escrita de formas distintas dentro del escrito: «${first.full}» y «${second.full}».`,
        excerpt: extractContextExcerpt(fullText, second.index, second.len, 60),
        detection_reason: `Se detectaron ${suffixes.length} formas societarias diferentes (${suffixes.join(", ")}) para la misma denominación dentro del documento.`,
        source_reference: `Mención previa en el propio escrito: «${first.full}»`,
        suggested_fix: `Unificar todas las menciones con la forma societaria exacta que conste en la documentación registral.`,
      });
    }
  }
}

// ============================================================================
// C. CRONOLOGÍA Y FECHAS
// ============================================================================

interface ExtractedDateMention {
  iso: string;
  year: number;
  month: number;
  day: number;
  raw: string;
  index: number;
  length: number;
  contextSnippet: string;
  isValidCalendarDate: boolean;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function formatIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function extractDatesFromText(text: string): ExtractedDateMention[] {
  const results: ExtractedDateMention[] = [];

  // 1. Formato español largo: "15 de marzo de 2025"
  const longRe =
    /\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = longRe.exec(text)) !== null) {
    const day = Number(m[1]);
    const month = SPANISH_MONTHS[m[2].toLowerCase()] ?? 0;
    const year = Number(m[3]);
    results.push({
      iso: formatIso(year, month, day),
      year,
      month,
      day,
      raw: m[0],
      index: m.index,
      length: m[0].length,
      contextSnippet: extractContextExcerpt(text, m.index, m[0].length, 70),
      isValidCalendarDate: isValidCalendarDate(year, month, day),
    });
  }

  // 2. Formato numérico DD/MM/YYYY o DD-MM-YYYY
  const numericRe = /\b(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})\b/g;
  while ((m = numericRe.exec(text)) !== null) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (year < 1900 || year > 2100) continue;
    results.push({
      iso: formatIso(year, month, day),
      year,
      month,
      day,
      raw: m[0],
      index: m.index,
      length: m[0].length,
      contextSnippet: extractContextExcerpt(text, m.index, m[0].length, 70),
      isValidCalendarDate: isValidCalendarDate(year, month, day),
    });
  }

  return results.sort((a, b) => a.index - b.index);
}

const DATE_TOPIC_KEYWORDS = [
  "contrato",
  "factura",
  "despido",
  "demanda",
  "sentencia",
  "decreto",
  "auto",
  "notificacion",
  "burofax",
  "requerimiento",
  "escritura",
  "acuerdo",
];

function checkDatesAndChronology(
  fullText: string,
  context: AuthorizedMatterContext | null,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const docDates = extractDatesFromText(fullText);

  // 1. Fechas imposibles en calendario (ej. 30 de febrero de 2025)
  for (const dm of docDates) {
    if (!dm.isValidCalendarDate) {
      push({
        dedupeKey: `invalid-date::${dm.raw}::${dm.index}`,
        severity: "critico",
        category: "cronologia_fechas",
        title: `Fecha inexistente en el calendario («${dm.raw}»)`,
        description: `La fecha «${dm.raw}» no corresponde a un día válido del calendario.`,
        excerpt: dm.contextSnippet,
        detection_reason: `Validación de calendario sobre la fecha literal «${dm.raw}».`,
        source_reference: "Calendario gregoriano",
        suggested_fix:
          "Verificar la fecha exacta en el documento original y corregir el día o mes.",
      });
    }
  }

  // 2. Fechas contradictorias dentro del escrito para un mismo hito/documento (ej. "contrato de 10/03/2024" vs "contrato de 18/03/2024")
  const validDates = docDates.filter((d) => d.isValidCalendarDate);
  const topicDateMap = new Map<string, ExtractedDateMention[]>();
  for (const dm of validDates) {
    const normCtx = normalizeText(dm.contextSnippet);
    for (const kw of DATE_TOPIC_KEYWORDS) {
      if (normCtx.includes(kw)) {
        const list = topicDateMap.get(kw) ?? [];
        list.push(dm);
        topicDateMap.set(kw, list);
      }
    }
  }

  for (const [kw, list] of topicDateMap.entries()) {
    const uniqueIsos = Array.from(new Set(list.map((d) => d.iso)));
    if (uniqueIsos.length === 2 && list.length >= 2) {
      // Comprobar si la diferencia es pequeña (error típico de día/mes/año en el mismo documento citado)
      const first = list[0];
      const second = list.find((d) => d.iso !== first.iso)!;
      const diffDays = Math.abs(
        (Date.parse(first.iso) - Date.parse(second.iso)) / 86_400_000
      );
      if (diffDays > 0 && diffDays <= 45) {
        push({
          dedupeKey: `internal-date-conflict::${kw}::${uniqueIsos.sort().join("|")}`,
          severity: "advertencia",
          category: "cronologia_fechas",
          title: `Fechas diferentes asociadas al mismo concepto («${kw}»)`,
          description: `El escrito asocia dos fechas distintas al concepto «${kw}»: «${first.raw}» (${first.iso}) y «${second.raw}» (${second.iso}). Conviene comprobar si se trata de documentos distintos o de una discrepancia de fecha.`,
          excerpt: second.contextSnippet,
          detection_reason: `Se localizaron dos fechas próximas distintas vinculadas a «${kw}» dentro del escrito. No se realiza ninguna valoración automática sobre prescripción o caducidad.`,
          source_reference: `Mención previa en el escrito: «${first.raw}»`,
          suggested_fix: `Contrastar la fecha exacta del ${kw} con su original y unificarla si se refieren al mismo hecho.`,
        });
      }
    }
  }

  // 3. Contraste de fechas con documentos fuente autorizados del expediente
  if (context && context.sourceDocuments.length > 0) {
    for (const srcDoc of context.sourceDocuments) {
      if (!srcDoc.extractedText || srcDoc.extractedText.length < 20) continue;
      const srcDates = extractDatesFromText(srcDoc.extractedText).filter(
        (d) => d.isValidCalendarDate
      );
      if (srcDates.length === 0) continue;

      const normSrcName = normalizeText(srcDoc.name);
      const matchingTopic = DATE_TOPIC_KEYWORDS.find((kw) =>
        normSrcName.includes(kw)
      );
      if (!matchingTopic) continue;

      const srcPrimaryDate = srcDates[0];
      const docMentions = topicDateMap.get(matchingTopic) ?? [];
      for (const dm of docMentions) {
        if (dm.iso === srcPrimaryDate.iso) continue;
        // Evitar ruido cuando ya aparece también la fecha correcta del documento fuente en el escrito
        if (docMentions.some((other) => other.iso === srcPrimaryDate.iso)) {
          continue;
        }
        push({
          dedupeKey: `source-date-conflict::${matchingTopic}::${dm.iso}::${srcPrimaryDate.iso}`,
          severity: "advertencia",
          category: "cronologia_fechas",
          title: `Posible contradicción de fecha respecto al documento fuente («${srcDoc.name}»)`,
          description: `El escrito cita «${dm.raw}» en relación con «${matchingTopic}», pero el documento fuente «${srcDoc.name}» recoge la fecha «${srcPrimaryDate.raw}». Requiere verificación del letrado (sin determinar efectos de prescripción o caducidad).`,
          excerpt: dm.contextSnippet,
          detection_reason: `Contraste entre la fecha mencionada en el escrito (${dm.iso}) y la fecha detectada en el documento fuente (${srcPrimaryDate.iso}).`,
          source_reference: `Documento fuente: ${srcDoc.name} («${srcPrimaryDate.raw}»)`,
          suggested_fix: `Confirmar si la fecha correcta es «${srcPrimaryDate.raw}» según «${srcDoc.name}» y ajustarla si procede.`,
        });
      }
    }
  }
}

// ============================================================================
// D. CANTIDADES Y DATOS ECONÓMICOS
// ============================================================================

export interface ExtractedAmount {
  value: number;
  raw: string;
  index: number;
  length: number;
  contextSnippet: string;
  section: "hechos" | "suplico" | "otro";
}

export function parseSpanishNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  // Formato español: 4.500,50 o 4.500 o 4500,50
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(cleaned)) {
    const num = Number(cleaned.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(num) ? num : null;
  }
  if (/^\d+(?:,\d{1,2})$/.test(cleaned)) {
    const num = Number(cleaned.replace(",", "."));
    return Number.isFinite(num) ? num : null;
  }
  if (/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

const SPANISH_WORD_UNITS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiun: 21,
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

/**
 * Convierte importes escritos en español (ej. "cuatro mil quinientos euros") a número.
 */
export function parseSpanishWordsAmount(phrase: string): number | null {
  const words = normalizeText(phrase)
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && w !== "y" && w !== "euros" && w !== "euro");

  if (words.length === 0) return null;

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (const w of words) {
    if (w === "mil") {
      current = current === 0 ? 1000 : current * 1000;
      total += current;
      current = 0;
      matchedAny = true;
    } else if (w === "millon" || w === "millones") {
      current = current === 0 ? 1_000_000 : current * 1_000_000;
      total += current;
      current = 0;
      matchedAny = true;
    } else if (Object.prototype.hasOwnProperty.call(SPANISH_WORD_UNITS, w)) {
      current += SPANISH_WORD_UNITS[w];
      matchedAny = true;
    } else {
      return null;
    }
  }

  return matchedAny ? total + current : null;
}

function detectMonetarySection(fullText: string, index: number): "hechos" | "suplico" | "otro" {
  const before = fullText.slice(0, index);
  const suplicoPos = Math.max(
    before.search(/\bSUPLICO\b/i),
    before.search(/\bPETITUM\b/i),
    before.search(/\bSOLICITA\b/i)
  );
  const hechosPos = Math.max(
    before.search(/\bHECHOS\b/i),
    before.search(/\bANTECEDENTES\b/i)
  );
  if (suplicoPos !== -1 && suplicoPos >= hechosPos) return "suplico";
  if (hechosPos !== -1) return "hechos";
  return "otro";
}

export function extractEuroAmounts(fullText: string): ExtractedAmount[] {
  const amounts: ExtractedAmount[] = [];
  const amountRe =
    /(?:€\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?))|(?:(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?\b|EUR\b))/gi;

  let m: RegExpExecArray | null;
  while ((m = amountRe.exec(fullText)) !== null) {
    const rawNum = m[1] ?? m[2] ?? "";
    const parsed = parseSpanishNumber(rawNum);
    if (parsed === null || parsed <= 0) continue;

    amounts.push({
      value: parsed,
      raw: m[0].trim(),
      index: m.index,
      length: m[0].length,
      contextSnippet: extractContextExcerpt(fullText, m.index, m[0].length, 75),
      section: detectMonetarySection(fullText, m.index),
    });
  }

  return amounts;
}

function formatEur(val: number): string {
  return `${val.toLocaleString("es-ES", {
    minimumFractionDigits: Number.isInteger(val) ? 0 : 2,
    maximumFractionDigits: 2,
  })} €`;
}

function checkAmountsAndMath(
  fullText: string,
  context: AuthorizedMatterContext | null,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const amounts = extractEuroAmounts(fullText);

  // 1. Diferencia entre importe en cifras e importe expresado en letras (ej. "CUATRO MIL QUINIENTOS EUROS (5.400 €)")
  const wordsPlusNumRe =
    /\b((?:(?:un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|diecis[ée]is|diecisiete|dieciocho|diecinueve|veinte|veinti\w+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscient[oa]s|trescient[oa]s|cuatrocient[oa]s|quinient[oa]s|seiscient[oa]s|setecient[oa]s|ochocient[oa]s|novecient[oa]s|mil|mill[óo]n|millones|y)\s+){1,10}euros?)\s*\(\s*([\d.,]+)\s*(?:€|euros?|EUR)\s*\)/gi;

  let wm: RegExpExecArray | null;
  while ((wm = wordsPlusNumRe.exec(fullText)) !== null) {
    const wordsVal = parseSpanishWordsAmount(wm[1]);
    const digitsVal = parseSpanishNumber(wm[2]);
    if (
      wordsVal !== null &&
      digitsVal !== null &&
      Math.abs(wordsVal - digitsVal) >= 0.01
    ) {
      push({
        dedupeKey: `words-vs-num::${wordsVal}::${digitsVal}`,
        severity: "critico",
        category: "cantidades_economicas",
        title: "Discrepancia entre importe en letra y en cifra",
        description: `El texto indica en letra «${wm[1].trim()}» (${formatEur(wordsVal)}), pero entre paréntesis figura «${wm[2]} €» (${formatEur(digitsVal)}).`,
        excerpt: extractContextExcerpt(fullText, wm.index, wm[0].length, 50),
        detection_reason: `Comparación directa entre la cantidad expresada en palabras (${formatEur(wordsVal)}) y la cantidad numérica (${formatEur(digitsVal)}).`,
        source_reference: "Contraste interno letra vs. cifra en la misma frase",
        suggested_fix:
          "Verificar la cantidad correcta y alinear la expresión en letra con la cifra numérica.",
      });
    }
  }

  // 2. Diferencia entre cuantía reclamada en HECHOS vs SUPLICO/PETITUM
  const claimVerbRe =
    /(?:reclam|adeud|conden|abon|pag|indemniz|principal|importe\s+total|cuant[íi]a|asciende|solicita)/i;
  const hechosClaim = amounts.filter(
    (a) => a.section === "hechos" && claimVerbRe.test(a.contextSnippet)
  );
  const suplicoClaim = amounts.filter(
    (a) => a.section === "suplico" && claimVerbRe.test(a.contextSnippet)
  );

  if (hechosClaim.length > 0 && suplicoClaim.length > 0) {
    const maxHechos = hechosClaim.reduce((prev, cur) =>
      cur.value > prev.value ? cur : prev
    );
    const maxSuplico = suplicoClaim.reduce((prev, cur) =>
      cur.value > prev.value ? cur : prev
    );

    if (
      Math.abs(maxHechos.value - maxSuplico.value) >= 0.01 &&
      !hechosClaim.some((h) => Math.abs(h.value - maxSuplico.value) < 0.01)
    ) {
      const diff = Math.abs(maxSuplico.value - maxHechos.value);
      push({
        dedupeKey: `hechos-suplico-amount::${maxHechos.value}::${maxSuplico.value}`,
        severity: "critico",
        category: "cantidades_economicas",
        title: `Discrepancia económica entre Hechos (${formatEur(maxHechos.value)}) y Suplico (${formatEur(maxSuplico.value)})`,
        description: `En el apartado de hechos figura una reclamación de ${formatEur(maxHechos.value)}, mientras que en el suplico se solicitan ${formatEur(maxSuplico.value)} (diferencia de ${formatEur(diff)}).`,
        excerpt: maxSuplico.contextSnippet,
        detection_reason: `Comparación entre el principal mencionado en Hechos («${maxHechos.raw}») y el solicitado en Suplico («${maxSuplico.raw}»).`,
        source_reference: `Apartado de Hechos del mismo escrito: «${maxHechos.contextSnippet.slice(0, 130)}»`,
        suggested_fix: `Comprobar si la diferencia de ${formatEur(diff)} corresponde a intereses/conceptos adicionales o corregir el importe para que Hechos y Suplico coincidan.`,
        proposed_correction: maxSuplico.contextSnippet.replace(
          maxSuplico.raw,
          maxHechos.raw
        ),
      });
    }
  }

  // 3. Discrepancia con la cuantía registrada en el expediente (matter.claimAmount)
  if (
    context &&
    typeof context.claimAmount === "number" &&
    context.claimAmount > 0 &&
    amounts.length > 0
  ) {
    const claimCandidates = amounts.filter((a) =>
      claimVerbRe.test(a.contextSnippet)
    );
    const hasExactMatch = amounts.some(
      (a) => Math.abs(a.value - context.claimAmount!) < 0.01
    );
    if (!hasExactMatch && claimCandidates.length > 0) {
      const mainDocAmount = claimCandidates.reduce((prev, cur) =>
        cur.value > prev.value ? cur : prev
      );
      const diff = Math.abs(mainDocAmount.value - context.claimAmount);
      if (diff >= 1) {
        push({
          dedupeKey: `matter-claim-amount::${context.claimAmount}::${mainDocAmount.value}`,
          severity: "advertencia",
          category: "cantidades_economicas",
          title: `Cuantía del escrito distinta a la registrada en el expediente`,
          description: `El escrito recoge ${formatEur(mainDocAmount.value)} como importe reclamado, mientras que en la ficha del expediente ${context.referenceNumber} consta una cuantía de ${formatEur(context.claimAmount)} (diferencia de ${formatEur(diff)}).`,
          excerpt: mainDocAmount.contextSnippet,
          detection_reason: `Contraste con el campo cuantía del expediente (${formatEur(context.claimAmount)}).`,
          source_reference: `Ficha de expediente ${context.referenceNumber} (cuantía: ${formatEur(context.claimAmount)})`,
          suggested_fix:
            "Comprobar si debe actualizarse la cuantía del escrito o la ficha del expediente en Lexora.",
        });
      }
    }
  }

  // 4. Verificación aritmética de desgloses consecutivos terminados en "Total: X €"
  const lines = fullText.split(/\n/);
  const blockAmounts: Array<{ lineIdx: number; value: number; rawLine: string }> =
    [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const isTotalLine = /^(?:importe\s+)?total(?:\s+reclamado|\s+adeudado|\s+general)?[\s:.-]/i.test(
      line
    );
    const lineAmounts = extractEuroAmounts(line);

    if (isTotalLine && lineAmounts.length === 1 && blockAmounts.length >= 2) {
      const statedTotal = lineAmounts[0].value;
      const computedSum =
        Math.round(
          blockAmounts.reduce((acc, item) => acc + item.value, 0) * 100
        ) / 100;
      if (Math.abs(computedSum - statedTotal) >= 0.01) {
        push({
          dedupeKey: `sum-error::${computedSum}::${statedTotal}`,
          severity: "critico",
          category: "cantidades_economicas",
          title: `Posible error en suma de desglose económico`,
          description: `Las ${blockAmounts.length} partidas inmediatamente anteriores suman ${formatEur(computedSum)}, pero la línea de total indica ${formatEur(statedTotal)} (diferencia de ${formatEur(Math.abs(computedSum - statedTotal))}).`,
          excerpt: line.slice(0, 180),
          detection_reason: `Suma aritmética determinista de las partidas listadas (${blockAmounts.map((b) => formatEur(b.value)).join(" + ")} = ${formatEur(computedSum)}).`,
          source_reference: "Cálculo aritmético del propio desglose",
          suggested_fix: `Revisar las partidas y, si corresponde, ajustar el total a ${formatEur(computedSum)}.`,
          proposed_correction: line.replace(
            lineAmounts[0].raw,
            formatEur(computedSum)
          ),
        });
      }
      blockAmounts.length = 0;
    } else if (
      /^[-•*–\d.)]+\s+/.test(line) &&
      lineAmounts.length === 1 &&
      !isTotalLine
    ) {
      blockAmounts.push({
        lineIdx: i,
        value: lineAmounts[0].value,
        rawLine: line,
      });
    } else if (line.length > 0 && !isTotalLine) {
      blockAmounts.length = 0;
    }
  }
}

// ============================================================================
// E. REFERENCIAS DOCUMENTALES Y ANEXOS
// ============================================================================

interface AnnexReference {
  kind: "documento" | "anexo";
  number: number;
  label: string;
  description: string;
  excerpt: string;
  index: number;
}

const STOPWORDS_ES = new Set([
  "como",
  "para",
  "sobre",
  "desde",
  "hasta",
  "entre",
  "segun",
  "mediante",
  "documento",
  "anexo",
  "numero",
  "adjunta",
  "acompana",
  "aporta",
  "copia",
  "simple",
  "original",
  "escrito",
  "parte",
  "donde",
  "consta",
  "acredita",
  "presente",
  "fecha",
  "del",
  "los",
  "las",
  "una",
  "uno",
  "por",
  "con",
  "sin",
  "que",
]);

function extractAnnexReferences(fullText: string): AnnexReference[] {
  const refs: AnnexReference[] = [];
  const annexRe =
    /\b(documento|doc\.?|anexo)\s*(?:n\.?º|n[úu]m\.?|nº|n[úu]mero|#)?\s*(\d{1,3})\b([^\n.;]{0,140})/gi;

  let m: RegExpExecArray | null;
  while ((m = annexRe.exec(fullText)) !== null) {
    const rawKind = m[1].toLowerCase();
    const kind: "documento" | "anexo" = rawKind.startsWith("anex")
      ? "anexo"
      : "documento";
    const num = Number(m[2]);
    if (!Number.isFinite(num) || num <= 0) continue;

    // Ignorar si es "documento nacional de identidad"
    if (/nacional\s+de\s+identidad/i.test(m[3] ?? "")) continue;

    const desc = (m[3] ?? "").replace(/^[\s,:—–-]+/, "").trim();
    refs.push({
      kind,
      number: num,
      label: `${kind === "anexo" ? "Anexo" : "Documento"} n.º ${num}`,
      description: desc,
      excerpt: extractContextExcerpt(fullText, m.index, m[0].length, 40),
      index: m.index,
    });
  }

  return refs;
}

function tokenizeDescription(text: string): string[] {
  return normalizeText(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOPWORDS_ES.has(w));
}

function checkAnnexesAndReferences(
  fullText: string,
  context: AuthorizedMatterContext | null,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  const refs = extractAnnexReferences(fullText);
  if (refs.length === 0) return;

  // Agrupar por tipo + número
  const byKey = new Map<string, AnnexReference[]>();
  for (const r of refs) {
    const key = `${r.kind}:${r.number}`;
    const list = byKey.get(key) ?? [];
    list.push(r);
    byKey.set(key, list);
  }

  // 1. Comprobar duplicidad de numeración con descripciones distintas (ej. Doc 3 = contrato y Doc 3 = factura)
  for (const [, list] of byKey.entries()) {
    if (list.length < 2) continue;
    const withDesc = list.filter((r) => tokenizeDescription(r.description).length >= 2);
    if (withDesc.length < 2) continue;

    const firstTokens = new Set(tokenizeDescription(withDesc[0].description));
    const conflicting = withDesc.slice(1).find((item) => {
      const tokens = tokenizeDescription(item.description);
      const overlap = tokens.filter((t) => firstTokens.has(t)).length;
      return overlap === 0 && /acompañ|aport|adjunt/i.test(item.excerpt);
    });

    if (conflicting) {
      push({
        dedupeKey: `dup-annex::${conflicting.kind}::${conflicting.number}`,
        severity: "critico",
        category: "anexos_documentacion",
        title: `Numeración duplicada para ${conflicting.label}`,
        description: `El ${conflicting.label} se utiliza con descripciones aparentemente distintas («${withDesc[0].description.slice(0, 80)}» y «${conflicting.description.slice(0, 80)}»).`,
        excerpt: conflicting.excerpt,
        detection_reason: `Se detectaron dos menciones de aportación con el mismo número (${conflicting.label}) pero contenido descriptivo diferente.`,
        source_reference: `Mención previa: «${withDesc[0].excerpt.slice(0, 130)}»`,
        suggested_fix:
          "Revisar el índice de documentos aportados y renumerar de forma correlativa sin duplicados.",
      });
    }
  }

  // 2. Saltos de numeración (ej. se citan Documento 1, 2 y 4, sin el 3)
  for (const kind of ["documento", "anexo"] as const) {
    const nums = Array.from(
      new Set(refs.filter((r) => r.kind === kind).map((r) => r.number))
    ).sort((a, b) => a - b);
    if (nums.length >= 2) {
      const maxNum = nums[nums.length - 1];
      const missing: number[] = [];
      for (let n = 1; n < maxNum; n++) {
        if (!nums.includes(n)) missing.push(n);
      }
      if (missing.length > 0 && maxNum <= 30) {
        const lastRef = refs.find(
          (r) => r.kind === kind && r.number === maxNum
        )!;
        const labelPlural = kind === "anexo" ? "Anexos" : "Documentos";
        push({
          dedupeKey: `gap-annex::${kind}::${missing.join(",")}`,
          severity: "advertencia",
          category: "anexos_documentacion",
          title: `Posible salto en la numeración de ${labelPlural.toLowerCase()}`,
          description: `El escrito menciona hasta el ${lastRef.label}, pero no se ha detectado mención al número ${missing.join(", ")}.`,
          excerpt: lastRef.excerpt,
          detection_reason: `Secuencia detectada: ${nums.join(", ")} (faltan: ${missing.join(", ")}).`,
          source_reference: "Análisis correlativo de numeración en el escrito",
          suggested_fix:
            "Confirmar si falta alguna cita documental intermedia o renumerar los anexos de forma consecutiva.",
        });
      }
    }
  }

  // 3. Contraste de cada anexo citado con los archivos seleccionados para la revisión
  const sourceDocs = context?.sourceDocuments ?? [];
  const normalizedSources = sourceDocs.map((sd) => ({
    doc: sd,
    searchable: normalizeText(
      `${sd.name} ${sd.folder} ${sd.category} ${sd.extractedText.slice(0, 2000)}`
    ),
    nameNorm: normalizeText(sd.name),
  }));

  for (const [, list] of byKey.entries()) {
    // Preferir la mención con más descripción
    const bestRef =
      list.reduce((prev, cur) =>
        cur.description.length > prev.description.length ? cur : prev
      ) ?? list[0];

    const descTokens = tokenizeDescription(bestRef.description);
    const numPattern = new RegExp(
      `(?:^|[^0-9])0?${bestRef.number}(?:[^0-9]|$)`
    );

    const matchedSource = normalizedSources.find((src) => {
      const matchesByNum =
        numPattern.test(src.nameNorm) &&
        /(doc|anexo|prueba|contrato|factura|escritura|poder|decreto|citacion)/i.test(
          src.nameNorm
        );
      if (descTokens.length === 0) {
        return matchesByNum;
      }
      const tokenHits = descTokens.filter((t) => src.searchable.includes(t));
      const strongNameHit = descTokens.some(
        (t) => t.length >= 5 && src.nameNorm.includes(t)
      );
      return (
        strongNameHit ||
        tokenHits.length >= Math.min(2, descTokens.length) ||
        (matchesByNum && tokenHits.length >= 1)
      );
    });

    if (!matchedSource) {
      const hasSourcesSelected = sourceDocs.length > 0;
      push({
        dedupeKey: `missing-annex::${bestRef.kind}::${bestRef.number}`,
        severity: hasSourcesSelected ? "critico" : "advertencia",
        category: "anexos_documentacion",
        title: `${bestRef.label} no localizado entre los archivos seleccionados`,
        description: bestRef.description
          ? `El escrito menciona «${bestRef.label}» (${bestRef.description.slice(0, 120)}), pero no se ha localizado un archivo coincidente entre los documentos utilizados para esta revisión. Esto no implica necesariamente que falte en el procedimiento, sino que no consta en la selección revisada.`
          : `El escrito cita «${bestRef.label}», pero no se ha localizado entre los archivos seleccionados para la revisión.`,
        excerpt: bestRef.excerpt,
        detection_reason: hasSourcesSelected
          ? `Se contrastó la mención con ${sourceDocs.length} documento(s) de contraste seleccionados sin encontrar coincidencia.`
          : "No se seleccionaron documentos adjuntos de contraste para verificar la disponibilidad de este anexo.",
        source_reference: hasSourcesSelected
          ? `Documentos seleccionados para la revisión (${sourceDocs.map((d) => d.name).join(", ").slice(0, 220)})`
          : "Sin archivos de contraste seleccionados",
        suggested_fix:
          "Comprobar que el anexo esté preparado y adjunto en el envío/presentación (LexNET) o añadirlo a los archivos de contraste para verificarlo.",
      });
    }
  }
}

// ============================================================================
// F. REDACCIÓN, ORTOGRAFÍA, ESTRUCTURA Y CAMPOS SIN COMPLETAR
// ============================================================================

function checkPlaceholdersAndStyle(
  fullText: string,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  // 1. Campos sin completar / marcadores de plantilla
  const placeholderRe =
    /(\[(?:COMPLETAR|NOMBRE|FECHA|DNI|NIE|CIF|IMPORTE|CANTIDAD|JUZGADO|DIRECCI[ÓO]N|CIUDAD|AUTOS|PROCURADOR|LETRADO|PENDIENTE|INDICAR|A[ÑN]ADIR|INSERTAR|DATO)[^\]]*\]|\{\{\s*[^{}]+\s*\}\}|\b(?:XXX+|TBD|PENDIENTE\s+DE\s+COMPLETAR)\b|_{4,})/gi;

  let m: RegExpExecArray | null;
  let placeholderHits = 0;
  while ((m = placeholderRe.exec(fullText)) !== null && placeholderHits < 15) {
    placeholderHits++;
    const token = m[0];
    push({
      dedupeKey: `placeholder::${normalizeText(token)}::${Math.floor(m.index / 80)}`,
      severity: "critico",
      category: "redaccion_ortografia",
      title: `Campo pendiente de completar («${token.slice(0, 40)}»)`,
      description: `Se ha detectado el marcador sin rellenar «${token}». Presentar un escrito con marcadores de plantilla pendientes es un error grave fácilmente evitable.`,
      excerpt: extractContextExcerpt(fullText, m.index, token.length, 55),
      detection_reason: `Detección automática de marcador de campo sin completar («${token}»).`,
      source_reference: "Regla de revisión de campos pendientes",
      suggested_fix: `Sustituir «${token}» por el dato definitivo verificado antes de firmar o presentar el escrito.`,
    });
  }

  // 2. Palabras duplicadas consecutivas ("el el", "de de", "que que")
  const dupWordRe = /\b([a-záéíóúüñ]{2,})\s+\1\b/gi;
  let dm: RegExpExecArray | null;
  let dupHits = 0;
  while ((dm = dupWordRe.exec(fullText)) !== null && dupHits < 6) {
    dupHits++;
    push({
      dedupeKey: `dup-word::${dm[1].toLowerCase()}::${Math.floor(dm.index / 120)}`,
      severity: "info",
      category: "redaccion_ortografia",
      title: `Palabra repetida consecutivamente («${dm[0]}»)`,
      description: `Aparece la palabra «${dm[1]}» duplicada de forma seguida («${dm[0]}»).`,
      excerpt: extractContextExcerpt(fullText, dm.index, dm[0].length, 50),
      detection_reason: "Detección de duplicación literal de palabra consecutiva.",
      source_reference: null,
      suggested_fix: `Eliminar la repetición dejando una única aparición de «${dm[1]}».`,
      proposed_correction: dm[1],
    });
  }

  // 3. Frases excesivamente largas (> 85 palabras sin punto)
  const sentences = fullText.split(/(?<=[.!?])\s+/);
  let longHits = 0;
  for (const sentence of sentences) {
    if (longHits >= 3) break;
    const trimmed = sentence.trim();
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 85 && trimmed.length <= 1600) {
      longHits++;
      push({
        dedupeKey: `long-sentence::${normalizeText(trimmed).slice(0, 40)}`,
        severity: "info",
        category: "redaccion_ortografia",
        title: `Oración excesivamente extensa (${words.length} palabras)`,
        description: `Este párrafo contiene una única oración de ${words.length} palabras sin punto y seguido, lo que puede restar claridad argumentativa al órgano judicial.`,
        excerpt: trimmed.slice(0, 220),
        detection_reason: `Supera el umbral orientativo de legibilidad jurídica (85 palabras por oración).`,
        source_reference: null,
        suggested_fix:
          "Dividir la oración en dos o tres frases más directas separando el hecho, la prueba y la conclusión.",
      });
    }
  }
}

// ============================================================================
// G. REFERENCIAS JURÍDICAS (leyes, artículos, sentencias)
// ============================================================================

function checkLegalReferences(
  fullText: string,
  push: ReturnType<typeof makeIssueFactory>["push"]
) {
  // 1. Citas jurídicas incompletas (ej. "artículo ___", "STS de fecha", "Ley /20")
  const incompleteRe =
    /\b(?:art(?:[íi]culo|\.)?\s*(?:___|\[[^\]]*\]|XX+)|(?:STS|SAP|STC|ATS)\s*(?:n\.?º|n[úu]m\.?)?\s*(?:___|\[[^\]]*\]|XX+|\/\d{2,4})|Ley\s+(?:___|\[[^\]]*\]|\/\d{2,4}))\b/gi;

  let im: RegExpExecArray | null;
  while ((im = incompleteRe.exec(fullText)) !== null) {
    push({
      dedupeKey: `incomplete-legal-ref::${im.index}`,
      severity: "advertencia",
      category: "referencias_juridicas",
      title: `Referencia jurídica incompleta («${im[0]}»)`,
      description: `La cita «${im[0]}» aparece incompleta o sin identificar plenamente. ${PENDING_LEGAL_VERIFICATION_TAG}.`,
      excerpt: extractContextExcerpt(fullText, im.index, im[0].length, 60),
      detection_reason:
        "Cita normativa o jurisprudencial con número o identificador incompleto.",
      source_reference: PENDING_LEGAL_VERIFICATION_TAG,
      suggested_fix:
        "Completar el número de artículo, norma o sentencia y verificar su vigencia y texto oficial en BOE/CENDOJ.",
      legal_verification_pending: true,
    });
  }

  // 2. Identificar referencias jurídicas para recordar verificación de vigencia/fuente
  const legalRefRe =
    /\b(?:(?:art[íi]culos?|arts?\.?)\s+\d+(?:\.\d+)?(?:\s*(?:a|y|,)\s*\d+(?:\.\d+)?)*\s+(?:de\s+la\s+|del\s+)?(?:LEC|LECrim|CC|CP|ET|LSC|LPH|LAU|LJCA|LRJS|CE|Ley\s+\d+\/\d{4}|Real\s+Decreto(?:\s+Legislativo)?\s+\d+\/\d{4}|C[óo]digo\s+Civil|C[óo]digo\s+Penal|Estatuto\s+de\s+los\s+Trabajadores)|(?:STS|SAP|STC|STSJ)\s+(?:n\.?º|n[úu]m\.?)?\s*\d+\/\d{4}(?:\s*,?\s*de\s+\d{1,2}\s+de\s+\w+\s+de\s+\d{4})?|ECLI:ES:[A-Z]+:\d{4}:\d+)\b/gi;

  const uniqueRefs: Array<{ raw: string; index: number; len: number }> = [];
  const seenRefNorm = new Set<string>();
  let lm: RegExpExecArray | null;
  while ((lm = legalRefRe.exec(fullText)) !== null && uniqueRefs.length < 6) {
    const norm = normalizeText(lm[0]);
    if (seenRefNorm.has(norm)) continue;
    seenRefNorm.add(norm);
    uniqueRefs.push({ raw: lm[0].trim(), index: lm.index, len: lm[0].length });
  }

  if (uniqueRefs.length > 0) {
    const first = uniqueRefs[0];
    const listText = uniqueRefs.map((r) => `«${r.raw}»`).join(", ");
    push({
      dedupeKey: "legal-refs-verification-summary",
      severity: "info",
      category: "referencias_juridicas",
      title: `${PENDING_LEGAL_VERIFICATION_TAG} (${uniqueRefs.length} ${
        uniqueRefs.length === 1 ? "cita detectada" : "citas detectadas"
      })`,
      description: `Se han identificado las siguientes citas normativas o jurisprudenciales en el escrito: ${listText}. Lexora no confirma automáticamente su vigencia actual ni su aplicabilidad al caso sin consulta a una fuente jurídica oficial actualizada (BOE / CENDOJ).`,
      excerpt: extractContextExcerpt(fullText, first.index, first.len, 65),
      detection_reason: `${PENDING_LEGAL_VERIFICATION_TAG}: política de rigor jurídico de Lexora.`,
      source_reference: PENDING_LEGAL_VERIFICATION_TAG,
      suggested_fix:
        "Comprobar la redacción vigente de los preceptos citados en el BOE y el tenor literal de las resoluciones en CENDOJ.",
      legal_verification_pending: true,
    });
  }
}

/**
 * Ejecuta todas las comprobaciones deterministas aplicables al tipo de revisión elegido.
 */
export function runDeterministicChecks(
  input: DeterministicReviewInput
): DocumentReviewIssue[] {
  const allowedCategories = new Set<DocumentReviewCategory>(
    REVIEW_TYPE_META[input.reviewType].categories
  );
  const { issues, push } = makeIssueFactory(input.pages);

  if (allowedCategories.has("datos_identificativos")) {
    if (input.context) {
      checkPartyNameDiscrepancies(input.fullText, input.context, push);
      checkTaxIds(input.fullText, input.context, push);
    }
    checkCaseNumberAndCourt(input.fullText, input.context, push);
  }

  if (allowedCategories.has("coherencia_contenido")) {
    checkInternalPartyConsistency(input.fullText, push);
    if (!allowedCategories.has("datos_identificativos")) {
      checkCaseNumberAndCourt(input.fullText, input.context, push);
    }
  }

  if (allowedCategories.has("cronologia_fechas")) {
    checkDatesAndChronology(input.fullText, input.context, push);
  }

  if (allowedCategories.has("cantidades_economicas")) {
    checkAmountsAndMath(input.fullText, input.context, push);
  }

  if (allowedCategories.has("anexos_documentacion")) {
    checkAnnexesAndReferences(input.fullText, input.context, push);
  }

  if (allowedCategories.has("redaccion_ortografia")) {
    checkPlaceholdersAndStyle(input.fullText, push);
  }

  if (allowedCategories.has("referencias_juridicas")) {
    checkLegalReferences(input.fullText, push);
  }

  return issues.filter((i) => allowedCategories.has(i.category));
}
