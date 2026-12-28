import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import { createPiiSession, type KnownEntity } from "@/lib/ai/anonymizer";
import { loadAuthorizedReviewContext } from "@/lib/review/context-loader";
import { LEGAL_REVIEW_DISCLAIMER } from "@/lib/review/schema";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";
import type {
  DocumentReviewIssue,
  DocumentReviewRecord,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error: "Falta configurar GEMINI_API_KEY en el servidor.",
        },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }
    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Asistente reservado al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      question?: string;
      issueId?: string | null;
      history?: Array<{ role: "user" | "assistant"; content: string }>;
      saveToLexorHistory?: boolean;
      locale?: string;
    };

    const question = String(body.question ?? "").trim();
    if (!question || question.length > 2500) {
      return NextResponse.json(
        { ok: false, error: "Escribe una consulta válida (máx. 2500 caracteres)." },
        { status: 400 }
      );
    }

    const { data: reviewData, error: reviewErr } = await supabase
      .from("document_reviews")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (reviewErr || !reviewData) {
      return NextResponse.json(
        { ok: false, error: "Revisión no encontrada o sin acceso autorizado." },
        { status: 404 }
      );
    }

    const review = reviewData as DocumentReviewRecord;
    const issues: DocumentReviewIssue[] = Array.isArray(review.issues)
      ? review.issues
      : [];
    const focusedIssue = body.issueId
      ? issues.find((i) => i.id === body.issueId) ?? null
      : null;

    let matterContext = null;
    if (review.matter_id) {
      const ctxRes = await loadAuthorizedReviewContext({
        supabase,
        userId: user.id,
        actorEmail: user.email ?? "",
        matterId: review.matter_id,
        targetDocumentId: review.document_id,
        selectedSourceDocumentIds: review.source_document_ids ?? [],
      });
      if (!ctxRes.ok) {
        return NextResponse.json(
          { ok: false, error: ctxRes.error ?? "Sin acceso al expediente." },
          { status: ctxRes.statusCode ?? 403 }
        );
      }
      matterContext = ctxRes.context ?? null;
    }

    // Escudo PII reversible antes de consultar a Gemini
    const useAnon = review.privacy_mode !== "unprotected";
    const knownEntities: KnownEntity[] = [];
    if (useAnon && matterContext) {
      if (matterContext.client?.fullName) {
        knownEntities.push({
          role: "CLIENTE",
          value: matterContext.client.fullName,
        });
      }
      if (matterContext.opposingParty) {
        knownEntities.push({
          role: "CONTRARIO",
          value: matterContext.opposingParty,
        });
      }
      if (matterContext.procurator) {
        knownEntities.push({
          role: "PROCURADOR",
          value: matterContext.procurator,
        });
      }
      if (matterContext.opposingCounsel) {
        knownEntities.push({
          role: "LETRADO",
          value: matterContext.opposingCounsel,
        });
      }
    }

    const pii = createPiiSession(knownEntities);
    const maybeAnon = (s: string) => (useAnon ? pii.anonymize(s) : s);

    const locale = getRequestLocale(request, body.locale);

    const reviewPayload = {
      documento_revisado: maybeAnon(review.document_name),
      tipo_revision: review.review_type,
      estado_general: review.overall_status,
      resumen: maybeAnon(review.summary),
      estadisticas: review.stats,
      incidencia_seleccionada: focusedIssue
        ? {
            id: focusedIssue.id,
            gravedad: focusedIssue.severity,
            categoria: focusedIssue.category,
            titulo: maybeAnon(focusedIssue.title),
            descripcion: maybeAnon(focusedIssue.description),
            fragmento_documento: maybeAnon(focusedIssue.excerpt),
            pagina: focusedIssue.page,
            ubicacion: focusedIssue.location_hint,
            motivo: maybeAnon(focusedIssue.detection_reason),
            fuente_contraste: focusedIssue.source_reference
              ? maybeAnon(focusedIssue.source_reference)
              : null,
            accion_recomendada: maybeAnon(focusedIssue.suggested_fix),
            estado: focusedIssue.status,
          }
        : null,
      todas_las_incidencias: issues.slice(0, 30).map((i) => ({
        id: i.id,
        gravedad: i.severity,
        categoria: i.category,
        titulo: maybeAnon(i.title),
        pagina: i.page,
        fragmento: maybeAnon(i.excerpt.slice(0, 180)),
        fuente: i.source_reference ? maybeAnon(i.source_reference) : null,
        estado: i.status,
      })),
      expediente_autorizado: matterContext
        ? {
            referencia: matterContext.referenceNumber,
            titulo: maybeAnon(matterContext.title),
            juzgado: matterContext.court,
            autos: matterContext.caseNumber,
            cuantia_eur: matterContext.claimAmount,
            documentos_fuente: matterContext.sourceDocuments.map((sd) => ({
              nombre: maybeAnon(sd.name),
              extracto: maybeAnon(sd.extractedText.slice(0, 1600)),
            })),
          }
        : null,
    };

    const historyItems = Array.isArray(body.history)
      ? body.history.slice(-6).map((h) => ({
          role: h.role === "assistant" ? ("model" as const) : ("user" as const),
          parts: [{ text: maybeAnon(String(h.content ?? "").slice(0, 1800)) }],
        }))
      : [];

    const systemInstruction = `Eres Lexor IA, asistente jurídico de Lexora integrado en el Revisor Inteligente de Escritos.
${getAiLanguageDirective(locale)}

REGLAS ESTRICTAS:
1. Responde únicamente con base en el informe de revisión y el contexto autorizado del expediente proporcionados.
2. NUNCA inventes documentos, citas, páginas, artículos, sentencias ni importes.
3. Cuando expliques una discrepancia (ej. cantidades, fechas, nombres o anexos), cita explícitamente tanto el fragmento y página del escrito revisado como la fuente de contraste utilizada.
4. No afirmes que una discrepancia es un error confirmado si solo es una diferencia que requiere comprobación del abogado.
5. Si te preguntan por una norma, artículo o sentencia, advierte que la vigencia debe confirmarse en una fuente oficial (BOE/CENDOJ).
6. Conserva intactos los marcadores de privacidad entre corchetes ([CLIENTE_1], [CONTRARIO_1], [NIF_1], etc.) si aparecen en el contexto.
7. Sé claro, estructurado y práctico para el abogado.`;

    const ai = getGeminiClient();
    const { response, model } = await generateContentWithFallback(ai, {
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `CONTEXTO DE LA REVISIÓN ACTUAL:\n${JSON.stringify(
                reviewPayload,
                null,
                2
              )}`,
            },
          ],
        },
        ...historyItems,
        {
          role: "user",
          parts: [{ text: maybeAnon(question) }],
        },
      ],
      config: {
        systemInstruction,
      },
    });

    const rawAnswer = response.text?.trim() || "";
    const answer = useAnon ? pii.rehydrate(rawAnswer) : rawAnswer;

    if (!answer) {
      return NextResponse.json(
        {
          ok: false,
          error: "Lexor IA no pudo generar una respuesta en este momento.",
        },
        { status: 502 }
      );
    }

    // Opcionalmente registrar el intercambio en el historial global de Lexor (ai_conversations)
    if (body.saveToLexorHistory) {
      const { data: conv } = await supabase
        .from("ai_conversations")
        .insert({
          user_id: user.id,
          matter_id: review.matter_id,
          title: `Revisión: ${review.document_name}`.slice(0, 80),
        })
        .select("id")
        .single();

      if (conv?.id) {
        await supabase.from("ai_messages").insert([
          {
            user_id: user.id,
            conversation_id: conv.id,
            role: "user",
            content: question,
          },
          {
            user_id: user.id,
            conversation_id: conv.id,
            role: "assistant",
            content: answer,
          },
        ]);
      }
    }

    return NextResponse.json({
      ok: true,
      answer,
      modelUsed: model,
      disclaimer: LEGAL_REVIEW_DISCLAIMER,
    });
  } catch (err) {
    console.error(
      "[Lexora /api/reviews/ask]",
      err instanceof Error ? err.message : "error"
    );
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
