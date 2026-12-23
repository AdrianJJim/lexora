import { NextResponse } from "next/server";
import type { Content, Part } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DEFAULT_GEMINI_MODEL,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import {
  executeLexoraTool,
  LEXORA_TOOL_DECLARATIONS,
  type ToolTraceItem,
} from "@/lib/ai/tools";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TOOL_ROUNDS = 6;

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No autorizado" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get("conversationId")?.trim();

  if (conversationId) {
    const { data: messages, error } = await supabase
      .from("ai_messages")
      .select("id, role, content, tool_calls, created_at")
      .eq("conversation_id", conversationId)
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json(
        { ok: false, error: "No se pudieron cargar los mensajes." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, messages: messages ?? [] });
  }

  const { data: conversations, error } = await supabase
    .from("ai_conversations")
    .select("id, title, matter_id, updated_at, created_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json(
      { ok: false, error: "No se pudo cargar el historial." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, conversations: conversations ?? [] });
}

export async function DELETE(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No autorizado" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get("conversationId")?.trim();
  if (!conversationId) {
    return NextResponse.json(
      { ok: false, error: "Falta conversationId." },
      { status: 400 }
    );
  }

  await supabase
    .from("ai_conversations")
    .delete()
    .eq("id", conversationId)
    .eq("user_id", user.id);

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta configurar la variable secreta GEMINI_API_KEY en el servidor.",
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

    const body = (await request.json()) as {
      message?: string;
      conversationId?: string | null;
      currentMatterId?: string | null;
      pathname?: string;
      persist?: boolean;
    };

    const userMessage = String(body.message ?? "").trim();
    if (!userMessage || userMessage.length > 4000) {
      return NextResponse.json(
        { ok: false, error: "Escribe una consulta válida (máx. 4000 caracteres)." },
        { status: 400 }
      );
    }

    const persist = body.persist !== false;
    const currentMatterId =
      typeof body.currentMatterId === "string" && body.currentMatterId.trim()
        ? body.currentMatterId.trim()
        : null;

    let conversationId =
      typeof body.conversationId === "string" && body.conversationId.trim()
        ? body.conversationId.trim()
        : null;

    // Cargar historial previo si existe conversación
    const historyContents: Content[] = [];
    if (persist) {
      if (!conversationId) {
        const title =
          userMessage.length > 60
            ? `${userMessage.slice(0, 60)}…`
            : userMessage;
        const { data: createdConv } = await supabase
          .from("ai_conversations")
          .insert({
            user_id: user.id,
            matter_id: currentMatterId,
            title,
          })
          .select("id")
          .single();
        conversationId = createdConv?.id ?? null;
      } else {
        const { data: prevMsgs } = await supabase
          .from("ai_messages")
          .select("role, content")
          .eq("conversation_id", conversationId)
          .eq("user_id", user.id)
          .order("created_at", { ascending: true })
          .limit(16);

        for (const msg of prevMsgs ?? []) {
          if (msg.role === "user" || msg.role === "assistant") {
            historyContents.push({
              role: msg.role === "assistant" ? "model" : "user",
              parts: [{ text: msg.content }],
            });
          }
        }
      }

      if (conversationId) {
        await supabase.from("ai_messages").insert({
          user_id: user.id,
          conversation_id: conversationId,
          role: "user",
          content: userMessage,
        });
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const screenHint = currentMatterId
      ? `El abogado tiene abierto ahora mismo el expediente con ID ${currentMatterId}. Si habla de "este asunto" o "este expediente", consulta directamente ese matter_id.`
      : body.pathname
      ? `Pantalla actual del usuario: ${body.pathname}.`
      : "";

    const systemInstruction = `Eres el Asistente Jurídico IA integrado en Lexora (CRM para despachos de abogados en España).
Fecha actual del servidor: ${todayIso}.
${screenHint}

REGLAS ESTRICTAS:
1. Consulta siempre los datos reales del despacho mediante tus herramientas antes de responder sobre clientes, expedientes, documentos o plazos. Nunca inventes expedientes, fechas, autos ni jurisprudencia.
2. Para cualquier cálculo de plazos procesales usa SIEMPRE la herramienta "calcular_plazo_lec" (nunca sumes días hábiles de cabeza).
3. Si el usuario te encarga anotar una actuación o crear un plazo/tarea, ejecútalo directamente con la herramienta correspondiente y luego confirma brevemente qué has registrado y en qué expediente.
4. Responde siempre en español profesional, claro, estructurado y directo (listas cortas y negritas útiles, sin relleno).
5. Recuerda brevemente al dar plazos o borradores que son orientativos y conviene revisarlos.`;

    const contents: Content[] = [
      ...historyContents,
      { role: "user", parts: [{ text: userMessage }] },
    ];

    const ai = getGeminiClient();
    const toolTrace: ToolTraceItem[] = [];
    let finalReply = "";
    let mutatedData = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const response = await ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          temperature: 0.2,
          tools: [{ functionDeclarations: LEXORA_TOOL_DECLARATIONS }],
        },
      });

      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        finalReply =
          response.text?.trim() ||
          "He consultado tu despacho pero no pude redactar una respuesta. Inténtalo formulando la pregunta de otro modo.";
        break;
      }

      // Añadir turno del modelo (incluyendo functionCall parts) al historial del bucle
      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      } else {
        contents.push({
          role: "model",
          parts: functionCalls.map((fc) => ({
            functionCall: { name: fc.name, args: fc.args },
          })),
        });
      }

      const responseParts: Part[] = [];
      for (const call of functionCalls) {
        const callName = call.name ?? "";
        const callArgs = (call.args ?? {}) as Record<string, unknown>;

        const { result, trace } = await executeLexoraTool(callName, callArgs, {
          supabase,
          userId: user.id,
          emailVerified: Boolean(user.email_confirmed_at),
          currentMatterId,
        });

        toolTrace.push(trace);
        if (
          trace.ok &&
          (callName === "anotar_actuacion" ||
            callName === "crear_plazo_o_tarea")
        ) {
          mutatedData = true;
        }

        responseParts.push({
          functionResponse: {
            name: callName,
            response: result,
          },
        });
      }

      contents.push({
        role: "user",
        parts: responseParts,
      });
    }

    if (!finalReply) {
      finalReply =
        "He completado las consultas necesarias. Si necesitas que continúe con algún paso adicional, indícamelo.";
    }

    if (persist && conversationId) {
      await supabase.from("ai_messages").insert({
        user_id: user.id,
        conversation_id: conversationId,
        role: "assistant",
        content: finalReply,
        tool_calls: toolTrace.length > 0 ? toolTrace : null,
      });

      await supabase
        .from("ai_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("user_id", user.id);
    }

    return NextResponse.json({
      ok: true,
      conversationId,
      reply: finalReply,
      toolTrace,
      mutatedData,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
