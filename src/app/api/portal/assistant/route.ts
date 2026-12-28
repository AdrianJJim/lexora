import { NextResponse } from "next/server";
import { Type, type Content, type FunctionDeclaration, type Part } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import {
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
  formatCurrencyEur,
} from "@/lib/crm/constants";
import {
  buildPortalInvoicesAndProvisions,
  SIGNATURE_DOC_TYPE_LABELS,
} from "@/lib/portal/portal-tools";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";
import type {
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  MatterFinanceEntry,
  SignatureRequest,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_TOOL_ROUNDS = 4;

const PORTAL_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "consultar_mis_asuntos",
    description:
      "Consulta los expedientes visibles del cliente y las novedades publicadas por su despacho.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reference_or_query: {
          type: Type.STRING,
          description: "Opcional: referencia o título de un asunto concreto.",
        },
      },
    },
  },
  {
    name: "consultar_mis_citas",
    description:
      "Consulta las próximas citas, señalamientos y fechas clave visibles en el portal del cliente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        solo_pendientes: {
          type: Type.BOOLEAN,
          description: "Si es true, muestra únicamente citas pendientes.",
        },
      },
    },
  },
  {
    name: "consultar_mis_documentos",
    description:
      "Lista los documentos compartidos por el despacho con el cliente (y su extracto si existe) y los documentos pendientes de firma.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Texto opcional para filtrar por nombre o contenido.",
        },
      },
    },
  },
  {
    name: "consultar_mis_facturas",
    description:
      "Consulta las facturas emitidas o cobradas y las provisiones de fondos visibles del cliente (nunca borradores).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        solo_pendientes: {
          type: Type.BOOLEAN,
          description: "Si es true, devuelve solo facturas o provisiones emitidas pendientes de cobro.",
        },
      },
    },
  },
  {
    name: "dejar_mensaje_abogado",
    description:
      "Envía un mensaje real al despacho del cliente (queda registrado en «Hablar con mi abogado» y en la bandeja del despacho). Úsala cuando el cliente pida explícitamente dejar o enviar un mensaje a su abogado.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mensaje: {
          type: Type.STRING,
          description: "Texto claro del mensaje que el cliente quiere enviar a su abogado.",
        },
        matter_reference: {
          type: Type.STRING,
          description: "Opcional: referencia del asunto relacionado.",
        },
      },
      required: ["mensaje"],
    },
  },
];

const PORTAL_TOOL_LABELS: Record<string, string> = {
  consultar_mis_asuntos: "Consultar mis asuntos",
  consultar_mis_citas: "Consultar próximas citas",
  consultar_mis_documentos: "Consultar documentos y firmas",
  consultar_mis_facturas: "Consultar facturas y provisiones",
  dejar_mensaje_abogado: "Enviar mensaje a tu abogado",
};

interface PortalToolTrace {
  name: string;
  label: string;
  summary: string;
  ok: boolean;
}

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  if ((await getUserRole(supabase, user.id)) !== "client") {
    return NextResponse.json(
      { ok: false, error: "Asistente exclusivo del Portal del Cliente." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get("conversationId")?.trim();

  if (conversationId) {
    const { data: messages, error } = await supabase
      .from("portal_ai_messages")
      .select("id, role, content, tool_calls, created_at")
      .eq("conversation_id", conversationId)
      .eq("portal_user_id", user.id)
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ ok: true, messages: [] });
    }
    return NextResponse.json({ ok: true, messages: messages ?? [] });
  }

  const { data: conversations, error } = await supabase
    .from("portal_ai_conversations")
    .select("id, title, updated_at, created_at")
    .eq("portal_user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json({ ok: true, conversations: [] });
  }

  return NextResponse.json({ ok: true, conversations: conversations ?? [] });
}

export async function DELETE(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  if ((await getUserRole(supabase, user.id)) !== "client") {
    return NextResponse.json({ ok: false, error: "No permitido" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get("conversationId")?.trim();
  if (!conversationId) {
    return NextResponse.json({ ok: false, error: "Falta conversationId." }, { status: 400 });
  }

  await supabase
    .from("portal_ai_conversations")
    .delete()
    .eq("id", conversationId)
    .eq("portal_user_id", user.id);

  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El asistente IA no está configurado en el servidor (falta GEMINI_API_KEY).",
        },
        { status: 503 }
      );
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ ok: false, error: "Tu sesión ha expirado." }, { status: 401 });
    }
    if ((await getUserRole(supabase, user.id)) !== "client") {
      return NextResponse.json(
        { ok: false, error: "Asistente exclusivo del Portal del Cliente." },
        { status: 403 }
      );
    }

    const { data: clientData } = await supabase
      .from("clients")
      .select("*")
      .eq("portal_user_id", user.id)
      .eq("portal_enabled", true)
      .maybeSingle();

    if (!clientData) {
      return NextResponse.json(
        { ok: false, error: "Tu acceso al portal no está activo." },
        { status: 403 }
      );
    }

    const client = clientData as Client;

    const body = (await request.json()) as {
      message?: string;
      conversationId?: string | null;
      currentMatterId?: string | null;
      locale?: string;
    };

    const locale = getRequestLocale(request, body.locale);
    const isEn = locale === "en-GB";

    const userMessage = String(body.message ?? "").trim();
    if (!userMessage || userMessage.length > 3000) {
      return NextResponse.json(
        { ok: false, error: "Escribe una consulta válida (máx. 3.000 caracteres)." },
        { status: 400 }
      );
    }

    const rawCurrentMatterId =
      typeof body.currentMatterId === "string" &&
      /^[0-9a-f-]{36}$/i.test(body.currentMatterId.trim())
        ? body.currentMatterId.trim()
        : null;

    let currentMatterContext = "";
    if (rawCurrentMatterId) {
      try {
        const { data: currentMatter } = await supabase
          .from("matters")
          .select("reference_number, title")
          .eq("id", rawCurrentMatterId)
          .is("deleted_at", null)
          .maybeSingle();
        if (currentMatter) {
          currentMatterContext = `\nContexto actual: el cliente está viendo en pantalla su asunto ${currentMatter.reference_number} («${currentMatter.title}»). Si dice «este asunto», se refiere a ese expediente.`;
        }
      } catch {
        // fallback silencioso
      }
    }

    // Obtener nombre del despacho y abogado
    let firmName = "tu despacho jurídico";
    let lawyerName = "tu abogado";
    try {
      const { data: info } = await supabase.rpc("get_client_portal_firm_info");
      if (info && typeof info === "object") {
        const obj = info as { firm_name?: string; lawyer_name?: string };
        if (obj.firm_name) firmName = obj.firm_name;
        if (obj.lawyer_name) lawyerName = obj.lawyer_name;
      }
    } catch {
      // fallback silencioso
    }

    // Historial persistente (degrada graciosamente si 008 aún no se ha ejecutado)
    let conversationId =
      typeof body.conversationId === "string" && body.conversationId.trim()
        ? body.conversationId.trim()
        : null;
    const historyContents: Content[] = [];
    let historyAvailable = true;

    try {
      if (!conversationId) {
        const title =
          userMessage.length > 60 ? `${userMessage.slice(0, 60)}…` : userMessage;
        const { data: conv, error: convErr } = await supabase
          .from("portal_ai_conversations")
          .insert({
            portal_user_id: user.id,
            client_id: client.id,
            title,
          })
          .select("id")
          .single();
        if (convErr) {
          historyAvailable = false;
        } else {
          conversationId = conv?.id ?? null;
        }
      } else {
        const { data: prevMsgs, error: prevErr } = await supabase
          .from("portal_ai_messages")
          .select("role, content")
          .eq("conversation_id", conversationId)
          .eq("portal_user_id", user.id)
          .order("created_at", { ascending: true })
          .limit(16);

        if (prevErr) {
          historyAvailable = false;
        } else {
          for (const msg of prevMsgs ?? []) {
            if (msg.role === "user" || msg.role === "assistant") {
              historyContents.push({
                role: msg.role === "assistant" ? "model" : "user",
                parts: [{ text: msg.content }],
              });
            }
          }
        }
      }

      if (historyAvailable && conversationId) {
        await supabase.from("portal_ai_messages").insert({
          portal_user_id: user.id,
          conversation_id: conversationId,
          role: "user",
          content: userMessage,
        });
      }
    } catch {
      historyAvailable = false;
    }

    // Ejecutar herramienta siempre bajo la sesión RLS del propio cliente
    async function executePortalTool(
      name: string,
      args: Record<string, unknown>
    ): Promise<{ result: Record<string, unknown>; trace: PortalToolTrace; sentMessage?: boolean }> {
      const label = PORTAL_TOOL_LABELS[name] ?? name;
      try {
        if (name === "consultar_mis_asuntos") {
          const query = String(args.reference_or_query ?? "").trim().toLowerCase();
          const [{ data: mattersData }, { data: actsData }] = await Promise.all([
            supabase.from("matters").select("*").order("updated_at", { ascending: false }),
            supabase.from("matter_activities").select("*").order("occurred_at", { ascending: false }),
          ]);

          const matters = ((mattersData ?? []) as Matter[]).filter((m) => !m.deleted_at);
          const filtered = query
            ? matters.filter(
                (m) =>
                  m.reference_number.toLowerCase().includes(query) ||
                  m.title.toLowerCase().includes(query)
              )
            : matters;
          const acts = (actsData ?? []) as MatterActivity[];

          const payload = filtered.map((m) => ({
            referencia: m.reference_number,
            titulo: m.title,
            estado: MATTER_STATUS_LABELS[m.status] ?? m.status,
            jurisdiccion: JURISDICTION_LABELS[m.jurisdiction] ?? m.jurisdiction,
            organo_judicial: m.court || "Sin órgano asignado",
            numero_autos: m.case_number || "Pendiente",
            fase_actual: m.procedural_phase || "En seguimiento",
            responsable: m.responsible_name || lawyerName,
            ultima_actualizacion: m.updated_at,
            novedades_visibles: acts
              .filter((a) => a.matter_id === m.id)
              .slice(0, 6)
              .map((a) => ({
                fecha: a.occurred_at,
                titulo: a.title,
                detalle: a.body,
              })),
          }));

          return {
            result: { asuntos: payload, total: payload.length },
            trace: {
              name,
              label,
              summary: `${payload.length} asunto(s) consultado(s)`,
              ok: true,
            },
          };
        }

        if (name === "consultar_mis_citas") {
          const onlyPending = args.solo_pendientes !== false;
          const [{ data: dlData }, { data: mattersData }] = await Promise.all([
            supabase
              .from("deadlines")
              .select("id, matter_id, title, item_type, due_date, status, notes, deleted_at")
              .order("due_date", { ascending: true }),
            supabase.from("matters").select("id, reference_number, title"),
          ]);

          const matterMap = new Map(
            ((mattersData ?? []) as Pick<Matter, "id" | "reference_number" | "title">[]).map(
              (m) => [m.id, `${m.reference_number} · ${m.title}`]
            )
          );
          const items = ((dlData ?? []) as Deadline[]).filter(
            (d) => !d.deleted_at && (onlyPending ? d.status === "pendiente" : true)
          );

          return {
            result: {
              citas: items.map((d) => ({
                titulo: d.title,
                fecha: d.due_date,
                estado: d.status,
                asunto: d.matter_id ? matterMap.get(d.matter_id) ?? "Expediente" : "General",
                notas: d.notes,
              })),
              total: items.length,
            },
            trace: {
              name,
              label,
              summary: `${items.length} cita(s) localizada(s)`,
              ok: true,
            },
          };
        }

        if (name === "consultar_mis_documentos") {
          const q = String(args.query ?? "").trim().toLowerCase();
          const [{ data: docsData }, { data: mattersData }, { data: sigData }] =
            await Promise.all([
              supabase
                .from("documents")
                .select("id, matter_id, name, category, created_at, extracted_text, deleted_at")
                .order("created_at", { ascending: false }),
              supabase.from("matters").select("id, reference_number, title"),
              supabase
                .from("signature_requests")
                .select("id, matter_id, title, doc_type, amount_eur, status, signed_at, created_at")
                .order("created_at", { ascending: false }),
            ]);

          const matterMap = new Map(
            ((mattersData ?? []) as Pick<Matter, "id" | "reference_number" | "title">[]).map(
              (m) => [m.id, `${m.reference_number} · ${m.title}`]
            )
          );

          const docs = ((docsData ?? []) as DocumentRecord[])
            .filter((d) => !d.deleted_at)
            .filter((d) =>
              q
                ? d.name.toLowerCase().includes(q) ||
                  (d.extracted_text ?? "").toLowerCase().includes(q)
                : true
            )
            .slice(0, 15)
            .map((d) => ({
              nombre: d.name,
              categoria: d.category,
              fecha: d.created_at,
              asunto: d.matter_id ? matterMap.get(d.matter_id) ?? "Expediente" : "General",
              extracto: (d.extracted_text ?? "").slice(0, 600),
            }));

          const firmas = ((sigData ?? []) as SignatureRequest[]).map((s) => ({
            titulo: s.title,
            tipo: SIGNATURE_DOC_TYPE_LABELS[s.doc_type] ?? s.doc_type,
            importe: s.amount_eur !== null ? formatCurrencyEur(s.amount_eur) : null,
            estado: s.status,
            asunto: s.matter_id ? matterMap.get(s.matter_id) ?? "Expediente" : "General",
          }));

          return {
            result: { documentos_compartidos: docs, documentos_para_firmar: firmas },
            trace: {
              name,
              label,
              summary: `${docs.length} doc(s) compartidos, ${firmas.length} para firmar`,
              ok: true,
            },
          };
        }

        if (name === "consultar_mis_facturas") {
          const onlyPending = Boolean(args.solo_pendientes);
          const [{ data: finData }, { data: mattersData }] = await Promise.all([
            supabase
              .from("matter_finance_entries")
              .select("*")
              .order("entry_date", { ascending: false }),
            supabase
              .from("matters")
              .select("id, reference_number, title, fee_type, fee_amount"),
          ]);

          const grouped = buildPortalInvoicesAndProvisions(
            (finData ?? []) as MatterFinanceEntry[],
            (mattersData ?? []) as Matter[]
          ).filter((g) => (onlyPending ? g.status === "emitida" : true));

          return {
            result: {
              facturas_y_provisiones: grouped.map((g) => ({
                tipo: g.kind === "provision" ? "Provisión de fondos" : "Factura",
                referencia: g.reference,
                asunto: `${g.matterRef} · ${g.matterTitle}`,
                fecha: g.date,
                estado: g.status === "cobrada" ? "Cobrada" : "Pendiente de abono",
                base_imponible: formatCurrencyEur(g.subtotalEur),
                iva: formatCurrencyEur(g.ivaEur),
                total: formatCurrencyEur(g.totalEur),
              })),
              total: grouped.length,
            },
            trace: {
              name,
              label,
              summary: `${grouped.length} factura(s)/provisión(es)`,
              ok: true,
            },
          };
        }

        if (name === "dejar_mensaje_abogado") {
          const mensaje = String(args.mensaje ?? "").trim();
          if (!mensaje) {
            return {
              result: { ok: false, error: "Indica el contenido del mensaje." },
              trace: { name, label, summary: "Mensaje vacío", ok: false },
            };
          }

          let matterId: string | null = null;
          const refHint = String(args.matter_reference ?? "").trim().toLowerCase();
          if (refHint) {
            const { data: mattersData } = await supabase
              .from("matters")
              .select("id, reference_number, title");
            const found = ((mattersData ?? []) as Pick<Matter, "id" | "reference_number" | "title">[]).find(
              (m) =>
                m.reference_number.toLowerCase().includes(refHint) ||
                m.title.toLowerCase().includes(refHint)
            );
            if (found) matterId = found.id;
          }

          const { error: msgErr } = await supabase.from("client_messages").insert({
            user_id: client.user_id,
            client_id: client.id,
            matter_id: matterId,
            sender_role: "client",
            channel: "portal",
            body: mensaje.slice(0, 4000),
            read_by_lawyer: false,
            read_by_client: true,
          });

          if (msgErr) {
            return {
              result: { ok: false, error: "No se pudo enviar el mensaje en este momento." },
              trace: { name, label, summary: "Error al enviar", ok: false },
            };
          }

          return {
            result: {
              ok: true,
              confirmacion: `Mensaje enviado a ${lawyerName} (${firmName}) en tu conversación del portal.`,
            },
            trace: {
              name,
              label,
              summary: "Mensaje enviado al despacho",
              ok: true,
            },
            sentMessage: true,
          };
        }

        return {
          result: { error: "Herramienta no reconocida." },
          trace: { name, label, summary: "No reconocida", ok: false },
        };
      } catch (err) {
        return {
          result: {
            error: err instanceof Error ? err.message : "Error consultando el portal.",
          },
          trace: { name, label, summary: "Error", ok: false },
        };
      }
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const systemInstruction = `Eres Lexor, el asistente IA del Portal del Cliente de ${firmName} (en Lexora).
Atiendes exclusivamente al cliente: ${client.full_name}. Su abogado/despacho asignado es ${lawyerName} (${firmName}).
Fecha actual: ${todayIso}.${currentMatterContext}

REGLAS ESTRICTAS DE PRIVACIDAD Y COMPORTAMIENTO:
1. Solo puedes consultar y hablar sobre los asuntos, novedades visibles, citas visibles, documentos compartidos, documentos para firmar y facturas/provisiones emitidas de ESTE cliente mediante tus herramientas.
2. Nunca inventes fechas, importes, números de autos ni actuaciones. Si no consta algo en las herramientas, dilo con claridad y sugiere escribir a ${lawyerName}.
3. Si el cliente dice simplemente "Quiero dejarle un mensaje a mi abogado" sin indicar todavía el texto del mensaje, pregúntale amablemente qué desea transmitirle (y de qué asunto, si tiene varios) antes de llamar a "dejar_mensaje_abogado". Cuando te dé el contenido concreto o te pida enviarlo, usa "dejar_mensaje_abogado".
4. Recuerda que desde el portal el cliente puede leer, firmar y escribir mensajes, pero no subir documentos (si quiere enviar documentación, indícale que puede hacérsela llegar al despacho por correo o WhatsApp).
5. ${getAiLanguageDirective(locale)} Mantén un tono cercano, empático y comprensible para alguien que no es jurista, evitando tecnicismos innecesarios.`;

    const contents: Content[] = [
      ...historyContents,
      { role: "user", parts: [{ text: userMessage }] },
    ];

    const ai = getGeminiClient();
    const toolTrace: PortalToolTrace[] = [];
    let finalReply = "";
    let sentMessage = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const { response } = await generateContentWithFallback(ai, {
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: PORTAL_TOOL_DECLARATIONS }],
        },
      });

      const functionCalls = response.functionCalls;
      if (!functionCalls || functionCalls.length === 0) {
        finalReply =
          response.text?.trim() ||
          (isEn
            ? "I checked your portal but could not draft a reply. Please try asking in another way."
            : "He consultado tu portal pero no pude redactar una respuesta. Intenta preguntarlo de otro modo.");
        break;
      }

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
        const executed = await executePortalTool(callName, callArgs);
        toolTrace.push(executed.trace);
        if (executed.sentMessage) sentMessage = true;
        responseParts.push({
          functionResponse: {
            name: callName,
            response: executed.result,
          },
        });
      }

      contents.push({ role: "user", parts: responseParts });
    }

    if (!finalReply) {
      finalReply = isEn
        ? "I have reviewed the information visible in your portal. If you would like me to leave a message for your solicitor, let me know what you would like to send."
        : "He revisado los datos visibles de tu portal. Si quieres que le deje un mensaje a tu abogado, indícame el texto que deseas enviarle.";
    }

    if (historyAvailable && conversationId) {
      await supabase.from("portal_ai_messages").insert({
        portal_user_id: user.id,
        conversation_id: conversationId,
        role: "assistant",
        content: finalReply,
        tool_calls: toolTrace.length > 0 ? toolTrace : null,
      });

      await supabase
        .from("portal_ai_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("portal_user_id", user.id);
    }

    return NextResponse.json({
      ok: true,
      conversationId,
      reply: finalReply,
      toolTrace,
      sentMessage,
    });
  } catch (err) {
    console.error("[Portal AI]", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
