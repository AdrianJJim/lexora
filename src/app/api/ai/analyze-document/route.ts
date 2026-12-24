import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import type { DocumentAiAnalysis } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const MAX_INLINE_FILE_BYTES = 12 * 1024 * 1024; // 12 MB para lectura multimodal directa

export async function POST(request: Request) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta configurar GEMINI_API_KEY en el servidor para analizar documentos con IA.",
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
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error: "Verifica tu correo electrónico para analizar documentos con IA.",
        },
        { status: 403 }
      );
    }

    const body = (await request.json()) as { documentId?: string };
    const documentId = body.documentId?.trim();
    if (!documentId) {
      return NextResponse.json(
        { ok: false, error: "Falta el identificador del documento." },
        { status: 400 }
      );
    }

    const { data: doc, error: fetchError } = await supabase
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError || !doc) {
      return NextResponse.json(
        { ok: false, error: "Documento no encontrado." },
        { status: 404 }
      );
    }

    const prompt = `Eres un asistente jurídico especializado en derecho procesal y práctica legal española.
Analiza el documento adjunto (nombre: "${doc.name}", categoría: "${doc.category}") y extrae la información clave de forma rigurosa, concisa y en español.
Reglas:
- NO inventes fechas, nombres ni plazos que no aparezcan en el documento.
- Si hay plazos procesales o contractuales (ej. "20 días hábiles para contestar", "10 días", fecha límite concreta), inclúyelos en suggested_deadlines.
- Para fechas concretas usa el formato AAAA-MM-DD cuando puedas deducir año/mes/día exactos; si no, indica el texto tal cual aparece.`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];

    const extractedText = String(doc.extracted_text ?? "").trim();

    if (extractedText.length >= 40) {
      parts.push({
        text: `CONTENIDO DEL DOCUMENTO:\n\n${extractedText.slice(0, 60_000)}`,
      });
    } else if (
      (doc.mime_type === "application/pdf" ||
        doc.mime_type.startsWith("image/")) &&
      Number(doc.size_bytes ?? 0) <= MAX_INLINE_FILE_BYTES
    ) {
      // Documento escaneado o imagen: descargar de Storage y leer directamente con Gemini multimodal
      const { data: fileBlob, error: dlError } = await supabase.storage
        .from("documents")
        .download(doc.storage_path);

      if (dlError || !fileBlob) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "No se pudo leer el archivo desde Storage para realizar el análisis visual.",
          },
          { status: 500 }
        );
      }

      const arrayBuffer = await fileBlob.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString("base64");
      parts.push({
        inlineData: {
          mimeType: doc.mime_type,
          data: base64,
        },
      });
    } else {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Este archivo no contiene texto extraíble ni es un PDF/imagen compatible para lectura automática.",
        },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const { response } = await generateContentWithFallback(ai, {
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            document_type: {
              type: Type.STRING,
              description: "Tipo de documento identificado (ej. Decreto, Contrato, Carta de despido).",
            },
            summary: {
              type: Type.STRING,
              description: "Resumen ejecutivo claro en 3 a 5 frases.",
            },
            parties: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Personas, empresas u órganos judiciales mencionados.",
            },
            key_dates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  date: { type: Type.STRING },
                },
                required: ["label", "date"],
              },
              description: "Fechas importantes detectadas en el documento.",
            },
            suggested_deadlines: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  days: { type: Type.NUMBER },
                  unit: {
                    type: Type.STRING,
                    description: "habiles, naturales o meses",
                  },
                  due_date: {
                    type: Type.STRING,
                    description: "Fecha exacta AAAA-MM-DD si aparece explícita.",
                  },
                  notes: { type: Type.STRING },
                },
                required: ["title"],
              },
              description: "Plazos o tareas accionables detectados.",
            },
          },
          required: ["document_type", "summary", "parties", "key_dates", "suggested_deadlines"],
        },
      },
    });

    const rawText = response.text?.trim() || "{}";
    const parsed = JSON.parse(rawText) as Omit<DocumentAiAnalysis, "analyzed_at">;

    const analysis: DocumentAiAnalysis = {
      document_type: parsed.document_type || "Documento jurídico",
      summary: parsed.summary || "Sin resumen disponible.",
      parties: Array.isArray(parsed.parties) ? parsed.parties.slice(0, 12) : [],
      key_dates: Array.isArray(parsed.key_dates)
        ? parsed.key_dates.slice(0, 12)
        : [],
      suggested_deadlines: Array.isArray(parsed.suggested_deadlines)
        ? parsed.suggested_deadlines.slice(0, 8)
        : [],
      analyzed_at: new Date().toISOString(),
    };

    await supabase
      .from("documents")
      .update({ ai_analysis: analysis })
      .eq("id", doc.id)
      .eq("user_id", user.id);

    return NextResponse.json({ ok: true, analysis });
  } catch (err) {
    console.error(
      "[Lexora AI /analyze-document]",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
