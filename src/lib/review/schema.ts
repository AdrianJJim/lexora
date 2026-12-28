import { z } from "zod";
import type {
  DocumentReviewCategory,
  DocumentReviewIssue,
  DocumentReviewIssueStatus,
  DocumentReviewOverallStatus,
  DocumentReviewSeverity,
  DocumentReviewStats,
  DocumentReviewType,
} from "@/types/database";

export const REVIEW_TYPE_VALUES = [
  "completa",
  "datos_coherencia",
  "redaccion_ortografia",
  "anexos_documentacion",
] as const;

export const REVIEW_SEVERITY_VALUES = [
  "critico",
  "advertencia",
  "info",
] as const;

export const REVIEW_CATEGORY_VALUES = [
  "datos_identificativos",
  "coherencia_contenido",
  "cronologia_fechas",
  "cantidades_economicas",
  "anexos_documentacion",
  "redaccion_ortografia",
  "referencias_juridicas",
] as const;

export const REVIEW_ISSUE_STATUS_VALUES = [
  "pendiente",
  "revisada",
  "resuelta",
  "descartada",
] as const;

export const REVIEW_TYPE_META: Record<
  DocumentReviewType,
  { label: string; description: string; categories: DocumentReviewCategory[] }
> = {
  completa: {
    label: "Revisión completa",
    description:
      "Analiza datos identificativos, coherencia, cronología, importes, anexos, redacción y referencias jurídicas.",
    categories: [...REVIEW_CATEGORY_VALUES],
  },
  datos_coherencia: {
    label: "Datos y coherencia",
    description:
      "Comprueba nombres de partes, NIF/CIF, autos, juzgado, fechas, cantidades y coherencia con el expediente.",
    categories: [
      "datos_identificativos",
      "coherencia_contenido",
      "cronologia_fechas",
      "cantidades_economicas",
    ],
  },
  redaccion_ortografia: {
    label: "Redacción y ortografía",
    description:
      "Revisa gramática, ortografía, claridad, estructura, campos sin completar y referencias jurídicas.",
    categories: ["redaccion_ortografia", "referencias_juridicas"],
  },
  anexos_documentacion: {
    label: "Anexos y documentación",
    description:
      "Verifica menciones a documentos y anexos, numeraciones correlativas y contraste con los archivos adjuntos.",
    categories: ["anexos_documentacion"],
  },
};

export const REVIEW_CATEGORY_LABELS: Record<DocumentReviewCategory, string> = {
  datos_identificativos: "Datos identificativos",
  coherencia_contenido: "Coherencia del contenido",
  cronologia_fechas: "Cronología y fechas",
  cantidades_economicas: "Cantidades y datos económicos",
  anexos_documentacion: "Referencias documentales y anexos",
  redaccion_ortografia: "Redacción, ortografía y estructura",
  referencias_juridicas: "Referencias jurídicas",
};

export const REVIEW_SEVERITY_LABELS: Record<DocumentReviewSeverity, string> = {
  critico: "Crítico",
  advertencia: "Advertencia",
  info: "Información",
};

export const REVIEW_ISSUE_STATUS_LABELS: Record<
  DocumentReviewIssueStatus,
  string
> = {
  pendiente: "Pendiente",
  revisada: "Revisada",
  resuelta: "Resuelta",
  descartada: "Descartada",
};

export const REVIEW_OVERALL_STATUS_META: Record<
  DocumentReviewOverallStatus,
  { label: string; description: string }
> = {
  sin_incidencias: {
    label: "Sin incidencias detectadas",
    description:
      "No se han detectado discrepancias relevantes con la información analizada. Requiere verificación final del letrado.",
  },
  listo_con_reservas: {
    label: "Solo recomendaciones",
    description:
      "Se han detectado mejoras de estilo o notas informativas sin errores críticos ni advertencias abiertas.",
  },
  requiere_revision: {
    label: "Requiere comprobación",
    description:
      "Existen advertencias o incoherencias que conviene contrastar antes de presentar o enviar el escrito.",
  },
  critico: {
    label: "Incidencias críticas pendientes",
    description:
      "Se han localizado posibles errores importantes (datos clave, importes, anexos o campos incompletos) que deben revisarse antes de usar el escrito.",
  },
  error: {
    label: "Revisión incompleta",
    description:
      "El análisis no pudo completarse correctamente. Reinténtalo o comprueba el archivo.",
  },
};

export const LEGAL_REVIEW_DISCLAIMER =
  "Herramienta de asistencia a la revisión documental. El abogado es siempre responsable de verificar el contenido jurídico, las fuentes y los plazos antes de presentar o enviar el escrito.";

export const PENDING_LEGAL_VERIFICATION_TAG =
  "Referencia pendiente de verificación jurídica";

export const createReviewRequestSchema = z.object({
  documentId: z.string().uuid("Identificador de documento no válido."),
  matterId: z.string().uuid().nullable().optional(),
  reviewType: z.enum(REVIEW_TYPE_VALUES).default("completa"),
  sourceDocumentIds: z.array(z.string().uuid()).max(20).default([]),
  anonymize: z.boolean().default(true),
  locale: z.string().optional(),
});

export const patchReviewIssueSchema = z.object({
  issueId: z.string().min(1).max(80),
  status: z.enum(REVIEW_ISSUE_STATUS_VALUES).optional(),
  proposed_correction: z.string().max(8000).nullable().optional(),
  accepted_correction: z.string().max(8000).nullable().optional(),
});

export const aiReviewIssueOutputSchema = z.object({
  severity: z.enum(REVIEW_SEVERITY_VALUES),
  category: z.enum(REVIEW_CATEGORY_VALUES),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().min(8).max(1200),
  excerpt: z.string().trim().min(3).max(1200),
  page: z.number().int().min(1).max(500).optional(),
  location_hint: z.string().trim().max(180).optional().default(""),
  detection_reason: z.string().trim().min(5).max(800),
  source_reference: z.string().trim().max(400).nullable().optional().default(null),
  suggested_fix: z.string().trim().min(3).max(1200),
  proposed_correction: z.string().trim().max(2000).nullable().optional().default(null),
  legal_verification_pending: z.boolean().optional().default(false),
});

export const aiReviewResponseSchema = z.object({
  summary: z.string().trim().min(10).max(1800),
  issues: z.array(aiReviewIssueOutputSchema).max(60),
});

export const aiCorrectionResponseSchema = z.object({
  proposed_text: z.string().trim().min(1).max(6000),
  rationale: z.string().trim().min(5).max(1200),
  caution_note: z.string().trim().max(600).optional().default(""),
});

export function computeReviewStats(
  issues: DocumentReviewIssue[]
): DocumentReviewStats {
  let critical = 0;
  let warning = 0;
  let info = 0;
  let pending = 0;
  let reviewed = 0;
  let resolved = 0;
  let dismissed = 0;

  for (const issue of issues) {
    if (issue.severity === "critico") critical++;
    else if (issue.severity === "advertencia") warning++;
    else info++;

    if (issue.status === "resuelta") resolved++;
    else if (issue.status === "descartada") dismissed++;
    else if (issue.status === "revisada") reviewed++;
    else pending++;
  }

  return {
    total: issues.length,
    critical,
    warning,
    info,
    pending,
    reviewed,
    resolved,
    dismissed,
  };
}

export function deriveOverallReviewStatus(
  issues: DocumentReviewIssue[]
): DocumentReviewOverallStatus {
  const active = issues.filter(
    (i) => i.status !== "resuelta" && i.status !== "descartada"
  );
  if (active.some((i) => i.severity === "critico")) return "critico";
  if (active.some((i) => i.severity === "advertencia"))
    return "requiere_revision";
  if (active.length > 0) return "listo_con_reservas";
  return "sin_incidencias";
}

export interface ReviewComparisonResult {
  baselineId: string;
  currentId: string;
  resolvedCount: number;
  newCount: number;
  persistingCount: number;
  resolvedIssues: DocumentReviewIssue[];
  newIssues: DocumentReviewIssue[];
  persistingIssues: DocumentReviewIssue[];
}

function issueFingerprint(issue: DocumentReviewIssue): string {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${issue.category}::${norm(issue.title).slice(0, 60)}::${norm(
    issue.excerpt
  ).slice(0, 60)}`;
}

/**
 * Compara dos revisiones del mismo documento o expediente (versión anterior vs actual)
 * para identificar incidencias resueltas, nuevas y persistentes.
 */
export function compareDocumentReviews(
  baselineIssues: DocumentReviewIssue[],
  currentIssues: DocumentReviewIssue[],
  baselineId: string,
  currentId: string
): ReviewComparisonResult {
  const baseMap = new Map<string, DocumentReviewIssue>();
  for (const issue of baselineIssues) {
    baseMap.set(issueFingerprint(issue), issue);
  }

  const currMap = new Map<string, DocumentReviewIssue>();
  for (const issue of currentIssues) {
    currMap.set(issueFingerprint(issue), issue);
  }

  const resolvedIssues: DocumentReviewIssue[] = [];
  const persistingIssues: DocumentReviewIssue[] = [];
  const newIssues: DocumentReviewIssue[] = [];

  for (const [fp, issue] of baseMap.entries()) {
    if (currMap.has(fp)) {
      persistingIssues.push(currMap.get(fp)!);
    } else {
      resolvedIssues.push(issue);
    }
  }

  for (const [fp, issue] of currMap.entries()) {
    if (!baseMap.has(fp)) {
      newIssues.push(issue);
    }
  }

  return {
    baselineId,
    currentId,
    resolvedCount: resolvedIssues.length,
    newCount: newIssues.length,
    persistingCount: persistingIssues.length,
    resolvedIssues,
    newIssues,
    persistingIssues,
  };
}
