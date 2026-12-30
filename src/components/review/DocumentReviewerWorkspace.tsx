"use client";

import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Briefcase,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCheck2,
  FileSearch,
  FileText,
  GitCompare,
  History,
  Info,
  Loader2,
  MessageSquare,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  X,
  XCircle,
} from "lucide-react";
import type {
  DocumentCategory,
  DocumentReviewCategory,
  DocumentReviewIssue,
  DocumentReviewIssueStatus,
  DocumentReviewRecord,
  DocumentReviewSeverity,
  DocumentReviewType,
} from "@/types/database";
import {
  compareDocumentReviews,
  LEGAL_REVIEW_DISCLAIMER,
  REVIEW_CATEGORY_LABELS,
  REVIEW_CATEGORY_VALUES,
  REVIEW_ISSUE_STATUS_LABELS,
  REVIEW_OVERALL_STATUS_META,
  REVIEW_SEVERITY_LABELS,
  REVIEW_TYPE_META,
  REVIEW_TYPE_VALUES,
} from "@/lib/review/schema";
import type { ExtractedDocumentPage } from "@/lib/review/extract-pages";
import {
  formatBytes,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import { Badge } from "@/components/ui/StatusBadge";
import { DocumentReviewViewerPane } from "@/components/review/DocumentReviewViewerPane";
import {
  DocumentReviewLexorDrawer,
  FormattedAiText,
  type LexorExplanationExchange,
} from "@/components/review/DocumentReviewLexorDrawer";
import { DocumentReviewExportModal } from "@/components/review/DocumentReviewExportModal";

export interface ReviewableDocumentOption {
  id: string;
  name: string;
  category: DocumentCategory;
  mime_type: string;
  size_bytes: number;
  matter_id: string | null;
  client_id: string | null;
  folder?: string;
  created_at: string;
  content_hash?: string;
  extracted_text_length: number;
}

export interface ReviewableMatterOption {
  id: string;
  reference_number: string;
  title: string;
  client_id: string;
  client_name: string;
  jurisdiction: string;
  court: string;
  case_number: string;
  procedural_phase: string;
  opposing_party: string;
  has_memory: boolean;
}

interface DocumentReviewerWorkspaceProps {
  documents: ReviewableDocumentOption[];
  matters: ReviewableMatterOption[];
  initialReviews: DocumentReviewRecord[];
  initialDocumentId?: string | null;
  initialMatterId?: string | null;
  initialReviewId?: string | null;
  migrationPending?: boolean;
}

type IssueFilter =
  | "all"
  | "critico"
  | "advertencia"
  | "info"
  | "resueltas"
  | "pendientes";

function severityBadgeTone(severity: DocumentReviewSeverity) {
  if (severity === "critico") return "danger" as const;
  if (severity === "advertencia") return "warning" as const;
  return "info" as const;
}

function overallStatusTone(status: DocumentReviewRecord["overall_status"]) {
  if (status === "critico" || status === "error") return "danger" as const;
  if (status === "requiere_revision") return "warning" as const;
  if (status === "sin_incidencias") return "success" as const;
  return "info" as const;
}

function isPdfOrDocx(doc: Pick<ReviewableDocumentOption, "mime_type" | "name">) {
  const lower = doc.name.toLowerCase();
  return (
    doc.mime_type === "application/pdf" ||
    lower.endsWith(".pdf") ||
    doc.mime_type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lower.endsWith(".docx")
  );
}

export function DocumentReviewerWorkspace({
  documents: initialDocuments,
  matters,
  initialReviews,
  initialDocumentId = null,
  initialMatterId = null,
  initialReviewId = null,
  migrationPending = false,
}: DocumentReviewerWorkspaceProps) {
  const router = useRouter();
  const [documents, setDocuments] =
    useState<ReviewableDocumentOption[]>(initialDocuments);
  const [reviewsHistory, setReviewsHistory] =
    useState<DocumentReviewRecord[]>(initialReviews);

  // Selección y configuración de nueva revisión
  const [selectedMatterFilter, setSelectedMatterFilter] = useState<string>(
    () => {
      if (initialMatterId) return initialMatterId;
      const doc = initialDocuments.find((d) => d.id === initialDocumentId);
      return doc?.matter_id ?? "";
    }
  );
  const [selectedDocumentId, setSelectedDocumentId] = useState<string>(() => {
    if (
      initialDocumentId &&
      initialDocuments.some((d) => d.id === initialDocumentId && isPdfOrDocx(d))
    ) {
      return initialDocumentId;
    }
    if (initialMatterId) {
      const firstInMatter = initialDocuments.find(
        (d) => d.matter_id === initialMatterId && isPdfOrDocx(d)
      );
      if (firstInMatter) return firstInMatter.id;
    }
    return "";
  });
  const [reviewType, setReviewType] = useState<DocumentReviewType>("completa");
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [anonymizePii, setAnonymizePii] = useState(true);
  const [docSearch, setDocSearch] = useState("");

  // Subida directa de un documento nuevo (PDF / DOCX)
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Estado del informe activo
  const [activeReview, setActiveReview] =
    useState<DocumentReviewRecord | null>(null);
  const [activePages, setActivePages] = useState<ExtractedDocumentPage[]>([]);
  const [activeDocMeta, setActiveDocMeta] = useState<{
    id: string;
    name: string;
    mime_type: string;
  } | null>(null);
  const [loadingReview, setLoadingReview] = useState(false);
  const [runningReview, setRunningReview] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  // Interacción sobre incidencias
  const [issueFilter, setIssueFilter] = useState<IssueFilter>("all");
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [updatingIssueId, setUpdatingIssueId] = useState<string | null>(null);
  const [correctingIssueId, setCorrectingIssueId] = useState<string | null>(
    null
  );
  const [correctionDrafts, setCorrectionDrafts] = useState<
    Record<string, string>
  >({});
  const [correctionRationales, setCorrectionRationales] = useState<
    Record<string, { rationale: string; caution: string }>
  >({});
  const [copiedIssueId, setCopiedIssueId] = useState<string | null>(null);
  const [copiedExplanationIssueId, setCopiedExplanationIssueId] = useState<
    string | null
  >(null);
  const [issueActionError, setIssueActionError] = useState<string | null>(null);

  // Explicaciones IA en línea por incidencia
  const [explainingIssueId, setExplainingIssueId] = useState<string | null>(
    null
  );
  const [issueExplanations, setIssueExplanations] = useState<
    Record<string, LexorExplanationExchange>
  >({});
  const [openExplanations, setOpenExplanations] = useState<
    Record<string, boolean>
  >({});
  const [issueExplanationErrors, setIssueExplanationErrors] = useState<
    Record<string, string | null>
  >({});

  // Lexor IA y exportación DOCX
  const [lexorOpen, setLexorOpen] = useState(false);
  const [lexorFocusedIssueId, setLexorFocusedIssueId] = useState<string | null>(
    null
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<"document" | "issues">("issues");

  // Comparador de revisiones
  const [compareMode, setCompareMode] = useState(false);
  const [compareBaselineId, setCompareBaselineId] = useState<string>("");
  const [compareCurrentId, setCompareCurrentId] = useState<string>("");

  const reviewableDocs = useMemo(
    () => documents.filter(isPdfOrDocx),
    [documents]
  );

  const selectedDoc = useMemo(
    () => reviewableDocs.find((d) => d.id === selectedDocumentId) ?? null,
    [reviewableDocs, selectedDocumentId]
  );

  const effectiveMatterId = selectedDoc?.matter_id || selectedMatterFilter || null;

  const activeMatter = useMemo(
    () => matters.find((m) => m.id === effectiveMatterId) ?? null,
    [matters, effectiveMatterId]
  );

  // Documentos adicionales del expediente disponibles para contraste
  const contrastCandidates = useMemo(() => {
    if (!effectiveMatterId) return [];
    return documents.filter(
      (d) => d.matter_id === effectiveMatterId && d.id !== selectedDocumentId
    );
  }, [documents, effectiveMatterId, selectedDocumentId]);

  // Preseleccionar todos los documentos de contraste del expediente cuando cambia el documento seleccionado
  useEffect(() => {
    setSelectedSourceIds(contrastCandidates.slice(0, 15).map((d) => d.id));
  }, [contrastCandidates]);

  // Cargar revisión inicial si se llega con ?reviewId=...
  useEffect(() => {
    if (!initialReviewId) return;
    void openSavedReview(initialReviewId);
  }, [initialReviewId]);

  const filteredDocList = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return reviewableDocs.filter((d) => {
      if (selectedMatterFilter && d.matter_id !== selectedMatterFilter) {
        return false;
      }
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [reviewableDocs, selectedMatterFilter, docSearch]);

  const filteredHistory = useMemo(() => {
    if (selectedMatterFilter) {
      return reviewsHistory.filter((r) => r.matter_id === selectedMatterFilter);
    }
    return reviewsHistory;
  }, [reviewsHistory, selectedMatterFilter]);

  const activeIssues: DocumentReviewIssue[] = useMemo(
    () => (Array.isArray(activeReview?.issues) ? activeReview.issues : []),
    [activeReview]
  );

  const filteredIssues = useMemo(() => {
    return activeIssues.filter((issue) => {
      if (issueFilter === "critico") return issue.severity === "critico";
      if (issueFilter === "advertencia")
        return issue.severity === "advertencia";
      if (issueFilter === "info") return issue.severity === "info";
      if (issueFilter === "resueltas")
        return issue.status === "resuelta" || issue.status === "descartada";
      if (issueFilter === "pendientes")
        return issue.status === "pendiente" || issue.status === "revisada";
      return true;
    });
  }, [activeIssues, issueFilter]);

  const groupedIssues = useMemo(() => {
    const groups: Array<{
      category: DocumentReviewCategory;
      label: string;
      items: DocumentReviewIssue[];
    }> = [];
    for (const cat of REVIEW_CATEGORY_VALUES) {
      const items = filteredIssues.filter((i) => i.category === cat);
      if (items.length > 0) {
        groups.push({
          category: cat,
          label: REVIEW_CATEGORY_LABELS[cat],
          items,
        });
      }
    }
    return groups;
  }, [filteredIssues]);

  const selectedIssue = useMemo(
    () =>
      activeIssues.find((i) => i.id === selectedIssueId) ??
      filteredIssues[0] ??
      null,
    [activeIssues, filteredIssues, selectedIssueId]
  );

  const selectedIssueIdx = useMemo(() => {
    if (!selectedIssue) return -1;
    return filteredIssues.findIndex((i) => i.id === selectedIssue.id);
  }, [filteredIssues, selectedIssue]);

  const acceptedIssuesForExport = useMemo(
    () =>
      activeIssues.filter(
        (i) =>
          typeof i.accepted_correction === "string" &&
          i.accepted_correction.trim().length > 0
      ),
    [activeIssues]
  );

  const comparisonResult = useMemo(() => {
    if (!compareMode || !compareBaselineId || !compareCurrentId) return null;
    const base = reviewsHistory.find((r) => r.id === compareBaselineId);
    const curr = reviewsHistory.find((r) => r.id === compareCurrentId);
    if (!base || !curr) return null;
    return {
      base,
      curr,
      diff: compareDocumentReviews(
        Array.isArray(base.issues) ? base.issues : [],
        Array.isArray(curr.issues) ? curr.issues : [],
        base.id,
        curr.id
      ),
    };
  }, [compareMode, compareBaselineId, compareCurrentId, reviewsHistory]);

  async function handleDirectFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".pdf") && !lower.endsWith(".docx")) {
      setUploadError(
        "Solo se admiten archivos PDF o Word (.docx) en el Revisor inteligente."
      );
      return;
    }

    setUploadingFile(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", file.name);
      fd.append("category", "escrito");
      if (effectiveMatterId) {
        fd.append("matterId", effectiveMatterId);
        const m = matters.find((x) => x.id === effectiveMatterId);
        if (m?.client_id) fd.append("clientId", m.client_id);
      }

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        document?: {
          id: string;
          name: string;
          category: DocumentCategory;
          mime_type: string;
          size_bytes: number;
          matter_id: string | null;
          client_id: string | null;
          folder?: string;
          created_at: string;
          content_hash?: string;
          extracted_text?: string;
        };
        error?: string;
      };
      if (!res.ok || !data.ok || !data.document) {
        setUploadError(data.error ?? "No se pudo subir el documento.");
        return;
      }

      const newOpt: ReviewableDocumentOption = {
        id: data.document.id,
        name: data.document.name,
        category: data.document.category,
        mime_type: data.document.mime_type,
        size_bytes: data.document.size_bytes,
        matter_id: data.document.matter_id,
        client_id: data.document.client_id,
        folder: data.document.folder,
        created_at: data.document.created_at,
        content_hash: data.document.content_hash,
        extracted_text_length: (data.document.extracted_text ?? "").length,
      };
      setDocuments((prev) => [newOpt, ...prev]);
      setSelectedDocumentId(newOpt.id);
      router.refresh();
    } catch {
      setUploadError("Error de conexión al subir el archivo.");
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleStartReview() {
    if (!selectedDocumentId || runningReview) return;
    setRunningReview(true);
    setRunError(null);
    setIssueActionError(null);

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: selectedDocumentId,
          matterId: effectiveMatterId,
          reviewType,
          sourceDocumentIds: effectiveMatterId ? selectedSourceIds : [],
          anonymize: anonymizePii,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        review?: DocumentReviewRecord;
        pages?: ExtractedDocumentPage[];
        error?: string;
      };

      if (!res.ok || !data.ok || !data.review) {
        setRunError(
          data.error ??
            "No se pudo completar la revisión del escrito. Inténtalo de nuevo."
        );
        return;
      }

      setActiveReview(data.review);
      setActivePages(data.pages ?? []);
      setActiveDocMeta(
        selectedDoc
          ? {
              id: selectedDoc.id,
              name: selectedDoc.name,
              mime_type: selectedDoc.mime_type,
            }
          : {
              id: data.review.document_id,
              name: data.review.document_name,
              mime_type: data.review.document_name.toLowerCase().endsWith(".docx")
                ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                : "application/pdf",
            }
      );
      setSelectedIssueId(data.review.issues[0]?.id ?? null);
      setIssueFilter("all");
      setIssueExplanations({});
      setOpenExplanations({});
      setIssueExplanationErrors({});
      setExplainingIssueId(null);
      setReviewsHistory((prev) => [
        data.review!,
        ...prev.filter((r) => r.id !== data.review!.id),
      ]);
      setLexorOpen(false);
      setLexorFocusedIssueId(null);
      router.refresh();
    } catch {
      setRunError(
        "Error de conexión durante el análisis del escrito. No se ha guardado una revisión parcial."
      );
    } finally {
      setRunningReview(false);
    }
  }

  async function openSavedReview(reviewId: string) {
    setLoadingReview(true);
    setRunError(null);
    setIssueActionError(null);
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(reviewId)}`);
      const data = (await res.json()) as {
        ok?: boolean;
        review?: DocumentReviewRecord;
        pages?: ExtractedDocumentPage[];
        document?: { id: string; name: string; mime_type: string } | null;
        relatedReviews?: DocumentReviewRecord[];
        error?: string;
      };
      if (!res.ok || !data.ok || !data.review) {
        setRunError(data.error ?? "No se pudo cargar la revisión seleccionada.");
        return;
      }
      setActiveReview(data.review);
      setActivePages(data.pages ?? []);
      setActiveDocMeta(
        data.document ?? {
          id: data.review.document_id,
          name: data.review.document_name,
          mime_type: data.review.document_name.toLowerCase().endsWith(".docx")
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "application/pdf",
        }
      );
      setSelectedIssueId(data.review.issues[0]?.id ?? null);
      setIssueFilter("all");
      setIssueExplanations({});
      setOpenExplanations({});
      setIssueExplanationErrors({});
      setExplainingIssueId(null);
      setLexorOpen(false);
      setLexorFocusedIssueId(null);
      if (data.relatedReviews && data.relatedReviews.length > 0) {
        setReviewsHistory((prev) => {
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const rr of data.relatedReviews!) map.set(rr.id, rr);
          return Array.from(map.values()).sort(
            (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)
          );
        });
      }
    } catch {
      setRunError("Error de conexión al abrir el informe de revisión.");
    } finally {
      setLoadingReview(false);
    }
  }

  async function patchIssue(
    issueId: string,
    payload: {
      status?: DocumentReviewIssueStatus;
      proposed_correction?: string | null;
      accepted_correction?: string | null;
    }
  ) {
    if (!activeReview) return;
    setUpdatingIssueId(issueId);
    setIssueActionError(null);
    try {
      const res = await fetch(
        `/api/reviews/${encodeURIComponent(activeReview.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ issueId, ...payload }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        review?: DocumentReviewRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.review) {
        setIssueActionError(
          data.error ?? "No se pudo actualizar la incidencia."
        );
        return;
      }
      setActiveReview(data.review);
      setReviewsHistory((prev) =>
        prev.map((r) => (r.id === data.review!.id ? data.review! : r))
      );
    } catch {
      setIssueActionError("Error de conexión al actualizar la incidencia.");
    } finally {
      setUpdatingIssueId(null);
    }
  }

  async function handleGenerateCorrection(issue: DocumentReviewIssue) {
    if (!activeReview || correctingIssueId) return;
    setCorrectingIssueId(issue.id);
    setIssueActionError(null);
    try {
      const res = await fetch(
        `/api/reviews/${encodeURIComponent(activeReview.id)}/correct`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ issueId: issue.id }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        proposedText?: string;
        rationale?: string;
        cautionNote?: string;
        review?: DocumentReviewRecord;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.proposedText) {
        setIssueActionError(
          data.error ?? "No se pudo generar la propuesta de corrección."
        );
        return;
      }
      setCorrectionDrafts((prev) => ({
        ...prev,
        [issue.id]: data.proposedText!,
      }));
      setCorrectionRationales((prev) => ({
        ...prev,
        [issue.id]: {
          rationale: data.rationale ?? "",
          caution: data.cautionNote ?? "",
        },
      }));
      if (data.review) {
        setActiveReview(data.review);
      }
    } catch {
      setIssueActionError("Error de conexión al solicitar corrección a Lexor IA.");
    } finally {
      setCorrectingIssueId(null);
    }
  }

  async function handleCopyText(issueId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIssueId(issueId);
      setTimeout(() => {
        setCopiedIssueId((cur) => (cur === issueId ? null : cur));
      }, 1800);
    } catch {
      setIssueActionError("No se pudo copiar al portapapeles.");
    }
  }

  async function handleCopyExplanation(issueId: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedExplanationIssueId(issueId);
      setTimeout(() => {
        setCopiedExplanationIssueId((cur) => (cur === issueId ? null : cur));
      }, 1800);
    } catch {
      setIssueActionError("No se pudo copiar la explicación al portapapeles.");
    }
  }

  async function handleExplainIssue(
    issue: DocumentReviewIssue,
    options?: { force?: boolean }
  ) {
    if (!activeReview) return;
    const force = Boolean(options?.force);
    const existing = issueExplanations[issue.id];

    // Si ya existe explicación y no se pidió regenerar, alternar su visibilidad
    if (existing && !force) {
      setOpenExplanations((prev) => ({
        ...prev,
        [issue.id]: !prev[issue.id],
      }));
      return;
    }

    if (explainingIssueId) return;

    const question = `Explica de forma clara y práctica por qué se ha señalado esta incidencia («${issue.title}»), cuál es su impacto en el escrito y cómo conviene resolverla.`;

    setExplainingIssueId(issue.id);
    setOpenExplanations((prev) => ({ ...prev, [issue.id]: true }));
    setIssueExplanationErrors((prev) => ({ ...prev, [issue.id]: null }));

    try {
      const res = await fetch(
        `/api/reviews/${encodeURIComponent(activeReview.id)}/ask`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question,
            issueId: issue.id,
            history: [],
            saveToLexorHistory: false,
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.answer) {
        setIssueExplanationErrors((prev) => ({
          ...prev,
          [issue.id]:
            data.error ?? "No se pudo generar la explicación de Lexor IA.",
        }));
        return;
      }
      setIssueExplanations((prev) => ({
        ...prev,
        [issue.id]: { question, answer: data.answer! },
      }));
    } catch {
      setIssueExplanationErrors((prev) => ({
        ...prev,
        [issue.id]: "Error de conexión al solicitar explicación a Lexor IA.",
      }));
    } finally {
      setExplainingIssueId(null);
    }
  }

  function navigateIssue(delta: -1 | 1) {
    if (filteredIssues.length === 0) return;
    const nextIdx =
      selectedIssueIdx < 0
        ? 0
        : (selectedIssueIdx + delta + filteredIssues.length) %
          filteredIssues.length;
    setSelectedIssueId(filteredIssues[nextIdx].id);
  }

  // =========================================================================
  // VISTA 1: INFORME INTERACTIVO DIVIDIDO (DOC IZQUIERDA · PANEL DERECHA)
  // =========================================================================
  if (activeReview) {
    const overallMeta = REVIEW_OVERALL_STATUS_META[activeReview.overall_status];
    const stats = activeReview.stats;
    const completedCount = (stats?.resolved ?? 0) + (stats?.dismissed ?? 0);
    const totalCount = stats?.total ?? activeIssues.length;
    const progressPct =
      totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;
    const linkedMatter = matters.find((m) => m.id === activeReview.matter_id);
    const isDocxOriginal =
      activeDocMeta?.mime_type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      activeReview.document_name.toLowerCase().endsWith(".docx");

    return (
      <div className="space-y-4">
        {/* Barra superior de informe */}
        <div className="flex flex-col gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveReview(null)}
                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1 text-xs font-semibold text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Nueva revisión / Historial</span>
              </button>
              <Badge tone={overallStatusTone(activeReview.overall_status)}>
                {overallMeta.label}
              </Badge>
              <Badge tone="neutral">
                {REVIEW_TYPE_META[activeReview.review_type]?.label ??
                  activeReview.review_type}
              </Badge>
              {activeReview.ocr_used && <Badge tone="info">OCR aplicado</Badge>}
              {activeReview.document_version_hash && (
                <span className="font-mono text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                  v.{activeReview.document_version_hash.slice(0, 7)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="truncate text-lg font-semibold text-[var(--dd-text-primary)]">
                {activeReview.document_name}
              </h1>
              {linkedMatter && (
                <Link
                  href={`/app/expedientes/${linkedMatter.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                >
                  <Briefcase className="h-3.5 w-3.5" />
                  <span>
                    {linkedMatter.reference_number} · {linkedMatter.title}
                  </span>
                </Link>
              )}
              {!activeReview.context_used && (
                <span className="text-xs text-[var(--dd-text-muted)]">
                  Revisión individual sin expediente vinculado
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLexorFocusedIssueId(selectedIssue?.id ?? null);
                setLexorOpen((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border px-3.5 py-2 text-xs font-semibold transition-colors min-h-[38px] ${
                lexorOpen
                  ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                  : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
              <span>Consultar a Lexor IA</span>
            </button>

            <button
              type="button"
              disabled={acceptedIssuesForExport.length === 0}
              onClick={() => setExportModalOpen(true)}
              title={
                acceptedIssuesForExport.length === 0
                  ? "Acepta al menos una propuesta de corrección para generar la copia DOCX"
                  : "Revisar cambios aceptados y descargar copia DOCX sin modificar el original"
              }
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-45 min-h-[38px]"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              <span>
                Copia DOCX revisada ({acceptedIssuesForExport.length})
              </span>
            </button>
          </div>
        </div>

        {/* Selector de pestañas en móvil (< lg) */}
        <div className="grid grid-cols-3 gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobilePane("document")}
            className={`rounded-[var(--dd-radius-sm)] py-2 text-xs font-semibold min-h-[40px] ${
              mobilePane === "document"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)]"
            }`}
          >
            Documento
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("issues")}
            className={`rounded-[var(--dd-radius-sm)] py-2 text-xs font-semibold min-h-[40px] ${
              mobilePane === "issues"
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)]"
            }`}
          >
            Incidencias ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setLexorFocusedIssueId(selectedIssue?.id ?? null);
              setLexorOpen(true);
            }}
            className={`rounded-[var(--dd-radius-sm)] py-2 text-xs font-semibold min-h-[40px] ${
              lexorOpen
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)]"
            }`}
          >
            Lexor IA
          </button>
        </div>

        {/* Área dividida principal */}
        <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
          {/* ZONA IZQUIERDA: Visor del documento */}
          <div
            className={`lg:col-span-6 lg:sticky lg:top-[76px] lg:h-[calc(100dvh-160px)] ${
              mobilePane === "document" ? "block h-[72dvh]" : "hidden lg:block"
            }`}
          >
            <DocumentReviewViewerPane
              documentId={activeDocMeta?.id ?? activeReview.document_id}
              documentName={activeReview.document_name}
              mimeType={
                activeDocMeta?.mime_type ??
                (isDocxOriginal
                  ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  : "application/pdf")
              }
              pages={activePages}
              issues={activeIssues}
              activeIssue={selectedIssue}
              onSelectIssue={(issue) => {
                setSelectedIssueId(issue.id);
                setMobilePane("issues");
              }}
            />
          </div>

          {/* ZONA DERECHA: Panel de revisión */}
          <div
            className={`lg:col-span-6 space-y-4 ${
              mobilePane === "document" ? "hidden lg:block" : "block"
            }`}
          >
            {/* Resumen + Filtros + Incidencias */}
            <div className="space-y-4">
              {/* Tarjeta de resumen */}
              <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIssueFilter("critico")}
                    className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-3 text-left transition-opacity hover:opacity-90"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-danger)]">
                      Crítico
                    </p>
                    <p className="mt-0.5 text-2xl font-bold text-[var(--dd-danger)] tabular-nums">
                      {stats?.critical ?? 0}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIssueFilter("advertencia")}
                    className="rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-3 text-left transition-opacity hover:opacity-90"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-warning)]">
                      Advertencia
                    </p>
                    <p className="mt-0.5 text-2xl font-bold text-[var(--dd-warning)] tabular-nums">
                      {stats?.warning ?? 0}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIssueFilter("info")}
                    className="rounded-[var(--dd-radius-md)] border border-[var(--dd-info-border)] bg-[var(--dd-info-soft)] p-3 text-left transition-opacity hover:opacity-90"
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-info)]">
                      Información
                    </p>
                    <p className="mt-0.5 text-2xl font-bold text-[var(--dd-info)] tabular-nums">
                      {stats?.info ?? 0}
                    </p>
                  </button>
                </div>

                {activeReview.summary && (
                  <p className="text-sm leading-relaxed text-[var(--dd-text-primary)]">
                    {activeReview.summary}
                  </p>
                )}

                {/* Progreso + Escudo PII */}
                <div className="space-y-2 border-t border-[var(--dd-border-subtle)] pt-3">
                  <div className="flex items-center justify-between text-xs text-[var(--dd-text-secondary)] tabular-nums">
                    <span>
                      Progreso de revisión: {completedCount} de {totalCount}{" "}
                      cerradas ({progressPct}%)
                    </span>
                    <span>
                      {activeReview.created_by_name} ·{" "}
                      {formatDateTime(activeReview.created_at)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--dd-surface-raised)]">
                    <div
                      className="h-full bg-[var(--dd-primary)] transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  {activeReview.privacy_summary && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[var(--dd-text-muted)]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--dd-success)]" />
                      <span>{activeReview.privacy_summary}</span>
                    </div>
                  )}
                </div>

                {/* Aviso funcional obligatorio */}
                <div className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-[11px] text-[var(--dd-text-secondary)]">
                  <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                  <span>{LEGAL_REVIEW_DISCLAIMER}</span>
                </div>
              </div>

              {/* Filtros + navegación entre incidencias */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `Todas (${totalCount})` },
                      { id: "critico", label: `Críticas (${stats?.critical ?? 0})` },
                      {
                        id: "advertencia",
                        label: `Advertencias (${stats?.warning ?? 0})`,
                      },
                      { id: "info", label: `Info (${stats?.info ?? 0})` },
                      { id: "resueltas", label: `Resueltas (${completedCount})` },
                      {
                        id: "pendientes",
                        label: `Pendientes (${totalCount - completedCount})`,
                      },
                    ] as Array<{ id: IssueFilter; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setIssueFilter(f.id)}
                      className={`rounded-[var(--dd-radius-full)] px-2.5 py-1 text-xs font-semibold transition-colors ${
                        issueFilter === f.id
                          ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                          : "border border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredIssues.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => navigateIssue(-1)}
                      aria-label="Incidencia anterior"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="px-1.5 text-xs font-medium text-[var(--dd-text-muted)] tabular-nums">
                      {selectedIssueIdx >= 0 ? selectedIssueIdx + 1 : 1} /{" "}
                      {filteredIssues.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigateIssue(1)}
                      aria-label="Incidencia siguiente"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {issueActionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{issueActionError}</span>
                </div>
              )}

              {/* Listado de incidencias agrupadas por categoría */}
              {groupedIssues.length === 0 ? (
                <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-10 text-center space-y-2">
                  <CheckCircle2 className="mx-auto h-7 w-7 text-[var(--dd-success)]" />
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    {activeIssues.length === 0
                      ? "No se han detectado incidencias en esta revisión"
                      : "No hay incidencias en el filtro seleccionado"}
                  </p>
                  <p className="text-xs text-[var(--dd-text-secondary)]">
                    {activeIssues.length === 0
                      ? "Revisa igualmente el escrito completo antes de firmarlo o presentarlo."
                      : "Prueba cambiando el filtro superior para ver el resto de observaciones."}
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {groupedIssues.map((group) => (
                    <section key={group.category} className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                          {group.label}
                        </h2>
                        <span className="text-xs font-semibold text-[var(--dd-text-muted)] tabular-nums">
                          {group.items.length}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {group.items.map((issue) => {
                          const isSelected = selectedIssue?.id === issue.id;
                          const isClosed =
                            issue.status === "resuelta" ||
                            issue.status === "descartada";
                          const draftValue =
                            correctionDrafts[issue.id] ??
                            issue.accepted_correction ??
                            issue.proposed_correction ??
                            "";
                          const rationaleInfo = correctionRationales[issue.id];
                          const isCorrecting = correctingIssueId === issue.id;
                          const isUpdating = updatingIssueId === issue.id;
                          const isExplaining = explainingIssueId === issue.id;
                          const explanationEntry = issueExplanations[issue.id];
                          const explanationError =
                            issueExplanationErrors[issue.id];
                          const isExplanationOpen = Boolean(
                            openExplanations[issue.id] &&
                              (isExplaining ||
                                explanationEntry ||
                                explanationError)
                          );

                          return (
                            <article
                              key={issue.id}
                              onClick={() => setSelectedIssueId(issue.id)}
                              className={`rounded-[var(--dd-radius-lg)] border transition-colors cursor-pointer ${
                                isSelected
                                  ? "border-[var(--dd-primary)] bg-[var(--dd-surface)] ring-1 ring-[var(--dd-primary)]/40"
                                  : "border-[var(--dd-border)] bg-[var(--dd-surface)] hover:border-[var(--dd-border-strong)]"
                              } ${isClosed ? "opacity-75" : ""}`}
                            >
                              {/* Cabecera de incidencia */}
                              <div className="p-4 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge
                                      tone={severityBadgeTone(issue.severity)}
                                    >
                                      {issue.severity === "critico" ? (
                                        <AlertCircle className="mr-1 h-3 w-3 inline" />
                                      ) : issue.severity === "advertencia" ? (
                                        <AlertTriangle className="mr-1 h-3 w-3 inline" />
                                      ) : (
                                        <Info className="mr-1 h-3 w-3 inline" />
                                      )}
                                      {REVIEW_SEVERITY_LABELS[issue.severity]}
                                    </Badge>
                                    <span className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-secondary)] tabular-nums">
                                      Pág. {issue.page}
                                    </span>
                                    <span className="text-[11px] text-[var(--dd-text-muted)]">
                                      {issue.engine === "determinista"
                                        ? "Regla verificada"
                                        : "Lexor IA"}
                                    </span>
                                  </div>

                                  <Badge
                                    tone={
                                      issue.status === "resuelta"
                                        ? "success"
                                        : issue.status === "descartada"
                                        ? "neutral"
                                        : issue.status === "revisada"
                                        ? "primary"
                                        : "warning"
                                    }
                                  >
                                    {REVIEW_ISSUE_STATUS_LABELS[issue.status]}
                                  </Badge>
                                </div>

                                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                                  {issue.title}
                                </h3>

                                <p className="text-xs leading-relaxed text-[var(--dd-text-secondary)]">
                                  {issue.description}
                                </p>

                                {issue.legal_verification_pending && (
                                  <div className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--dd-warning)]">
                                    <Scale className="h-3 w-3" />
                                    <span>
                                      Referencia pendiente de verificación
                                      jurídica
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Detalle expandido al seleccionar */}
                              {isSelected && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]/50 p-4 space-y-3.5 text-xs"
                                >
                                  {/* Evidencia: fragmento exacto + ubicación */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                                      <span>Fragmento del documento</span>
                                      <span className="font-normal normal-case">
                                        {issue.location_hint}
                                      </span>
                                    </div>
                                    <blockquote className="rounded-[var(--dd-radius-md)] border-l-2 border-[var(--dd-primary)] bg-[var(--dd-surface)] px-3 py-2 font-serif text-xs italic text-[var(--dd-text-primary)]">
                                      «{issue.excerpt}»
                                    </blockquote>
                                  </div>

                                  {/* Motivo + Fuente */}
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <div className="space-y-1">
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                                        Motivo de detección
                                      </p>
                                      <p className="text-[var(--dd-text-secondary)] leading-relaxed">
                                        {issue.detection_reason}
                                      </p>
                                    </div>
                                    <div className="space-y-1">
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                                        Fuente de contraste
                                      </p>
                                      <p className="text-[var(--dd-text-secondary)] leading-relaxed">
                                        {issue.source_reference ||
                                          "Análisis interno del propio escrito"}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Acción recomendada */}
                                  <div className="space-y-1">
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                                      Acción recomendada
                                    </p>
                                    <p className="text-[var(--dd-text-primary)] leading-relaxed">
                                      {issue.suggested_fix}
                                    </p>
                                  </div>

                                  {/* Corrección asistida */}
                                  {(draftValue ||
                                    issue.proposed_correction ||
                                    issue.accepted_correction) && (
                                    <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface)] p-3 space-y-2.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                                          <Wand2 className="h-3.5 w-3.5" />
                                          <span>
                                            {issue.accepted_correction
                                              ? "Corrección aceptada (lista para copia DOCX)"
                                              : "Propuesta de corrección (editable)"}
                                          </span>
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleCopyText(
                                              issue.id,
                                              draftValue
                                            )
                                          }
                                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                                        >
                                          {copiedIssueId === issue.id ? (
                                            <>
                                              <Check className="h-3 w-3 text-[var(--dd-success)]" />
                                              <span>Copiado</span>
                                            </>
                                          ) : (
                                            <>
                                              <Copy className="h-3 w-3" />
                                              <span>Copiar texto</span>
                                            </>
                                          )}
                                        </button>
                                      </div>

                                      <textarea
                                        rows={3}
                                        value={draftValue}
                                        onChange={(e) =>
                                          setCorrectionDrafts((prev) => ({
                                            ...prev,
                                            [issue.id]: e.target.value,
                                          }))
                                        }
                                        aria-label="Texto de corrección editable"
                                        className="w-full resize-y rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-2.5 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                                      />

                                      {rationaleInfo?.rationale && (
                                        <p className="text-[11px] text-[var(--dd-text-secondary)]">
                                          <strong>Justificación:</strong>{" "}
                                          {rationaleInfo.rationale}
                                        </p>
                                      )}

                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={
                                            isUpdating || !draftValue.trim()
                                          }
                                          onClick={() =>
                                            void patchIssue(issue.id, {
                                              accepted_correction:
                                                draftValue.trim(),
                                              proposed_correction:
                                                draftValue.trim(),
                                              status: "resuelta",
                                            })
                                          }
                                          className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50"
                                        >
                                          <Check className="h-3.5 w-3.5" />
                                          <span>Aceptar corrección</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isUpdating}
                                          onClick={() => {
                                            setCorrectionDrafts((prev) => {
                                              const next = { ...prev };
                                              delete next[issue.id];
                                              return next;
                                            });
                                            void patchIssue(issue.id, {
                                              accepted_correction: null,
                                              proposed_correction: null,
                                            });
                                          }}
                                          className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-danger)]"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                          <span>Rechazar</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {/* Explicación IA en línea */}
                                  {isExplanationOpen && (
                                    <div
                                      aria-live="polite"
                                      className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-3.5 space-y-2.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-primary)]">
                                          <Sparkles className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                                          <span>Explicación de Lexor IA</span>
                                        </span>
                                        <div className="flex items-center gap-2">
                                          {explanationEntry && !isExplaining && (
                                            <>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  void handleCopyExplanation(
                                                    issue.id,
                                                    explanationEntry.answer
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dd-text-secondary)] transition-colors hover:text-[var(--dd-primary)]"
                                              >
                                                {copiedExplanationIssueId ===
                                                issue.id ? (
                                                  <>
                                                    <Check className="h-3 w-3 text-[var(--dd-success)]" />
                                                    <span>Copiado</span>
                                                  </>
                                                ) : (
                                                  <>
                                                    <Copy className="h-3 w-3" />
                                                    <span>Copiar</span>
                                                  </>
                                                )}
                                              </button>
                                              <button
                                                type="button"
                                                disabled={Boolean(
                                                  explainingIssueId
                                                )}
                                                onClick={() =>
                                                  void handleExplainIssue(
                                                    issue,
                                                    { force: true }
                                                  )
                                                }
                                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--dd-text-secondary)] transition-colors hover:text-[var(--dd-text-primary)] disabled:opacity-50"
                                              >
                                                <RefreshCw className="h-3 w-3" />
                                                <span>Regenerar</span>
                                              </button>
                                            </>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setOpenExplanations((prev) => ({
                                                ...prev,
                                                [issue.id]: false,
                                              }))
                                            }
                                            aria-label="Ocultar explicación de Lexor IA"
                                            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                                          >
                                            <X className="h-3.5 w-3.5" />
                                          </button>
                                        </div>
                                      </div>

                                      {isExplaining ? (
                                        <div className="flex items-center gap-2 py-1 text-xs text-[var(--dd-text-secondary)]">
                                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                                          <span>
                                            Analizando el fragmento y las fuentes del expediente…
                                          </span>
                                        </div>
                                      ) : explanationError ? (
                                        <div
                                          role="alert"
                                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2 text-xs text-[var(--dd-danger)]"
                                        >
                                          <span className="flex items-center gap-1.5">
                                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                            <span>{explanationError}</span>
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleExplainIssue(issue, {
                                                force: true,
                                              })
                                            }
                                            className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-surface-hover)]"
                                          >
                                            Reintentar
                                          </button>
                                        </div>
                                      ) : explanationEntry ? (
                                        <>
                                          <FormattedAiText
                                            text={explanationEntry.answer}
                                          />
                                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dd-border-subtle)] pt-2.5">
                                            <span className="text-[11px] text-[var(--dd-text-muted)]">
                                              ¿Necesitas profundizar o pedir otra redacción?
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setLexorFocusedIssueId(issue.id);
                                                setLexorOpen(true);
                                              }}
                                              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)] hover:bg-[var(--dd-surface-hover)]"
                                            >
                                              <MessageSquare className="h-3 w-3 text-[var(--dd-primary)]" />
                                              <span>
                                                Seguir preguntando a Lexor IA
                                              </span>
                                            </button>
                                          </div>
                                        </>
                                      ) : null}
                                    </div>
                                  )}

                                  {/* Barra de acciones de la incidencia */}
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--dd-border-subtle)]">
                                    <button
                                      type="button"
                                      disabled={isCorrecting}
                                      onClick={() =>
                                        void handleGenerateCorrection(issue)
                                      }
                                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] bg-[var(--dd-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50 min-h-[34px]"
                                    >
                                      {isCorrecting ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      ) : (
                                        <Wand2 className="h-3.5 w-3.5" />
                                      )}
                                      <span>Corregir con Lexor IA</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        Boolean(explainingIssueId) &&
                                        !explanationEntry
                                      }
                                      aria-expanded={isExplanationOpen}
                                      onClick={() =>
                                        void handleExplainIssue(issue)
                                      }
                                      className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 min-h-[34px] ${
                                        isExplanationOpen && explanationEntry
                                          ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                                          : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                                      }`}
                                    >
                                      {isExplaining ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--dd-primary)]" />
                                      ) : (
                                        <MessageSquare className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                                      )}
                                      <span>
                                        {isExplaining
                                          ? "Explicando…"
                                          : isExplanationOpen &&
                                            explanationEntry
                                          ? "Ocultar explicación"
                                          : explanationEntry
                                          ? "Ver explicación IA"
                                          : "Explicación IA"}
                                      </span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isUpdating}
                                      onClick={() =>
                                        void patchIssue(issue.id, {
                                          status: "revisada",
                                        })
                                      }
                                      className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                                        issue.status === "revisada"
                                          ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                                          : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                                      }`}
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      <span>Revisada</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isUpdating}
                                      onClick={() =>
                                        void patchIssue(issue.id, {
                                          status: "resuelta",
                                        })
                                      }
                                      className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                                        issue.status === "resuelta"
                                          ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                                          : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-success)]"
                                      }`}
                                    >
                                      <CheckCheck className="h-3.5 w-3.5" />
                                      <span>Resuelta</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={isUpdating}
                                      onClick={() =>
                                        void patchIssue(issue.id, {
                                          status: "descartada",
                                        })
                                      }
                                      className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs font-medium min-h-[34px] ${
                                        issue.status === "descartada"
                                          ? "border-[var(--dd-border-strong)] bg-[var(--dd-surface-hover)] text-[var(--dd-text-primary)]"
                                          : "border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                                      }`}
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      <span>Descartar</span>
                                    </button>
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <DocumentReviewLexorDrawer
          key={activeReview.id}
          open={lexorOpen}
          reviewId={activeReview.id}
          documentName={activeReview.document_name}
          focusedIssue={
            activeIssues.find((i) => i.id === lexorFocusedIssueId) ?? null
          }
          initialExchange={
            lexorFocusedIssueId
              ? issueExplanations[lexorFocusedIssueId] ?? null
              : null
          }
          onClearFocus={() => setLexorFocusedIssueId(null)}
          onClose={() => setLexorOpen(false)}
        />

        <DocumentReviewExportModal
          open={exportModalOpen}
          reviewId={activeReview.id}
          documentName={activeReview.document_name}
          isDocxOriginal={isDocxOriginal}
          acceptedIssues={acceptedIssuesForExport}
          onClose={() => setExportModalOpen(false)}
          onSavedCopy={() => router.refresh()}
        />
      </div>
    );
  }

  // =========================================================================
  // VISTA 2: CONFIGURACIÓN DE NUEVA REVISIÓN + HISTORIAL Y COMPARADOR
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--dd-primary-text-on-soft)]">
              <FileSearch className="h-3.5 w-3.5" />
              <span>Revisión documental jurídica con IA</span>
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Revisor inteligente de escritos
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Contrasta tus escritos PDF o DOCX con el expediente en Lexora antes
            de presentarlos: detecta discrepancias de partes, autos, fechas,
            importes, anexos no localizados, campos pendientes y referencias
            jurídicas con evidencia verificable.
          </p>
        </div>

        {activeMatter && (
          <Link
            href={`/app/expedientes/${activeMatter.id}?tab=documentos`}
            className="inline-flex items-center gap-1.5 self-start rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Volver al expediente {activeMatter.reference_number}</span>
          </Link>
        )}
      </div>

      {migrationPending && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-xs text-[var(--dd-warning)]"
        >
          Aviso de despliegue: ejecuta la migración{" "}
          <code className="font-mono font-semibold">
            supabase/migrations/011_document_reviews.sql
          </code>{" "}
          en Supabase SQL Editor para activar el guardado y el historial de
          revisiones.
        </div>
      )}

      {(runError || uploadError) && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{runError || uploadError}</span>
        </div>
      )}

      {loadingReview && (
        <div className="flex items-center gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-3 text-sm text-[var(--dd-text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--dd-primary)]" />
          <span>Cargando informe de revisión y páginas del documento…</span>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Columna izquierda: Selección de documento + Fuentes + Configuración */}
        <div className="min-w-0 space-y-5 xl:col-span-7">
          {/* Paso 1: Documento a revisar */}
          <section className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  1. Selecciona o sube el escrito a revisar
                </h2>
                <p className="text-xs text-[var(--dd-text-muted)]">
                  Formatos compatibles: PDF (incluyendo escaneados con OCR) y
                  Word (.docx).
                </p>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:opacity-90 min-h-[38px]">
                {uploadingFile ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{uploadingFile ? "Subiendo..." : "Subir PDF / DOCX"}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={uploadingFile}
                  onChange={handleDirectFileUpload}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="rev-matter-filter"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Expediente (contexto automático)
                </label>
                <select
                  id="rev-matter-filter"
                  value={selectedMatterFilter}
                  onChange={(e) => {
                    const nextMatter = e.target.value;
                    setSelectedMatterFilter(nextMatter);
                    if (nextMatter) {
                      const first = reviewableDocs.find(
                        (d) => d.matter_id === nextMatter
                      );
                      setSelectedDocumentId(first?.id ?? "");
                    }
                  }}
                  className="w-full max-w-full min-w-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
                >
                  <option value="">
                    Todos los documentos (o revisión individual)
                  </option>
                  {matters.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.reference_number} · {m.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0 space-y-1">
                <label
                  htmlFor="rev-doc-search"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Filtrar por nombre de documento
                </label>
                <input
                  id="rev-doc-search"
                  type="search"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Ej.: Demanda, Contestación, Recurso..."
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[40px]"
                />
              </div>
            </div>

            {filteredDocList.length === 0 ? (
              <div className="rounded-[var(--dd-radius-md)] border border-dashed border-[var(--dd-border)] bg-[var(--dd-surface-raised)]/50 px-4 py-8 text-center text-xs text-[var(--dd-text-secondary)]">
                No hay archivos PDF o DOCX en este filtro. Sube un escrito nuevo
                con el botón superior o cambia de expediente.
              </div>
            ) : (
              <div className="max-h-[240px] divide-y divide-[var(--dd-border-subtle)] overflow-y-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)]/30">
                {filteredDocList.map((doc) => {
                  const selected = doc.id === selectedDocumentId;
                  const linked = matters.find((m) => m.id === doc.matter_id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDocumentId(doc.id);
                        if (doc.matter_id) setSelectedMatterFilter(doc.matter_id);
                      }}
                      className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        selected
                          ? "bg-[var(--dd-primary-soft)]"
                          : "hover:bg-[var(--dd-surface-hover)]/60"
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            selected
                              ? "text-[var(--dd-primary)]"
                              : "text-[var(--dd-text-muted)]"
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--dd-text-primary)]">
                            {doc.name}
                          </p>
                          <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                            {formatShortDate(doc.created_at)} ·{" "}
                            {formatBytes(doc.size_bytes)}
                            {linked ? ` · ${linked.reference_number}` : " · Individual"}
                          </p>
                        </div>
                      </div>
                      {selected && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Contexto automático del expediente + documentos adicionales de contraste */}
            {activeMatter ? (
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-[var(--dd-primary)]" />
                    <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                      Contexto automático: {activeMatter.reference_number} ·{" "}
                      {activeMatter.title}
                    </p>
                  </div>
                  <Badge tone="primary">Contraste activo</Badge>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] text-[var(--dd-text-secondary)]">
                  <span className="rounded bg-[var(--dd-surface)] px-2 py-0.5 border border-[var(--dd-border)]">
                    Cliente: {activeMatter.client_name}
                  </span>
                  {activeMatter.case_number && (
                    <span className="rounded bg-[var(--dd-surface)] px-2 py-0.5 border border-[var(--dd-border)] font-mono">
                      Autos: {activeMatter.case_number}
                    </span>
                  )}
                  {activeMatter.court && (
                    <span className="rounded bg-[var(--dd-surface)] px-2 py-0.5 border border-[var(--dd-border)]">
                      {activeMatter.court}
                    </span>
                  )}
                  <span className="rounded bg-[var(--dd-surface)] px-2 py-0.5 border border-[var(--dd-border)]">
                    {JURISDICTION_LABELS[
                      activeMatter.jurisdiction as keyof typeof JURISDICTION_LABELS
                    ] ?? activeMatter.jurisdiction}
                  </span>
                  {activeMatter.has_memory && (
                    <span className="rounded bg-[var(--dd-surface)] px-2 py-0.5 border border-[var(--dd-border)] text-[var(--dd-primary-text-on-soft)]">
                      Memoria IA incluida
                    </span>
                  )}
                </div>

                {contrastCandidates.length > 0 && (
                  <div className="space-y-2 border-t border-[var(--dd-border-subtle)] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--dd-text-primary)]">
                        Documentos del expediente para contraste y anexos (
                        {selectedSourceIds.length}/{contrastCandidates.length})
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedSourceIds(
                              contrastCandidates.slice(0, 15).map((d) => d.id)
                            )
                          }
                          className="font-semibold text-[var(--dd-primary)] hover:underline"
                        >
                          Todos
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedSourceIds([])}
                          className="text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                        >
                          Ninguno
                        </button>
                      </div>
                    </div>

                    <div className="max-h-[140px] space-y-1.5 overflow-y-auto pr-1">
                      {contrastCandidates.map((cand) => {
                        const checked = selectedSourceIds.includes(cand.id);
                        return (
                          <label
                            key={cand.id}
                            className="flex items-center gap-2 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs cursor-pointer hover:bg-[var(--dd-surface-hover)]/40"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedSourceIds((prev) =>
                                  prev.includes(cand.id)
                                    ? prev.filter((x) => x !== cand.id)
                                    : [...prev, cand.id]
                                )
                              }
                              className="h-3.5 w-3.5 rounded accent-[var(--dd-primary)]"
                            />
                            <span className="truncate flex-1 text-[var(--dd-text-primary)]">
                              {cand.name}
                            </span>
                            {cand.folder && (
                              <span className="text-[10px] text-[var(--dd-text-muted)]">
                                {cand.folder}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-xs text-[var(--dd-text-secondary)]">
                <Info className="h-4 w-4 shrink-0 text-[var(--dd-info)]" />
                <span>
                  Sin expediente vinculado: se ejecutará una{" "}
                  <strong>revisión individual</strong> (coherencia interna,
                  cantidades, fechas, anexos, redacción y referencias
                  jurídicas).
                </span>
              </div>
            )}
          </section>

          {/* Paso 2: Configuración del tipo de revisión */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                2. Configura el tipo de revisión
              </h2>
              <p className="text-xs text-[var(--dd-text-muted)]">
                La revisión completa combina reglas deterministas y análisis
                estructurado con Lexor IA.
              </p>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {REVIEW_TYPE_VALUES.map((typeKey) => {
                const meta = REVIEW_TYPE_META[typeKey];
                const active = reviewType === typeKey;
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => setReviewType(typeKey)}
                    className={`rounded-[var(--dd-radius-md)] border p-3.5 text-left transition-colors ${
                      active
                        ? "border-[var(--dd-primary)] bg-[var(--dd-primary-soft)]"
                        : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)]/60 hover:border-[var(--dd-border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--dd-text-primary)]">
                        {meta.label}
                      </span>
                      {typeKey === "completa" && (
                        <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]">
                          Predeterminada
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--dd-text-secondary)]">
                      {meta.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--dd-border-subtle)] pt-4">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={anonymizePii}
                  onChange={(e) => setAnonymizePii(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--dd-primary)]"
                />
                <ShieldCheck className="h-4 w-4 text-[var(--dd-success)]" />
                <span>
                  Escudo PII activo (pseudonimiza nombres, DNI/CIF, emails e
                  IBAN antes de enviar a IA)
                </span>
              </label>

              <button
                type="button"
                disabled={!selectedDocumentId || runningReview}
                onClick={() => void handleStartReview()}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] disabled:opacity-50 min-h-[44px]"
              >
                {runningReview ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Analizando escrito y contrastando…</span>
                  </>
                ) : (
                  <>
                    <BookOpenCheck className="h-4 w-4" />
                    <span>Iniciar revisión inteligente</span>
                  </>
                )}
              </button>
            </div>

            <p className="text-[11px] text-[var(--dd-text-muted)]">
              {LEGAL_REVIEW_DISCLAIMER}
            </p>
          </section>
        </div>

        {/* Columna derecha: Historial de revisiones y comparador */}
        <div className="min-w-0 space-y-4 xl:col-span-5">
          <section className="min-w-0 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--dd-primary)]" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Historial de revisiones ({filteredHistory.length})
                </h2>
              </div>

              {filteredHistory.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    setCompareMode((prev) => !prev);
                    if (!compareBaselineId && filteredHistory.length >= 2) {
                      setCompareCurrentId(filteredHistory[0].id);
                      setCompareBaselineId(filteredHistory[1].id);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-semibold ${
                    compareMode
                      ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  <GitCompare className="h-3.5 w-3.5" />
                  <span>{compareMode ? "Cerrar comparador" : "Comparar"}</span>
                </button>
              )}
            </div>

            {/* Comparador de dos revisiones */}
            {compareMode && filteredHistory.length >= 2 && (
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-3.5 space-y-3 text-xs">
                <p className="font-semibold text-[var(--dd-text-primary)]">
                  Comparar dos revisiones
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={compareBaselineId}
                    onChange={(e) => setCompareBaselineId(e.target.value)}
                    aria-label="Revisión anterior"
                    className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)]"
                  >
                    {filteredHistory.map((r) => (
                      <option key={r.id} value={r.id}>
                        Ant.: {r.document_name.slice(0, 26)} (
                        {formatShortDate(r.created_at)})
                      </option>
                    ))}
                  </select>
                  <select
                    value={compareCurrentId}
                    onChange={(e) => setCompareCurrentId(e.target.value)}
                    aria-label="Revisión posterior"
                    className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs text-[var(--dd-text-primary)]"
                  >
                    {filteredHistory.map((r) => (
                      <option key={r.id} value={r.id}>
                        Act.: {r.document_name.slice(0, 26)} (
                        {formatShortDate(r.created_at)})
                      </option>
                    ))}
                  </select>
                </div>

                {comparisonResult && (
                  <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
                    <div className="rounded border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-2 text-center">
                      <p className="text-[10px] font-semibold uppercase text-[var(--dd-success)]">
                        Subsanadas
                      </p>
                      <p className="text-lg font-bold text-[var(--dd-success)]">
                        {comparisonResult.diff.resolvedCount}
                      </p>
                    </div>
                    <div className="rounded border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-2 text-center">
                      <p className="text-[10px] font-semibold uppercase text-[var(--dd-warning)]">
                        Persistentes
                      </p>
                      <p className="text-lg font-bold text-[var(--dd-warning)]">
                        {comparisonResult.diff.persistingCount}
                      </p>
                    </div>
                    <div className="rounded border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-2 text-center">
                      <p className="text-[10px] font-semibold uppercase text-[var(--dd-danger)]">
                        Nuevas
                      </p>
                      <p className="text-lg font-bold text-[var(--dd-danger)]">
                        {comparisonResult.diff.newCount}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {filteredHistory.length === 0 ? (
              <div className="rounded-[var(--dd-radius-md)] border border-dashed border-[var(--dd-border)] px-4 py-8 text-center space-y-1.5">
                <FileSearch className="mx-auto h-6 w-6 text-[var(--dd-text-muted)]" />
                <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                  Todavía no hay revisiones guardadas
                </p>
                <p className="text-[11px] text-[var(--dd-text-secondary)]">
                  Cada análisis genera un informe independiente conservando la
                  trazabilidad por versión del documento.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border)]">
                {filteredHistory.map((rev) => {
                  const st = rev.stats;
                  const linked = matters.find((m) => m.id === rev.matter_id);
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => void openSavedReview(rev.id)}
                      className="flex w-full items-start justify-between gap-3 p-3.5 text-left transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-semibold text-[var(--dd-text-primary)]">
                            {rev.document_name}
                          </span>
                          {rev.document_version_hash && (
                            <span className="font-mono text-[10px] text-[var(--dd-text-muted)]">
                              v.{rev.document_version_hash.slice(0, 6)}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                          {formatDateTime(rev.created_at)} ·{" "}
                          {REVIEW_TYPE_META[rev.review_type]?.label ??
                            rev.review_type}
                          {linked ? ` · ${linked.reference_number}` : ""}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 tabular-nums">
                          <span className="rounded bg-[var(--dd-danger-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dd-danger)]">
                            {st?.critical ?? 0} críticas
                          </span>
                          <span className="rounded bg-[var(--dd-warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dd-warning)]">
                            {st?.warning ?? 0} adv.
                          </span>
                          <span className="rounded bg-[var(--dd-info-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dd-info)]">
                            {st?.info ?? 0} info
                          </span>
                          {(st?.resolved ?? 0) > 0 && (
                            <span className="rounded bg-[var(--dd-success-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dd-success)]">
                              {st?.resolved} resueltas
                            </span>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--dd-text-muted)]" />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
