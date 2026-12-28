import { NextResponse } from "next/server";
import type { Content, Part } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import {
  executeLexoraTool,
  LEXORA_TOOL_DECLARATIONS,
  type AssistantNavigationTarget,
  type ToolTraceItem,
} from "@/lib/ai/tools";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_TOOL_ROUNDS = 4;

interface DirectOpenIntent {
  target_type: "expediente" | "cliente" | "seccion";
  query?: string;
  section?: string;
}

/**
 * Detecta órdenes simples e inequívocas de navegación ("ábreme el expediente 2026/0014",
 * "abre el cliente MercaSur", "llévame a plazos") para resolverlas en ~150 ms sin esperar
 * dos viajes al modelo de IA.
 */
function parseDirectOpenIntent(rawMessage: string): DirectOpenIntent | null {
  const msg = rawMessage.trim().replace(/[.!]+$/, "").trim();
  if (!msg || msg.length > 100) return null;
  // Si hay pregunta o instrucción compuesta ("y dime...", "y anota..."), dejarlo al LLM
  if (/[?¿]/.test(msg) || /\s+(?:y|e|para|sobre|con)\s+/i.test(msg)) {
    return null;
  }

  const matterMatch =
    /^(?:(?:por favor|please)\s+)?(?:abre|abreme|ábreme|abrir|ver|ir a|llevame a|llévame a|muestrame|muéstrame|open|show|go to|view)\s+(?:el\s+|the\s+)?(?:expediente|asunto|matter|case)\s+(.+)$/i.exec(
      msg
    );
  if (matterMatch) {
    const target = matterMatch[1].trim();
    if (
      target &&
      !/^(?:nuevo|nueva|uno|un|new|a)\b/i.test(target)
    ) {
      return { target_type: "expediente", query: target };
    }
  }

  const clientMatch =
    /^(?:(?:por favor|please)\s+)?(?:abre|abreme|ábreme|abrir|ver|ir a|llevame a|llévame a|muestrame|muéstrame|open|show|go to|view)\s+(?:el\s+|la\s+|the\s+)?(?:cliente|ficha de(?:l cliente)?|client)\s+(.+)$/i.exec(
      msg
    );
  if (clientMatch) {
    const target = clientMatch[1].trim();
    if (target && !/^(?:nuevo|nueva|uno|un|new|a)\b/i.test(target)) {
      return { target_type: "cliente", query: target };
    }
  }

  const sectionMatch =
    /^(?:(?:por favor|please)\s+)?(?:abre|abreme|ábreme|ir a|llevame a|llévame a|open|go to|show)\s+(?:el\s+|la\s+|los\s+|las\s+|the\s+)?(inicio|home|clientes|clients|expedientes|matters|plantillas|templates|documentos|documents|plazos|deadlines|perfil|profile|membrete|letterhead|festivos|holidays|recordatorios|reminders)$/i.exec(
      msg
    );
  if (sectionMatch) {
    const mapEnSection: Record<string, string> = {
      home: "inicio",
      clients: "clientes",
      matters: "expedientes",
      templates: "plantillas",
      documents: "documentos",
      deadlines: "plazos",
      profile: "perfil",
      letterhead: "membrete",
      holidays: "festivos",
      reminders: "recordatorios",
    };
    const rawSec = sectionMatch[1].toLowerCase();
    return {
      target_type: "seccion",
      section: mapEnSection[rawSec] ?? rawSec,
    };
  }

  return null;
}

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
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return NextResponse.json(
      { ok: false, error: "Asistente reservado al despacho." },
      { status: 403 }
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
  if ((await getUserRole(supabase, user.id)) !== "lawyer") {
    return NextResponse.json(
      { ok: false, error: "Asistente reservado al despacho." },
      { status: 403 }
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

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Lexor del despacho no está disponible en el portal de cliente." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      message?: string;
      conversationId?: string | null;
      currentMatterId?: string | null;
      pathname?: string;
      persist?: boolean;
      locale?: string;
    };

    const locale = getRequestLocale(request, body.locale);
    const isEn = locale === "en-GB";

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

    // Vía ultrarrápida (~150 ms) para órdenes directas de abrir expediente/cliente/sección
    const directOpen = parseDirectOpenIntent(userMessage);
    if (directOpen) {
      const { result, trace, navigateTo } = await executeLexoraTool(
        "abrir_ficha",
        directOpen as unknown as Record<string, unknown>,
        {
          supabase,
          userId: user.id,
          emailVerified: Boolean(user.email_confirmed_at),
          currentMatterId,
        }
      );

      if (trace.ok && navigateTo) {
        const quickReply = isEn
          ? `Opening **${navigateTo.label}** on screen.`
          : `Abriendo **${navigateTo.label}** en pantalla.`;
        if (persist && conversationId) {
          await supabase.from("ai_messages").insert({
            user_id: user.id,
            conversation_id: conversationId,
            role: "assistant",
            content: quickReply,
            tool_calls: [trace],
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
          reply: quickReply,
          toolTrace: [trace],
          mutatedData: false,
          navigateTo,
          modelUsed: "direct-nav",
        });
      }
      // Si no se encontró el expediente/cliente exacto, devolvemos un aviso inmediato y útil
      if (result.error) {
        const available = Array.isArray(result.available_matters)
          ? (result.available_matters as Array<{
              reference_number: string;
              title: string;
              client_name?: string;
            }>)
          : [];
        const suggestionLines =
          available.length > 0
            ? `\n\nExpedientes disponibles:\n${available
                .map(
                  (m) =>
                    `- **${m.reference_number}** · ${m.title}${
                      m.client_name ? ` (${m.client_name})` : ""
                    }`
                )
                .join("\n")}`
            : "";
        const notFoundReply = `${String(result.error)}${suggestionLines}`;

        if (persist && conversationId) {
          await supabase.from("ai_messages").insert({
            user_id: user.id,
            conversation_id: conversationId,
            role: "assistant",
            content: notFoundReply,
            tool_calls: [trace],
          });
        }

        return NextResponse.json({
          ok: true,
          conversationId,
          reply: notFoundReply,
          toolTrace: [trace],
          mutatedData: false,
          navigateTo: null,
          modelUsed: "direct-nav",
        });
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const screenHint = currentMatterId
      ? `El abogado tiene abierto ahora mismo el expediente con ID ${currentMatterId}. Si habla de "este asunto" o "este expediente", consulta directamente ese matter_id.`
      : body.pathname
      ? `Pantalla actual del usuario: ${body.pathname}.`
      : "";

    const systemInstruction = `Eres Lexor, el asistente jurídico IA integrado en Lexora (CRM para despachos de abogados en España).
Fecha actual del servidor: ${todayIso}.
${screenHint}

REGLAS ESTRICTAS:
1. Consulta siempre los datos reales del despacho mediante tus herramientas antes de responder sobre clientes, expedientes, documentos o plazos. Nunca inventes expedientes, fechas, DNI/CIF, autos ni jurisprudencia.
2. PLAZOS PROCESALES Y FESTIVOS:
   - Para cualquier cálculo de plazos procesales usa SIEMPRE "calcular_plazo_lec" (aplica jurisdicción, LexNET arts. 151.2/162.2, festivos nacionales, de la comunidad autónoma del despacho y locales configurados; nunca sumes días hábiles de cabeza).
   - Para preguntas sobre cuántos días hay para un trámite o recurso (ej. apelación, despido, monitorio, alzada), usa "consultar_catalogo_plazos" (catálogo de 94 plazos típicos con artículo y cita del BOE).
   - Para marcar un plazo como cumplido usa "marcar_plazo_cumplido". Para listar, añadir o quitar festivos del despacho usa "gestionar_festivos".
   - Al guardar un plazo recién calculado con "crear_plazo_o_tarea", pasa también grace_date, jurisdiction y calculation_basis.
3. MISMAS VERIFICACIONES QUE EL PROGRAMA EN ALTAS Y EDICIONES:
   - Para dar de alta un cliente nuevo ("crear_cliente") son OBLIGATORIOS exactamente los mismos datos que en el formulario de Lexora: **Nombre o razón social** y **DNI / CIF / NIE** real. Si falta alguno, pídeselo al usuario antes de llamar a la herramienta y NUNCA inventes un DNI/CIF. La herramienta comprobará automáticamente la letra/dígito de control oficial y que no exista ya otro cliente con ese mismo documento; si falla, explica claramente el motivo al usuario.
   - Para crear un expediente nuevo ("crear_expediente") necesitas **Título del asunto** y **Cliente** (si el cliente no existe todavía, pide también su **DNI / CIF / NIE** válido).
   - Para crear un plazo/tarea ("crear_plazo_o_tarea") necesitas título y fecha válida (AAAA-MM-DD); para anotar una actuación ("anotar_actuacion"), el expediente y un título claro.
4. Si el usuario pide abrir, ir a o ver en pantalla un expediente, cliente o sección existente (ej. "abre el expediente 2026/0011" o "abre plantillas"), usa la herramienta "abrir_ficha". Si dice simplemente "abre un expediente" de forma ambigua, aclara si desea ver uno existente (muéstrale los más recientes) o crear uno nuevo (pide cliente y asunto).
5. PLANTILLAS Y ESCRITOS:
   - Puedes listar ("listar_plantillas"), leer ("leer_plantilla"), crear plantillas de texto ("crear_plantilla") y generar escritos en Word (.docx) en un expediente ("generar_escrito_expediente") guardándolos en Documentos como «Interno» y anotándolos en la bitácora.
   - Si el usuario pide un escrito y existe plantilla del despacho o común adecuada, úsala; si no hay plantilla, lee el expediente y su memoria y redacta el borrador con "generar_escrito_expediente" usando raw_content (se guardará en Word con el membrete del despacho).
   - Recuerda que subir plantillas en Word (.docx) se hace desde la pantalla Plantillas (/app/plantillas); la IA no puede subir archivos .docx por el usuario.
6. SALUD DE LOS EXPEDIENTES (SEMÁFORO INTELIGENTE):
   - Cuando el usuario pregunte por el estado de salud, semáforo, riesgos o expedientes que requieren atención, usa SIEMPRE la herramienta de solo lectura "consultar_salud_expedientes".
   - El estado (rojo / amarillo / verde / cerrado) es determinista: respétalo siempre y explica en lenguaje natural los motivos reales devueltos por la herramienta, prioriza actuaciones, propón tareas o un borrador de mensaje al cliente cuando corresponda.
   - NUNCA inventes plazos, actuaciones ni documentación pendiente, y NUNCA crees tareas, modifiques el expediente ni envíes mensajes al cliente sin confirmación explícita previa del abogado.
7. ${getAiLanguageDirective(locale)} Usa formato claro, estructurado y directo (listas cortas y negritas útiles, sin relleno).
8. Recuerda brevemente al dar plazos o borradores que son orientativos y conviene revisarlos enteros antes de firmarlos y presentarlos.`;

    const contents: Content[] = [
      ...historyContents,
      { role: "user", parts: [{ text: userMessage }] },
    ];

    const ai = getGeminiClient();
    const toolTrace: ToolTraceItem[] = [];
    let finalReply = "";
    let mutatedData = false;
    let navigateTo: AssistantNavigationTarget | null = null;
    let modelUsed = "";

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const { response, model } = await generateContentWithFallback(ai, {
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: LEXORA_TOOL_DECLARATIONS }],
        },
      });
      modelUsed = model;

      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        finalReply =
          response.text?.trim() ||
          (isEn
            ? "I checked your practice data but could not draft a reply. Please try rephrasing your question."
            : "He consultado tu despacho pero no pude redactar una respuesta. Inténtalo formulando la pregunta de otro modo.");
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

        const { result, trace, navigateTo: toolNav } = await executeLexoraTool(
          callName,
          callArgs,
          {
            supabase,
            userId: user.id,
            emailVerified: Boolean(user.email_confirmed_at),
            currentMatterId,
          }
        );

        toolTrace.push(trace);
        if (toolNav) {
          navigateTo = toolNav;
        }
        if (
          trace.ok &&
          (callName === "anotar_actuacion" ||
            callName === "crear_plazo_o_tarea" ||
            callName === "marcar_plazo_cumplido" ||
            callName === "gestionar_festivos" ||
            callName === "crear_cliente" ||
            callName === "crear_expediente" ||
            callName === "crear_plantilla" ||
            callName === "generar_escrito_expediente" ||
            callName === "gestionar_portal_cliente" ||
            callName === "compartir_en_portal")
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

      // Si la única herramienta ejecutada fue abrir_ficha con éxito, evitar un segundo viaje al LLM
      if (
        functionCalls.length === 1 &&
        functionCalls[0]?.name === "abrir_ficha" &&
        navigateTo
      ) {
        finalReply = `Abriendo **${navigateTo.label}** en pantalla.`;
        break;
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
      navigateTo,
      modelUsed,
    });
  } catch (err) {
    console.error("[Lexora AI /chat]", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
