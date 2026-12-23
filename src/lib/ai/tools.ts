import { Type, type FunctionDeclaration } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateProceduralDeadline,
  daysUntilDate,
  type DeadlineUnit,
} from "@/lib/legal/deadlines";
import {
  buildTextSnippet,
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import type {
  ActivityType,
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  Priority,
} from "@/types/database";

export interface ToolTraceItem {
  name: string;
  label: string;
  summary: string;
  ok: boolean;
}

export const LEXORA_TOOL_LABELS: Record<string, string> = {
  listar_clientes: "Consultar clientes",
  listar_expedientes: "Consultar expedientes",
  obtener_expediente: "Leer ficha de expediente",
  buscar_en_documentos: "Buscar en documentos",
  listar_plazos: "Consultar plazos y tareas",
  calcular_plazo_lec: "Calcular plazo procesal (LEC)",
  anotar_actuacion: "Anotar actuación en bitácora",
  crear_plazo_o_tarea: "Crear plazo o tarea",
};

export const LEXORA_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "listar_clientes",
    description:
      "Busca y lista clientes del despacho por nombre, NIF, estado (active, potential, inactive) o estado RGPD.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Texto opcional para filtrar por nombre, NIF, email, teléfono o ciudad.",
        },
        status: {
          type: Type.STRING,
          description: "Filtro opcional: active, potential o inactive.",
        },
        rgpd_pending_only: {
          type: Type.BOOLEAN,
          description: "Si es true, devuelve solo clientes sin RGPD firmado.",
        },
      },
    },
  },
  {
    name: "listar_expedientes",
    description:
      "Busca y lista expedientes del despacho por texto, estado o jurisdicción.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Texto opcional para buscar por referencia (ej. 2026/0011), título, cliente, juzgado, autos o parte contraria.",
        },
        status: {
          type: Type.STRING,
          description:
            "Filtro opcional: en_curso (abierto/en_tramite/suspendido), abierto, en_tramite, suspendido, cerrado, archivado o todos.",
        },
        jurisdiction: {
          type: Type.STRING,
          description:
            "Filtro opcional: civil, mercantil, familia, penal, social, contencioso, administrativa o extrajudicial.",
        },
      },
    },
  },
  {
    name: "obtener_expediente",
    description:
      "Obtiene el detalle completo de un expediente concreto (datos procesales, cliente, bitácora de actuaciones, documentos y plazos pendientes) a partir de su ID o número de referencia.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente si se conoce.",
        },
        reference_number: {
          type: Type.STRING,
          description: "Número de referencia del expediente (ej. 2026/0011).",
        },
      },
    },
  },
  {
    name: "buscar_en_documentos",
    description:
      "Busca documentos del despacho por nombre o por texto extraído de su contenido, opcionalmente filtrado a un expediente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Palabras clave a buscar en el nombre o texto interno del documento.",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID opcional del expediente al que limitar la búsqueda.",
        },
      },
    },
  },
  {
    name: "listar_plazos",
    description:
      "Lista los plazos procesales y tareas pendientes del despacho (vencidos, próximos 7 días o todos), opcionalmente filtrados por expediente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description: "vencidos, proximos_7_dias, pendientes o completados.",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID opcional del expediente.",
        },
      },
    },
  },
  {
    name: "calcular_plazo_lec",
    description:
      "Calcula de forma exacta y determinista un plazo procesal según la regla general civil española (arts. 130.2, 131.2-131.3, 133 y 135.5 LEC), incluyendo día de gracia hasta las 15:00 h. Úsala SIEMPRE que te pidan calcular un plazo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        notification_date: {
          type: Type.STRING,
          description: "Fecha de notificación en formato AAAA-MM-DD.",
        },
        amount: {
          type: Type.NUMBER,
          description: "Número entero de días, meses o años.",
        },
        unit: {
          type: Type.STRING,
          description: "habiles, naturales, meses o anios.",
        },
        urgent_august_enabled: {
          type: Type.BOOLEAN,
          description: "true si es actuación urgente con agosto hábil (art. 131.3 LEC).",
        },
      },
      required: ["notification_date", "amount", "unit"],
    },
  },
  {
    name: "anotar_actuacion",
    description:
      "Anota una nueva entrada en la bitácora de actuaciones de un expediente (nota interna, llamada, actuación, escrito o notificación).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente (o usa reference_number si no tienes el UUID).",
        },
        reference_number: {
          type: Type.STRING,
          description: "Número de referencia del expediente (ej. 2026/0011).",
        },
        activity_type: {
          type: Type.STRING,
          description: "nota, actuacion, llamada, escrito o notificacion.",
        },
        title: {
          type: Type.STRING,
          description: "Título breve y claro de la actuación.",
        },
        body: {
          type: Type.STRING,
          description: "Detalle o contenido de la actuación.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "crear_plazo_o_tarea",
    description:
      "Crea un nuevo plazo procesal o tarea en el despacho, opcionalmente vinculado a un expediente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Título del plazo o tarea.",
        },
        item_type: {
          type: Type.STRING,
          description: "plazo o tarea.",
        },
        due_date: {
          type: Type.STRING,
          description: "Fecha de vencimiento en formato AAAA-MM-DD.",
        },
        grace_date: {
          type: Type.STRING,
          description: "Fecha opcional de día de gracia (AAAA-MM-DD) si es plazo procesal.",
        },
        priority: {
          type: Type.STRING,
          description: "baja, media, alta o urgente.",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID opcional del expediente.",
        },
        reference_number: {
          type: Type.STRING,
          description: "Referencia opcional del expediente (ej. 2026/0011).",
        },
        notes: {
          type: Type.STRING,
          description: "Notas o fundamento del cómputo.",
        },
      },
      required: ["title", "due_date"],
    },
  },
];

async function resolveMatterId(
  supabase: SupabaseClient,
  userId: string,
  matterId?: string,
  referenceNumber?: string,
  fallbackMatterId?: string | null
): Promise<{ id: string; reference_number: string; title: string } | null> {
  if (matterId) {
    const { data } = await supabase
      .from("matters")
      .select("id, reference_number, title")
      .eq("id", matterId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) return data;
  }

  if (referenceNumber) {
    const { data } = await supabase
      .from("matters")
      .select("id, reference_number, title")
      .eq("user_id", userId)
      .ilike("reference_number", referenceNumber.trim())
      .maybeSingle();
    if (data) return data;
  }

  if (fallbackMatterId) {
    const { data } = await supabase
      .from("matters")
      .select("id, reference_number, title")
      .eq("id", fallbackMatterId)
      .eq("user_id", userId)
      .maybeSingle();
    if (data) return data;
  }

  return null;
}

export async function executeLexoraTool(
  name: string,
  args: Record<string, unknown>,
  ctx: {
    supabase: SupabaseClient;
    userId: string;
    emailVerified: boolean;
    currentMatterId?: string | null;
  }
): Promise<{ result: Record<string, unknown>; trace: ToolTraceItem }> {
  const label = LEXORA_TOOL_LABELS[name] ?? name;
  const { supabase, userId, emailVerified, currentMatterId } = ctx;

  try {
    switch (name) {
      case "listar_clientes": {
        const query = String(args.query ?? "").trim();
        const status = String(args.status ?? "").trim();
        const rgpdPendingOnly = Boolean(args.rgpd_pending_only);

        const { data } = await supabase
          .from("clients")
          .select("id, full_name, client_type, tax_id, email, phone, city, status, rgpd_consent")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100);

        const qNorm = normalizeSearchText(query);
        const filtered = ((data ?? []) as Client[]).filter((c) => {
          if (status && c.status !== status) return false;
          if (rgpdPendingOnly && c.rgpd_consent) return false;
          if (!qNorm) return true;
          const hay = normalizeSearchText(
            `${c.full_name} ${c.tax_id} ${c.email} ${c.phone} ${c.city}`
          );
          return hay.includes(qNorm);
        });

        return {
          result: { count: filtered.length, clients: filtered.slice(0, 20) },
          trace: {
            name,
            label,
            summary: `${filtered.length} cliente(s) encontrado(s)`,
            ok: true,
          },
        };
      }

      case "listar_expedientes": {
        const query = String(args.query ?? "").trim();
        const status = String(args.status ?? "en_curso").trim();
        const jurisdiction = String(args.jurisdiction ?? "").trim();

        const [{ data: mattersData }, { data: clientsData }] = await Promise.all([
          supabase
            .from("matters")
            .select(
              "id, client_id, reference_number, title, jurisdiction, status, court, case_number, opposing_party, procedural_phase, updated_at"
            )
            .eq("user_id", userId)
            .order("updated_at", { ascending: false })
            .limit(100),
          supabase.from("clients").select("id, full_name").eq("user_id", userId),
        ]);

        const clientMap = new Map(
          (clientsData ?? []).map((c) => [c.id, c.full_name])
        );
        const qNorm = normalizeSearchText(query);

        const filtered = ((mattersData ?? []) as Matter[])
          .filter((m) => {
            if (status === "en_curso") {
              if (!["abierto", "en_tramite", "suspendido"].includes(m.status)) {
                return false;
              }
            } else if (status && status !== "todos" && m.status !== status) {
              return false;
            }
            if (jurisdiction && m.jurisdiction !== jurisdiction) return false;
            if (!qNorm) return true;
            const clientName = clientMap.get(m.client_id) ?? "";
            const hay = normalizeSearchText(
              `${m.reference_number} ${m.title} ${clientName} ${m.court} ${m.case_number} ${m.opposing_party}`
            );
            return hay.includes(qNorm);
          })
          .slice(0, 20)
          .map((m) => ({
            id: m.id,
            reference_number: m.reference_number,
            title: m.title,
            client_name: clientMap.get(m.client_id) ?? "",
            jurisdiction: JURISDICTION_LABELS[m.jurisdiction] ?? m.jurisdiction,
            status: MATTER_STATUS_LABELS[m.status] ?? m.status,
            court: m.court,
            case_number: m.case_number,
            procedural_phase: m.procedural_phase,
            opposing_party: m.opposing_party,
          }));

        return {
          result: { count: filtered.length, matters: filtered },
          trace: {
            name,
            label,
            summary: `${filtered.length} expediente(s) localizado(s)`,
            ok: true,
          },
        };
      }

      case "obtener_expediente": {
        const resolved = await resolveMatterId(
          supabase,
          userId,
          typeof args.matter_id === "string" ? args.matter_id : undefined,
          typeof args.reference_number === "string"
            ? args.reference_number
            : undefined,
          currentMatterId
        );

        if (!resolved) {
          return {
            result: { error: "No se encontró ningún expediente con esa referencia." },
            trace: { name, label, summary: "Expediente no encontrado", ok: false },
          };
        }

        const [matterRes, activitiesRes, docsRes, deadlinesRes] =
          await Promise.all([
            supabase
              .from("matters")
              .select("*")
              .eq("id", resolved.id)
              .eq("user_id", userId)
              .single(),
            supabase
              .from("matter_activities")
              .select("activity_type, title, body, occurred_at, created_by_ai")
              .eq("matter_id", resolved.id)
              .eq("user_id", userId)
              .order("occurred_at", { ascending: false })
              .limit(10),
            supabase
              .from("documents")
              .select("id, name, category, created_at, ai_analysis")
              .eq("matter_id", resolved.id)
              .eq("user_id", userId)
              .order("created_at", { ascending: false })
              .limit(15),
            supabase
              .from("deadlines")
              .select("title, item_type, due_date, grace_date, priority, status")
              .eq("matter_id", resolved.id)
              .eq("user_id", userId)
              .order("due_date", { ascending: true })
              .limit(15),
          ]);

        const matter = matterRes.data as Matter;
        const { data: clientData } = await supabase
          .from("clients")
          .select("full_name, tax_id, email, phone, rgpd_consent")
          .eq("id", matter.client_id)
          .maybeSingle();

        return {
          result: {
            matter,
            client: clientData,
            recent_activities: (activitiesRes.data ?? []) as MatterActivity[],
            documents: docsRes.data ?? [],
            deadlines: deadlinesRes.data ?? [],
          },
          trace: {
            name,
            label,
            summary: `Leído exp. ${matter.reference_number}`,
            ok: true,
          },
        };
      }

      case "buscar_en_documentos": {
        const query = String(args.query ?? "").trim();
        const matterId =
          typeof args.matter_id === "string" && args.matter_id.trim()
            ? args.matter_id.trim()
            : currentMatterId || undefined;

        let req = supabase
          .from("documents")
          .select("id, name, category, matter_id, extracted_text, ai_analysis, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(60);

        if (matterId) {
          req = req.eq("matter_id", matterId);
        }

        const { data } = await req;
        const qNorm = normalizeSearchText(query);

        const matches = ((data ?? []) as DocumentRecord[])
          .filter((doc) => {
            if (!qNorm) return true;
            const hay = normalizeSearchText(`${doc.name} ${doc.extracted_text}`);
            return hay.includes(qNorm);
          })
          .slice(0, 8)
          .map((doc) => ({
            id: doc.id,
            name: doc.name,
            category: doc.category,
            matter_id: doc.matter_id,
            snippet: doc.extracted_text
              ? buildTextSnippet(doc.extracted_text, query, 280)
              : "",
            ai_summary: doc.ai_analysis?.summary ?? null,
          }));

        return {
          result: { count: matches.length, documents: matches },
          trace: {
            name,
            label,
            summary: `${matches.length} documento(s) relevante(s)`,
            ok: true,
          },
        };
      }

      case "listar_plazos": {
        const scope = String(args.scope ?? "pendientes").trim();
        const matterId =
          typeof args.matter_id === "string" && args.matter_id.trim()
            ? args.matter_id.trim()
            : undefined;
        const todayIso = new Date().toISOString().slice(0, 10);

        let req = supabase
          .from("deadlines")
          .select("*")
          .eq("user_id", userId)
          .order("due_date", { ascending: true })
          .limit(80);

        if (matterId) {
          req = req.eq("matter_id", matterId);
        }

        const [{ data: dlData }, { data: mattersData }] = await Promise.all([
          req,
          supabase
            .from("matters")
            .select("id, reference_number, title")
            .eq("user_id", userId),
        ]);

        const matterMap = new Map(
          (mattersData ?? []).map((m) => [
            m.id,
            `${m.reference_number} · ${m.title}`,
          ])
        );

        const filtered = ((dlData ?? []) as Deadline[])
          .filter((d) => {
            const delta = daysUntilDate(d.due_date, todayIso);
            if (scope === "vencidos") {
              return d.status === "pendiente" && delta < 0;
            }
            if (scope === "proximos_7_dias") {
              return d.status === "pendiente" && delta >= 0 && delta <= 7;
            }
            if (scope === "completados") {
              return d.status === "completado";
            }
            return d.status === "pendiente";
          })
          .slice(0, 20)
          .map((d) => ({
            id: d.id,
            title: d.title,
            item_type: d.item_type,
            due_date: d.due_date,
            grace_date: d.grace_date,
            days_until: daysUntilDate(d.due_date, todayIso),
            priority: d.priority,
            status: d.status,
            matter: d.matter_id ? matterMap.get(d.matter_id) ?? "" : "General",
          }));

        return {
          result: { today: todayIso, count: filtered.length, items: filtered },
          trace: {
            name,
            label,
            summary: `${filtered.length} plazo(s)/tarea(s) (${scope})`,
            ok: true,
          },
        };
      }

      case "calcular_plazo_lec": {
        const notificationDate = String(args.notification_date ?? "").trim();
        const amount = Math.floor(Number(args.amount ?? 0));
        const unit = String(args.unit ?? "habiles") as DeadlineUnit;
        const urgent = Boolean(args.urgent_august_enabled);

        const calc = calculateProceduralDeadline({
          notificationDate,
          amount,
          unit,
          urgentAugustEnabled: urgent,
        });

        return {
          result: {
            due_date: calc.dueDate,
            grace_date: calc.graceDate,
            start_date: calc.startDate,
            skipped_days_count: calc.skippedDays.length,
            explanation: calc.explanation,
            legal_disclaimer: calc.legalDisclaimer,
          },
          trace: {
            name,
            label,
            summary: `Vence ${calc.dueDate} (gracia ${calc.graceDate})`,
            ok: true,
          },
        };
      }

      case "anotar_actuacion": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "No se puede anotar la actuación porque el correo del usuario no está verificado.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const resolved = await resolveMatterId(
          supabase,
          userId,
          typeof args.matter_id === "string" ? args.matter_id : undefined,
          typeof args.reference_number === "string"
            ? args.reference_number
            : undefined,
          currentMatterId
        );

        if (!resolved) {
          return {
            result: {
              error:
                "Indica el número de referencia del expediente donde quieres anotar la actuación.",
            },
            trace: { name, label, summary: "Expediente no especificado", ok: false },
          };
        }

        const allowedTypes: ActivityType[] = [
          "nota",
          "actuacion",
          "llamada",
          "escrito",
          "notificacion",
        ];
        const rawType = String(args.activity_type ?? "nota") as ActivityType;
        const activityType = allowedTypes.includes(rawType) ? rawType : "nota";
        const title = String(args.title ?? "").trim().slice(0, 180);
        const body = String(args.body ?? "").trim().slice(0, 4000);

        if (title.length < 2) {
          return {
            result: { error: "Falta un título válido para la actuación." },
            trace: { name, label, summary: "Título inválido", ok: false },
          };
        }

        const { error } = await supabase.from("matter_activities").insert({
          user_id: userId,
          matter_id: resolved.id,
          activity_type: activityType,
          title,
          body,
          created_by_ai: true,
          occurred_at: new Date().toISOString(),
        });

        if (error) {
          return {
            result: { error: "No se pudo guardar la actuación en la base de datos." },
            trace: { name, label, summary: "Error al guardar", ok: false },
          };
        }

        await supabase
          .from("matters")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", resolved.id)
          .eq("user_id", userId);

        return {
          result: {
            ok: true,
            matter_reference: resolved.reference_number,
            matter_title: resolved.title,
            activity_type: activityType,
            title,
          },
          trace: {
            name,
            label,
            summary: `Anotado en ${resolved.reference_number}`,
            ok: true,
          },
        };
      }

      case "crear_plazo_o_tarea": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "No se puede crear el plazo o tarea porque el correo del usuario no está verificado.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const title = String(args.title ?? "").trim().slice(0, 180);
        const dueDate = String(args.due_date ?? "").trim();
        const graceDate =
          typeof args.grace_date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(args.grace_date.trim())
            ? args.grace_date.trim()
            : null;
        const itemType = args.item_type === "plazo" ? "plazo" : "tarea";
        const allowedPriorities: Priority[] = ["baja", "media", "alta", "urgente"];
        const rawPriority = String(args.priority ?? "media") as Priority;
        const priority = allowedPriorities.includes(rawPriority)
          ? rawPriority
          : "media";
        const notes = String(args.notes ?? "").trim().slice(0, 2000);

        if (title.length < 2 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
          return {
            result: {
              error: "Se necesita un título y una fecha válida (AAAA-MM-DD).",
            },
            trace: { name, label, summary: "Datos incompletos", ok: false },
          };
        }

        const resolved = await resolveMatterId(
          supabase,
          userId,
          typeof args.matter_id === "string" ? args.matter_id : undefined,
          typeof args.reference_number === "string"
            ? args.reference_number
            : undefined,
          currentMatterId
        );

        const { error } = await supabase.from("deadlines").insert({
          user_id: userId,
          matter_id: resolved?.id ?? null,
          title,
          item_type: itemType,
          due_date: dueDate,
          grace_date: graceDate,
          priority,
          status: "pendiente",
          notes,
          created_by_ai: true,
        });

        if (error) {
          return {
            result: { error: "No se pudo crear el plazo o tarea." },
            trace: { name, label, summary: "Error al guardar", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            title,
            item_type: itemType,
            due_date: dueDate,
            grace_date: graceDate,
            matter_reference: resolved?.reference_number ?? "General",
          },
          trace: {
            name,
            label,
            summary: `Creado ${itemType} (${dueDate})`,
            ok: true,
          },
        };
      }

      default:
        return {
          result: { error: `Herramienta desconocida: ${name}` },
          trace: { name, label, summary: "No reconocida", ok: false },
        };
    }
  } catch (err) {
    return {
      result: {
        error:
          err instanceof Error
            ? err.message
            : "Error ejecutando la herramienta.",
      },
      trace: { name, label, summary: "Error", ok: false },
    };
  }
}
