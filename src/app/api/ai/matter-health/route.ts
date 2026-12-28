import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import { loadSingleMatterHealth } from "@/lib/legal/matter-health-server";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";
import type { Priority } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export interface MatterHealthAiAnalysis {
  naturalExplanation: string;
  issuesSummary: string[];
  prioritizedActions: Array<{
    step: number;
    title: string;
    reason: string;
    urgency: "alta" | "media" | "baja";
  }>;
  proposedTasks: Array<{
    title: string;
    priority: Priority;
    dueDate: string;
    reason: string;
  }>;
  clientMessageDraft: {
    recommended: boolean;
    subject: string;
    body: string;
    reason: string;
  } | null;
  disclaimer: string;
}

const VALID_PRIORITIES = new Set<Priority>([
  "baja",
  "media",
  "alta",
  "urgente",
]);

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(cleaned.slice(start, end + 1));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sanitizeAiAnalysis(
  raw: Record<string, unknown> | null,
  fallbackExplanation: string,
  todayIso: string,
  isEn: boolean
): MatterHealthAiAnalysis {
  const defaultDisclaimer = isEn
    ? "Advisory AI analysis based exclusively on the records currently stored in Lexora. Review every detail before creating tasks or messaging the client."
    : "Análisis orientativo generado exclusivamente con los datos reales registrados en Lexora. Revisa cada propuesta antes de crear tareas o contactar con el cliente.";

  if (!raw) {
    return {
      naturalExplanation: fallbackExplanation,
      issuesSummary: [],
      prioritizedActions: [],
      proposedTasks: [],
      clientMessageDraft: null,
      disclaimer: defaultDisclaimer,
    };
  }

  const naturalExplanation =
    typeof raw.naturalExplanation === "string" && raw.naturalExplanation.trim()
      ? raw.naturalExplanation.trim()
      : fallbackExplanation;

  const issuesSummary = Array.isArray(raw.issuesSummary)
    ? raw.issuesSummary
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
        .slice(0, 8)
    : [];

  const prioritizedActions = Array.isArray(raw.prioritizedActions)
    ? raw.prioritizedActions
        .map((item, index) => {
          if (!item || typeof item !== "object") return null;
          const rec = item as Record<string, unknown>;
          const title = typeof rec.title === "string" ? rec.title.trim() : "";
          const reason = typeof rec.reason === "string" ? rec.reason.trim() : "";
          if (!title) return null;
          const rawUrgency =
            typeof rec.urgency === "string" ? rec.urgency.toLowerCase() : "media";
          const urgency: "alta" | "media" | "baja" =
            rawUrgency === "alta" || rawUrgency === "high"
              ? "alta"
              : rawUrgency === "baja" || rawUrgency === "low"
              ? "baja"
              : "media";
          return {
            step:
              typeof rec.step === "number" && Number.isFinite(rec.step)
                ? Math.max(1, Math.round(rec.step))
                : index + 1,
            title,
            reason,
            urgency,
          };
        })
        .filter(
          (
            x
          ): x is {
            step: number;
            title: string;
            reason: string;
            urgency: "alta" | "media" | "baja";
          } => x !== null
        )
        .slice(0, 6)
    : [];

  const proposedTasks = Array.isArray(raw.proposedTasks)
    ? raw.proposedTasks
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const rec = item as Record<string, unknown>;
          const title = typeof rec.title === "string" ? rec.title.trim() : "";
          if (!title) return null;
          const rawPriority =
            typeof rec.priority === "string"
              ? (rec.priority.toLowerCase() as Priority)
              : "media";
          const priority: Priority = VALID_PRIORITIES.has(rawPriority)
            ? rawPriority
            : "media";
          const rawDue =
            typeof rec.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rec.dueDate.trim())
              ? rec.dueDate.trim()
              : todayIso;
          const reason = typeof rec.reason === "string" ? rec.reason.trim() : "";
          return {
            title: title.slice(0, 140),
            priority,
            dueDate: rawDue,
            reason: reason.slice(0, 300),
          };
        })
        .filter(
          (
            x
          ): x is {
            title: string;
            priority: Priority;
            dueDate: string;
            reason: string;
          } => x !== null
        )
        .slice(0, 4)
    : [];

  let clientMessageDraft: MatterHealthAiAnalysis["clientMessageDraft"] = null;
  if (raw.clientMessageDraft && typeof raw.clientMessageDraft === "object") {
    const draft = raw.clientMessageDraft as Record<string, unknown>;
    const body = typeof draft.body === "string" ? draft.body.trim() : "";
    const recommended = Boolean(draft.recommended) && body.length > 0;
    if (recommended) {
      clientMessageDraft = {
        recommended: true,
        subject:
          typeof draft.subject === "string" ? draft.subject.trim().slice(0, 160) : "",
        body: body.slice(0, 2000),
        reason:
          typeof draft.reason === "string" ? draft.reason.trim().slice(0, 240) : "",
      };
    }
  }

  return {
    naturalExplanation,
    issuesSummary,
    prioritizedActions,
    proposedTasks,
    clientMessageDraft,
    disclaimer: defaultDisclaimer,
  };
}

export async function POST(request: Request) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta configurar la variable secreta GEMINI_API_KEY en el servidor para activar el análisis con Lexor IA.",
        },
        { status: 503 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Tu sesión ha expirado." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Análisis reservado al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      matterId?: string;
      locale?: string;
    };
    const matterId = String(body.matterId ?? "").trim();
    if (!matterId) {
      return NextResponse.json(
        { ok: false, error: "Falta el identificador del expediente." },
        { status: 400 }
      );
    }

    const locale = getRequestLocale(request, body.locale);
    const isEn = locale === "en-GB";

    // Cargar diagnóstico determinista y datos reales directamente desde el servidor (RLS + user_id)
    const loaded = await loadSingleMatterHealth(supabase, user.id, matterId);
    if (!loaded) {
      return NextResponse.json(
        { ok: false, error: "Expediente no encontrado en tu despacho." },
        { status: 404 }
      );
    }

    const { diagnosis } = loaded;
    const todayIso = diagnosis.evaluatedAt;

    // Paquete estructurado estrictamente con hechos existentes en Lexora
    const structuredContext = {
      today: todayIso,
      matter: {
        reference: diagnosis.referenceNumber,
        title: diagnosis.title,
        jurisdiction: diagnosis.jurisdiction,
        matterStatus: diagnosis.matterStatus,
        proceduralPhase: loaded.matterProceduralPhase || null,
        court: loaded.matterCourt || null,
        caseNumber: loaded.matterCaseNumber || null,
        clientName: diagnosis.clientName,
      },
      deterministicHealth: {
        status: diagnosis.status,
        statusLabel: diagnosis.statusLabel,
        summary: diagnosis.summary,
        thresholds: diagnosis.thresholdsUsed,
        inactivityExceptionReason: diagnosis.inactivityExceptionReason,
        lastActivity: diagnosis.lastActivity,
        nextDueDate: diagnosis.nextDueDate,
        nextDueTitle: diagnosis.nextDueTitle,
        nextDueWorkingDays: diagnosis.nextDueWorkingDays,
        issues: diagnosis.issues.map((i) => ({
          kind: i.kind,
          severity: i.severity,
          title: i.title,
          detail: i.detail,
          dueDate: i.dueDate ?? null,
          workingDaysRemaining: i.workingDaysRemaining ?? null,
        })),
        upcomingActions: diagnosis.upcomingActions.map((u) => ({
          category: u.category,
          title: u.title,
          dueDate: u.dueDate,
          graceDate: u.graceDate ?? null,
          workingDaysRemaining: u.workingDaysRemaining,
          priority: u.priority,
          severity: u.severity,
        })),
      },
    };

    const systemInstruction = `Eres Lexor IA, asistente jurídico de Lexora especializado en diagnóstico operativo de expedientes.
${getAiLanguageDirective(locale)}

REGLAS INQUEBRANTABLES:
1. El estado del semáforo ("red", "yellow", "green" o "neutral") ya ha sido calculado por un motor determinista y es INMUTABLE. Nunca cambies ni contradigas ese estado.
2. Usa EXCLUSIVAMENTE los datos del JSON estructurado proporcionado. NUNCA inventes plazos, fechas de juicio, documentos pendientes, tareas ni hechos que no figuren explícitamente en los datos.
3. NUNCA afirmes que has creado tareas, enviado mensajes ni modificado el expediente: todas tus sugerencias son propuestas que requieren confirmación explícita del abogado.
4. Si el expediente está en verde ("green") o cerrado ("neutral") y no hay incidencias, dilo claramente sin inventar problemas; deja "proposedTasks" vacío y "clientMessageDraft" en null.
5. Cuando proceda contactar con el cliente (por ejemplo, documentación pendiente o inactividad prolongada), redacta un borrador breve, cordial y profesional en "clientMessageDraft" mencionando únicamente hechos reales del expediente. Si no procede escribir al cliente, pon "clientMessageDraft": null.
6. Devuelve EXCLUSIVAMENTE un objeto JSON válido (sin texto fuera del JSON) con esta estructura exacta:
{
  "naturalExplanation": "Párrafo claro en lenguaje natural explicando por qué el expediente tiene este estado y cuál es la recomendación principal.",
  "issuesSummary": ["Resumen conciso de cada incidencia detectada"],
  "prioritizedActions": [
    { "step": 1, "title": "Acción concreta", "reason": "Por qué va primero según los datos reales", "urgency": "alta|media|baja" }
  ],
  "proposedTasks": [
    { "title": "Título breve de tarea propuesta", "priority": "baja|media|alta|urgente", "dueDate": "AAAA-MM-DD", "reason": "Justificación basada en los datos" }
  ],
  "clientMessageDraft": {
    "recommended": true,
    "subject": "Asunto breve",
    "body": "Mensaje listo para que el abogado lo revise antes de enviarlo",
    "reason": "Motivo por el que conviene contactar con el cliente"
  }
}`;

    const ai = getGeminiClient();
    const { response, model } = await generateContentWithFallback(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Analiza este diagnóstico determinista real de Lexora y devuelve el JSON estructurado:\n\n${JSON.stringify(
                structuredContext,
                null,
                2
              )}`,
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        responseMimeType: "application/json",
      },
    });

    const parsed = extractJsonObject(response.text ?? "");
    const analysis = sanitizeAiAnalysis(
      parsed,
      diagnosis.summary,
      todayIso,
      isEn
    );

    return NextResponse.json({
      ok: true,
      diagnosis,
      analysis,
      modelUsed: model,
    });
  } catch (err) {
    console.error(
      "[Lexora AI /matter-health]",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
