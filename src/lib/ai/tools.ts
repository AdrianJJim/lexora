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
import {
  clientSchema,
  contactSchema,
  matterActivitySchema,
  matterSchema,
} from "@/lib/validation/crm";
import { deadlineSchema } from "@/lib/validation/deadlines";
import {
  checkConflictOfInterest,
  type ConflictSourceClient,
  type ConflictSourceContact,
  type ConflictSourceMatter,
} from "@/lib/legal/conflicts";
import type {
  ActivityType,
  Client,
  Deadline,
  DocumentRecord,
  Jurisdiction,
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

export interface AssistantNavigationTarget {
  href: string;
  label: string;
}

export const LEXORA_TOOL_LABELS: Record<string, string> = {
  listar_clientes: "Consultar clientes",
  listar_expedientes: "Consultar expedientes",
  obtener_expediente: "Leer ficha de expediente",
  abrir_ficha: "Abrir ficha en pantalla",
  buscar_en_documentos: "Buscar en documentos",
  listar_plazos: "Consultar plazos y tareas",
  calcular_plazo_lec: "Calcular plazo procesal (LEC)",
  anotar_actuacion: "Anotar actuación en bitácora",
  crear_plazo_o_tarea: "Crear plazo o tarea",
  crear_cliente: "Dar de alta cliente",
  crear_expediente: "Crear nuevo expediente",
  actualizar_cliente: "Actualizar ficha de cliente",
  comprobar_conflicto_intereses: "Comprobar conflicto de intereses",
  gestionar_contactos: "Consultar o guardar contactos",
  mensajes_cliente: "Mensajes con el cliente",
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
    name: "abrir_ficha",
    description:
      "Abre directamente en pantalla la ficha de un expediente, un cliente o una sección de Lexora (inicio, clientes, expedientes, documentos, plazos, perfil). Úsala siempre que el usuario pida abrir, ir a o mostrar un expediente, cliente o sección.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_type: {
          type: Type.STRING,
          description: "expediente, cliente o seccion.",
        },
        query: {
          type: Type.STRING,
          description:
            "Referencia, título o nombre del expediente o cliente a abrir (ej. '2026/0011', 'despido', 'MercaSur').",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID exacto del expediente si se conoce.",
        },
        client_id: {
          type: Type.STRING,
          description: "UUID exacto del cliente si se conoce.",
        },
        section: {
          type: Type.STRING,
          description:
            "Si target_type es seccion: inicio, clientes, expedientes, documentos, plazos o perfil.",
        },
      },
      required: ["target_type"],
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
  {
    name: "crear_cliente",
    description:
      "Da de alta un nuevo cliente en el despacho aplicando exactamente las mismas verificaciones que el programa: exige Nombre o razón social y DNI/CIF/NIE obligatorio, comprueba su dígito/letra de control oficial y verifica que no exista ya otro cliente con ese mismo documento. NO la llames si el usuario no te ha dado todavía ambos campos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        full_name: {
          type: Type.STRING,
          description: "Nombre completo o razón social del cliente (obligatorio).",
        },
        tax_id: {
          type: Type.STRING,
          description: "DNI, NIE o CIF oficial válido del cliente (obligatorio).",
        },
        client_type: {
          type: Type.STRING,
          description: "individual (Particular) o company (Empresa). Opcional.",
        },
        email: {
          type: Type.STRING,
          description: "Correo electrónico opcional.",
        },
        phone: {
          type: Type.STRING,
          description: "Teléfono opcional.",
        },
        city: {
          type: Type.STRING,
          description: "Ciudad opcional.",
        },
        address: {
          type: Type.STRING,
          description: "Dirección opcional.",
        },
        status: {
          type: Type.STRING,
          description: "active, potential o inactive. Por defecto active.",
        },
        rgpd_consent: {
          type: Type.BOOLEAN,
          description: "true si el RGPD ya está firmado.",
        },
        notes: {
          type: Type.STRING,
          description: "Notas internas opcionales.",
        },
      },
      required: ["full_name", "tax_id"],
    },
  },
  {
    name: "crear_expediente",
    description:
      "Crea (abre) un expediente nuevo en el despacho vinculado a un cliente existente (por ID o nombre) y asigna automáticamente la siguiente referencia correlativa (AAAA/NNNN). Si el cliente aún no existe, requiere también su DNI/CIF/NIE válido (new_client_tax_id).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Título claro del asunto o expediente.",
        },
        client_name: {
          type: Type.STRING,
          description:
            "Nombre del cliente existente (o nombre del nuevo cliente si aún no existe).",
        },
        client_id: {
          type: Type.STRING,
          description: "UUID del cliente si ya se conoce.",
        },
        new_client_tax_id: {
          type: Type.STRING,
          description:
            "DNI/CIF/NIE válido obligatorio SOLO si el cliente aún no existe en el despacho.",
        },
        jurisdiction: {
          type: Type.STRING,
          description:
            "civil, mercantil, familia, penal, social, contencioso, administrativa o extrajudicial.",
        },
        court: {
          type: Type.STRING,
          description: "Órgano judicial opcional.",
        },
        opposing_party: {
          type: Type.STRING,
          description: "Parte contraria opcional.",
        },
        description: {
          type: Type.STRING,
          description: "Descripción o antecedentes iniciales opcionales.",
        },
      },
      required: ["title", "client_name"],
    },
  },
  {
    name: "actualizar_cliente",
    description:
      "Actualiza datos de un cliente existente por su nombre o NIF: marcar que ha firmado el consentimiento RGPD, añadir o quitar etiquetas (ej. VIP, Moroso, Iguala), pasar de potencial a activo o inactivo, o actualizar notas/contacto.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        client_name: {
          type: Type.STRING,
          description: "Nombre o apellidos del cliente a actualizar.",
        },
        tax_id: {
          type: Type.STRING,
          description: "DNI/NIE/CIF opcional para localizar al cliente.",
        },
        rgpd_consent: {
          type: Type.BOOLEAN,
          description: "true para marcar RGPD firmado, false para pendiente.",
        },
        status: {
          type: Type.STRING,
          description: "active, potential o inactive.",
        },
        add_tag: {
          type: Type.STRING,
          description: "Etiqueta a añadir al cliente (ej. VIP, Moroso).",
        },
        remove_tag: {
          type: Type.STRING,
          description: "Etiqueta a quitar del cliente.",
        },
        referral_source: {
          type: Type.STRING,
          description: "Cómo nos conoció.",
        },
        notes: {
          type: Type.STRING,
          description: "Nuevas notas a añadir a la ficha.",
        },
      },
    },
  },
  {
    name: "comprobar_conflicto_intereses",
    description:
      "Comprueba un conflicto de intereses buscando un nombre, razón social o NIF en tres columnas: Como cliente, Como parte contraria (en expedientes) y En contactos, devolviendo el nivel ALTO, REVISAR o SIN_COINCIDENCIAS.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Nombre, apellidos o razón social a comprobar.",
        },
        tax_id: {
          type: Type.STRING,
          description: "DNI, NIE o CIF opcional a comprobar.",
        },
      },
    },
  },
  {
    name: "gestionar_contactos",
    description:
      "Lista o guarda contactos profesionales del despacho que no son clientes (procurador, perito, abogado_contrario, parte_contraria, juzgado, notario u otro).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "listar o guardar.",
        },
        contact_type: {
          type: Type.STRING,
          description:
            "procurador, perito, abogado_contrario, parte_contraria, juzgado, notario u otro.",
        },
        full_name: {
          type: Type.STRING,
          description: "Nombre del contacto (obligatorio al guardar) o texto a buscar al listar.",
        },
        organization: {
          type: Type.STRING,
          description: "Despacho, empresa u órgano judicial.",
        },
        bar_number: {
          type: Type.STRING,
          description: "Número de colegiado/a opcional.",
        },
        phone: {
          type: Type.STRING,
          description: "Teléfono opcional.",
        },
        email: {
          type: Type.STRING,
          description: "Correo electrónico opcional.",
        },
        city: {
          type: Type.STRING,
          description: "Ciudad opcional.",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "mensajes_cliente",
    description:
      "Consulta los mensajes recientes del portal/historial de un cliente o le envía una respuesta a su portal del cliente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "listar o responder.",
        },
        client_name: {
          type: Type.STRING,
          description: "Nombre del cliente.",
        },
        body: {
          type: Type.STRING,
          description: "Texto del mensaje a enviar al portal si action es responder.",
        },
      },
      required: ["action", "client_name"],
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
): Promise<{
  result: Record<string, unknown>;
  trace: ToolTraceItem;
  navigateTo?: AssistantNavigationTarget;
}> {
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
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(100);

        const qNorm = normalizeSearchText(query);
        const filtered = ((data ?? []) as Client[]).filter((c) => {
          if (c.deleted_at) return false;
          if (status && c.status !== status) return false;
          if (rgpdPendingOnly && c.rgpd_consent) return false;
          if (!qNorm) return true;
          const hay = normalizeSearchText(
            `${c.full_name} ${c.tax_id} ${c.email} ${c.phone} ${c.city} ${(c.tags ?? []).join(" ")} ${c.referral_source ?? ""}`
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

      case "abrir_ficha": {
        const targetType = String(args.target_type ?? "expediente")
          .trim()
          .toLowerCase();
        const query = String(args.query ?? "").trim();

        if (targetType === "seccion") {
          const sectionKey = String(args.section ?? query)
            .trim()
            .toLowerCase();
          const sectionMap: Record<string, AssistantNavigationTarget> = {
            inicio: { href: "/app", label: "Inicio" },
            clientes: { href: "/app/clientes", label: "Clientes" },
            expedientes: { href: "/app/expedientes", label: "Expedientes" },
            documentos: { href: "/app/documentos", label: "Documentos" },
            plazos: { href: "/app/plazos", label: "Plazos y tareas" },
            perfil: { href: "/app/perfil", label: "Mi perfil" },
          };
          const target = sectionMap[sectionKey];
          if (!target) {
            return {
              result: {
                error:
                  "Sección no reconocida. Usa inicio, clientes, expedientes, documentos, plazos o perfil.",
              },
              trace: { name, label, summary: "Sección no reconocida", ok: false },
            };
          }
          return {
            result: { ok: true, opened: target.label, href: target.href },
            trace: { name, label, summary: `Abriendo ${target.label}`, ok: true },
            navigateTo: target,
          };
        }

        if (targetType === "cliente") {
          const clientId =
            typeof args.client_id === "string" ? args.client_id.trim() : "";
          const { data: clientsData } = await supabase
            .from("clients")
            .select("id, full_name, tax_id")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(100);

          const clients = (clientsData ?? []) as Array<{
            id: string;
            full_name: string;
            tax_id: string;
          }>;
          const qNorm = normalizeSearchText(query);
          const match =
            (clientId ? clients.find((c) => c.id === clientId) : undefined) ??
            (qNorm
              ? clients.find((c) =>
                  normalizeSearchText(`${c.full_name} ${c.tax_id}`).includes(
                    qNorm
                  )
                )
              : clients[0]);

          if (!match) {
            return {
              result: {
                error: "No encontré ningún cliente con ese nombre o NIF.",
              },
              trace: { name, label, summary: "Cliente no encontrado", ok: false },
            };
          }

          const nav: AssistantNavigationTarget = {
            href: `/app/clientes/${match.id}`,
            label: match.full_name,
          };
          return {
            result: { ok: true, opened: nav.label, href: nav.href },
            trace: { name, label, summary: `Abriendo ${match.full_name}`, ok: true },
            navigateTo: nav,
          };
        }

        // target_type === "expediente"
        const explicitId =
          typeof args.matter_id === "string" ? args.matter_id.trim() : "";
        const [{ data: mattersData }, { data: clientsData }] = await Promise.all([
          supabase
            .from("matters")
            .select("id, client_id, reference_number, title, status, updated_at")
            .eq("user_id", userId)
            .order("updated_at", { ascending: false })
            .limit(100),
          supabase.from("clients").select("id, full_name").eq("user_id", userId),
        ]);

        const clientMap = new Map(
          (clientsData ?? []).map((c) => [c.id, c.full_name])
        );
        const matters = (mattersData ?? []) as Array<{
          id: string;
          client_id: string;
          reference_number: string;
          title: string;
          status: string;
        }>;

        if (matters.length === 0) {
          return {
            result: { error: "Todavía no hay expedientes creados en tu despacho." },
            trace: { name, label, summary: "Sin expedientes", ok: false },
          };
        }

        const qNorm = normalizeSearchText(query);
        let match = explicitId
          ? matters.find((m) => m.id === explicitId)
          : undefined;

        if (!match && qNorm) {
          match =
            matters.find(
              (m) => normalizeSearchText(m.reference_number) === qNorm
            ) ??
            matters.find((m) =>
              normalizeSearchText(
                `${m.reference_number} ${m.title} ${clientMap.get(m.client_id) ?? ""}`
              ).includes(qNorm)
            );
        }

        if (!match && !qNorm) {
          match = matters[0];
        }

        if (!match) {
          return {
            result: {
              error: `No encontré ningún expediente que coincida con "${query}".`,
              available_matters: matters.slice(0, 6).map((m) => ({
                reference_number: m.reference_number,
                title: m.title,
                client_name: clientMap.get(m.client_id) ?? "",
              })),
            },
            trace: { name, label, summary: "Expediente no localizado", ok: false },
          };
        }

        const nav: AssistantNavigationTarget = {
          href: `/app/expedientes/${match.id}`,
          label: `${match.reference_number} · ${match.title}`,
        };
        return {
          result: {
            ok: true,
            opened: nav.label,
            href: nav.href,
            matter_id: match.id,
            reference_number: match.reference_number,
            title: match.title,
            client_name: clientMap.get(match.client_id) ?? "",
          },
          trace: {
            name,
            label,
            summary: `Abriendo exp. ${match.reference_number}`,
            ok: true,
          },
          navigateTo: nav,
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

        const parsedActivity = matterActivitySchema.safeParse({
          matterId: resolved.id,
          activityType,
          title: String(args.title ?? "").trim(),
          body: String(args.body ?? "").trim(),
        });

        if (!parsedActivity.success) {
          return {
            result: {
              error:
                parsedActivity.error.issues[0]?.message ??
                "Datos de la actuación no válidos.",
            },
            trace: { name, label, summary: "Validación fallida", ok: false },
          };
        }

        const { error } = await supabase.from("matter_activities").insert({
          user_id: userId,
          matter_id: parsedActivity.data.matterId,
          activity_type: parsedActivity.data.activityType,
          title: parsedActivity.data.title,
          body: parsedActivity.data.body,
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
            activity_type: parsedActivity.data.activityType,
            title: parsedActivity.data.title,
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

        const resolved = await resolveMatterId(
          supabase,
          userId,
          typeof args.matter_id === "string" ? args.matter_id : undefined,
          typeof args.reference_number === "string"
            ? args.reference_number
            : undefined,
          currentMatterId
        );

        const allowedPriorities: Priority[] = ["baja", "media", "alta", "urgente"];
        const rawPriority = String(args.priority ?? "media") as Priority;
        const priority = allowedPriorities.includes(rawPriority)
          ? rawPriority
          : "media";

        const parsedDeadline = deadlineSchema.safeParse({
          matterId: resolved?.id ?? "",
          title: String(args.title ?? "").trim(),
          itemType: args.item_type === "plazo" ? "plazo" : "tarea",
          dueDate: String(args.due_date ?? "").trim(),
          graceDate:
            typeof args.grace_date === "string" ? args.grace_date.trim() : "",
          priority,
          notes: String(args.notes ?? "").trim(),
        });

        if (!parsedDeadline.success) {
          return {
            result: {
              error:
                parsedDeadline.error.issues[0]?.message ??
                "Se necesita un título y una fecha válida (AAAA-MM-DD).",
            },
            trace: { name, label, summary: "Datos incompletos", ok: false },
          };
        }

        const { error } = await supabase.from("deadlines").insert({
          user_id: userId,
          matter_id: parsedDeadline.data.matterId || null,
          title: parsedDeadline.data.title,
          item_type: parsedDeadline.data.itemType,
          due_date: parsedDeadline.data.dueDate,
          grace_date: parsedDeadline.data.graceDate || null,
          priority: parsedDeadline.data.priority,
          status: "pendiente",
          notes: parsedDeadline.data.notes,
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
            title: parsedDeadline.data.title,
            item_type: parsedDeadline.data.itemType,
            due_date: parsedDeadline.data.dueDate,
            grace_date: parsedDeadline.data.graceDate || null,
            matter_reference: resolved?.reference_number ?? "General",
          },
          trace: {
            name,
            label,
            summary: `Creado ${parsedDeadline.data.itemType} (${parsedDeadline.data.dueDate})`,
            ok: true,
          },
        };
      }

      case "crear_cliente": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "No se puede crear el cliente porque el correo del usuario no está verificado.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const rawType = String(args.client_type ?? "individual")
          .trim()
          .toLowerCase();
        const clientType =
          rawType === "company" || rawType === "empresa"
            ? "company"
            : "individual";
        const rawStatus = String(args.status ?? "active").trim().toLowerCase();
        const status =
          rawStatus === "potential" || rawStatus === "inactive"
            ? rawStatus
            : "active";

        const parsedClient = clientSchema.safeParse({
          fullName: String(args.full_name ?? "").trim(),
          taxId: String(args.tax_id ?? "").trim(),
          clientType,
          email: String(args.email ?? "").trim(),
          phone: String(args.phone ?? "").trim(),
          address: String(args.address ?? "").trim(),
          city: String(args.city ?? "").trim(),
          status,
          rgpdConsent: Boolean(args.rgpd_consent),
          notes: String(args.notes ?? "").trim(),
        });

        if (!parsedClient.success) {
          return {
            result: {
              error:
                parsedClient.error.issues[0]?.message ??
                "Revisa el nombre y el DNI/CIF/NIE del cliente.",
              missing_or_invalid: parsedClient.error.issues.map((i) => ({
                field: i.path.join("."),
                message: i.message,
              })),
            },
            trace: {
              name,
              label,
              summary: "Validación rechazada",
              ok: false,
            },
          };
        }

        // Misma verificación de duplicado por DNI/CIF/NIE que en el formulario del CRM
        const { data: existingClient } = await supabase
          .from("clients")
          .select("id, full_name, tax_id")
          .eq("user_id", userId)
          .ilike("tax_id", parsedClient.data.taxId)
          .maybeSingle();

        if (existingClient) {
          return {
            result: {
              error: `Ya existe un cliente registrado con el DNI/CIF/NIE ${parsedClient.data.taxId} (${existingClient.full_name}).`,
              duplicate_client_id: existingClient.id,
              duplicate_client_name: existingClient.full_name,
            },
            trace: {
              name,
              label,
              summary: `DNI/CIF duplicado (${parsedClient.data.taxId})`,
              ok: false,
            },
          };
        }

        const { data: created, error: createErr } = await supabase
          .from("clients")
          .insert({
            user_id: userId,
            full_name: parsedClient.data.fullName,
            client_type: parsedClient.data.clientType,
            tax_id: parsedClient.data.taxId,
            email: parsedClient.data.email,
            phone: parsedClient.data.phone,
            address: parsedClient.data.address,
            city: parsedClient.data.city,
            status: parsedClient.data.status,
            rgpd_consent: parsedClient.data.rgpdConsent,
            notes: parsedClient.data.notes,
          })
          .select("id, full_name, tax_id")
          .single();

        if (createErr || !created) {
          return {
            result: { error: "No se pudo guardar el cliente en la base de datos." },
            trace: { name, label, summary: "Error al guardar", ok: false },
          };
        }

        const nav: AssistantNavigationTarget = {
          href: `/app/clientes/${created.id}`,
          label: created.full_name,
        };

        return {
          result: {
            ok: true,
            client_id: created.id,
            full_name: created.full_name,
            tax_id: created.tax_id,
            client_type: parsedClient.data.clientType,
            rgpd_consent: parsedClient.data.rgpdConsent,
            href: nav.href,
          },
          trace: {
            name,
            label,
            summary: `Alta cliente ${created.full_name} (${created.tax_id})`,
            ok: true,
          },
          navigateTo: nav,
        };
      }

      case "crear_expediente": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "No se puede crear el expediente porque el correo del usuario no está verificado.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const title = String(args.title ?? "").trim().slice(0, 180);
        const clientName = String(args.client_name ?? "").trim().slice(0, 160);
        const explicitClientId =
          typeof args.client_id === "string" ? args.client_id.trim() : "";
        const newClientTaxIdRaw = String(args.new_client_tax_id ?? "").trim();

        if (title.length < 2) {
          return {
            result: { error: "Falta el título del nuevo expediente." },
            trace: { name, label, summary: "Título incompleto", ok: false },
          };
        }

        let resolvedClientId = "";
        let resolvedClientName = clientName;

        const { data: clientsData } = await supabase
          .from("clients")
          .select("id, full_name, tax_id")
          .eq("user_id", userId)
          .limit(100);

        const clients = (clientsData ?? []) as Array<{
          id: string;
          full_name: string;
          tax_id: string;
        }>;

        if (explicitClientId) {
          const found = clients.find((c) => c.id === explicitClientId);
          if (found) {
            resolvedClientId = found.id;
            resolvedClientName = found.full_name;
          }
        }

        if (!resolvedClientId && clientName) {
          const qNorm = normalizeSearchText(clientName);
          const found = clients.find((c) =>
            normalizeSearchText(c.full_name).includes(qNorm)
          );
          if (found) {
            resolvedClientId = found.id;
            resolvedClientName = found.full_name;
          }
        }

        if (!resolvedClientId) {
          const parsedNewClient = clientSchema.safeParse({
            fullName: clientName,
            taxId: newClientTaxIdRaw,
            clientType: "individual",
            status: "active",
          });

          if (!parsedNewClient.success) {
            return {
              result: {
                error:
                  "El cliente indicado aún no existe en el despacho. Para darlo de alta junto con el expediente necesitas su Nombre completo y un DNI/CIF/NIE oficial válido.",
                validation_detail: parsedNewClient.error.issues[0]?.message,
              },
              trace: {
                name,
                label,
                summary: "Falta DNI/CIF válido del cliente nuevo",
                ok: false,
              },
            };
          }

          // Comprobar duplicado del DNI/CIF/NIE antes de crear
          const duplicate = clients.find(
            (c) =>
              c.tax_id.toUpperCase() === parsedNewClient.data.taxId.toUpperCase()
          );
          if (duplicate) {
            return {
              result: {
                error: `Ya existe un cliente con el DNI/CIF/NIE ${parsedNewClient.data.taxId} (${duplicate.full_name}). Confirma si quieres abrir el expediente para ese cliente.`,
              },
              trace: {
                name,
                label,
                summary: "DNI/CIF ya registrado",
                ok: false,
              },
            };
          }

          const { data: newClient, error: cErr } = await supabase
            .from("clients")
            .insert({
              user_id: userId,
              full_name: parsedNewClient.data.fullName,
              tax_id: parsedNewClient.data.taxId,
              client_type: "individual",
              status: "active",
            })
            .select("id, full_name")
            .single();

          if (cErr || !newClient) {
            return {
              result: { error: "No se pudo crear el cliente asociado." },
              trace: { name, label, summary: "Error creando cliente", ok: false },
            };
          }
          resolvedClientId = newClient.id;
          resolvedClientName = newClient.full_name;
        }

        const allowedJurisdictions: Jurisdiction[] = [
          "civil",
          "mercantil",
          "familia",
          "penal",
          "social",
          "contencioso",
          "administrativa",
          "extrajudicial",
        ];
        const rawJur = String(args.jurisdiction ?? "civil")
          .trim()
          .toLowerCase() as Jurisdiction;
        const jurisdiction = allowedJurisdictions.includes(rawJur)
          ? rawJur
          : "civil";

        const parsedMatter = matterSchema.safeParse({
          clientId: resolvedClientId,
          title,
          jurisdiction,
          status: "abierto",
          court: String(args.court ?? "").trim(),
          opposingParty: String(args.opposing_party ?? "").trim(),
          description: String(args.description ?? "").trim(),
        });

        if (!parsedMatter.success) {
          return {
            result: {
              error:
                parsedMatter.error.issues[0]?.message ??
                "Revisa los campos del expediente.",
            },
            trace: { name, label, summary: "Validación fallida", ok: false },
          };
        }

        // Generar siguiente referencia correlativa AAAA/NNNN
        const year = new Date().getFullYear();
        const prefix = `${year}/`;
        const { data: existingRefs } = await supabase
          .from("matters")
          .select("reference_number")
          .eq("user_id", userId)
          .like("reference_number", `${prefix}%`);

        let maxNum = 0;
        for (const row of existingRefs ?? []) {
          const num = Number.parseInt(
            String(row.reference_number ?? "").slice(prefix.length),
            10
          );
          if (Number.isFinite(num) && num > maxNum) maxNum = num;
        }
        const referenceNumber = `${prefix}${String(maxNum + 1).padStart(4, "0")}`;

        const { data: createdMatter, error: mErr } = await supabase
          .from("matters")
          .insert({
            user_id: userId,
            client_id: resolvedClientId,
            reference_number: referenceNumber,
            title: parsedMatter.data.title,
            jurisdiction: parsedMatter.data.jurisdiction,
            status: "abierto",
            court: parsedMatter.data.court,
            opposing_party: parsedMatter.data.opposingParty,
            description: parsedMatter.data.description,
          })
          .select("id, reference_number, title")
          .single();

        if (mErr || !createdMatter) {
          return {
            result: { error: "No se pudo crear el expediente en la base de datos." },
            trace: { name, label, summary: "Error al crear", ok: false },
          };
        }

        const nav: AssistantNavigationTarget = {
          href: `/app/expedientes/${createdMatter.id}`,
          label: `${createdMatter.reference_number} · ${createdMatter.title}`,
        };

        return {
          result: {
            ok: true,
            matter_id: createdMatter.id,
            reference_number: createdMatter.reference_number,
            title: createdMatter.title,
            client_name: resolvedClientName,
            jurisdiction: JURISDICTION_LABELS[jurisdiction],
            href: nav.href,
          },
          trace: {
            name,
            label,
            summary: `Creado exp. ${createdMatter.reference_number}`,
            ok: true,
          },
          navigateTo: nav,
        };
      }

      case "actualizar_cliente": {
        if (!emailVerified) {
          return {
            result: { error: "Debes verificar tu correo antes de modificar clientes." },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const qName = normalizeSearchText(String(args.client_name ?? ""));
        const qTax = String(args.tax_id ?? "").trim().toUpperCase();
        if (!qName && !qTax) {
          return {
            result: { error: "Indica el nombre o NIF del cliente a actualizar." },
            trace: { name, label, summary: "Falta cliente", ok: false },
          };
        }

        const { data: clientsData } = await supabase
          .from("clients")
          .select("*")
          .eq("user_id", userId)
          .limit(200);

        const match = ((clientsData ?? []) as Client[]).find((c) => {
          if (c.deleted_at) return false;
          if (qTax && c.tax_id.toUpperCase() === qTax) return true;
          if (qName && normalizeSearchText(c.full_name).includes(qName)) return true;
          return false;
        });

        if (!match) {
          return {
            result: { error: "No se encontró ningún cliente con ese nombre o NIF." },
            trace: { name, label, summary: "Cliente no encontrado", ok: false },
          };
        }

        const patch: Record<string, unknown> = {};
        if (typeof args.rgpd_consent === "boolean") {
          patch.rgpd_consent = args.rgpd_consent;
        }
        const st = String(args.status ?? "").trim();
        if (st === "active" || st === "potential" || st === "inactive") {
          patch.status = st;
        }
        if (args.referral_source !== undefined) {
          patch.referral_source = String(args.referral_source).trim().slice(0, 140);
        }
        if (args.notes !== undefined) {
          const extra = String(args.notes).trim();
          patch.notes = match.notes ? `${match.notes}\n${extra}` : extra;
        }

        let nextTags = [...(match.tags ?? [])];
        const addTag = String(args.add_tag ?? "").trim();
        const removeTag = String(args.remove_tag ?? "").trim();
        if (addTag && !nextTags.some((t) => t.toLowerCase() === addTag.toLowerCase())) {
          nextTags.push(addTag.slice(0, 40));
          patch.tags = nextTags;
        }
        if (removeTag) {
          nextTags = nextTags.filter((t) => t.toLowerCase() !== removeTag.toLowerCase());
          patch.tags = nextTags;
        }

        if (Object.keys(patch).length === 0) {
          return {
            result: { error: "No se indicó ningún cambio para aplicar a la ficha." },
            trace: { name, label, summary: "Sin cambios", ok: false },
          };
        }

        const { error: updErr } = await supabase
          .from("clients")
          .update(patch)
          .eq("id", match.id)
          .eq("user_id", userId);

        if (updErr) {
          return {
            result: { error: "No se pudo actualizar la ficha del cliente." },
            trace: { name, label, summary: "Error al actualizar", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            client_id: match.id,
            full_name: match.full_name,
            updated_fields: Object.keys(patch),
            href: `/app/clientes/${match.id}`,
          },
          trace: {
            name,
            label,
            summary: `Actualizado ${match.full_name}`,
            ok: true,
          },
        };
      }

      case "comprobar_conflicto_intereses": {
        const query = String(args.query ?? "").trim();
        const taxId = String(args.tax_id ?? "").trim();
        if (!query && !taxId) {
          return {
            result: { error: "Indica el nombre, razón social o NIF a comprobar." },
            trace: { name, label, summary: "Faltan datos", ok: false },
          };
        }

        const [clientsRes, mattersRes, contactsRes] = await Promise.all([
          supabase.from("clients").select("*").eq("user_id", userId).limit(300),
          supabase
            .from("matters")
            .select(
              "id, client_id, reference_number, title, status, opposing_party, opposing_counsel"
            )
            .eq("user_id", userId)
            .limit(300),
          supabase
            .from("contacts")
            .select("id, full_name, contact_type, organization, tax_id, deleted_at")
            .eq("user_id", userId)
            .limit(300),
        ]);

        const conflict = checkConflictOfInterest(
          { query, taxId },
          (clientsRes.data ?? []) as ConflictSourceClient[],
          (mattersRes.data ?? []) as ConflictSourceMatter[],
          (contactsRes.data ?? []) as ConflictSourceContact[]
        );

        const total =
          conflict.asClient.length +
          conflict.asOpposing.length +
          conflict.inContacts.length;

        return {
          result: {
            ok: true,
            level: conflict.level,
            como_cliente: conflict.asClient,
            como_parte_contraria: conflict.asOpposing,
            en_contactos: conflict.inContacts,
          },
          trace: {
            name,
            label,
            summary: `Nivel ${conflict.level} (${total} coincidencia(s))`,
            ok: true,
          },
        };
      }

      case "gestionar_contactos": {
        const action = String(args.action ?? "listar").trim().toLowerCase();
        if (action === "guardar") {
          if (!emailVerified) {
            return {
              result: { error: "Verifica tu correo antes de guardar contactos." },
              trace: { name, label, summary: "Correo sin verificar", ok: false },
            };
          }
          const parsed = contactSchema.safeParse({
            contactType: String(args.contact_type ?? "otro").trim().toLowerCase(),
            fullName: String(args.full_name ?? "").trim(),
            organization: String(args.organization ?? "").trim(),
            barNumber: String(args.bar_number ?? "").trim(),
            phone: String(args.phone ?? "").trim(),
            email: String(args.email ?? "").trim(),
            city: String(args.city ?? "").trim(),
          });
          if (!parsed.success) {
            return {
              result: {
                error:
                  parsed.error.issues[0]?.message ?? "Datos de contacto inválidos.",
              },
              trace: { name, label, summary: "Validación fallida", ok: false },
            };
          }

          const { data: created, error: ctErr } = await supabase
            .from("contacts")
            .insert({
              user_id: userId,
              contact_type: parsed.data.contactType,
              full_name: parsed.data.fullName,
              organization: parsed.data.organization,
              bar_number: parsed.data.barNumber,
              phone: parsed.data.phone,
              email: parsed.data.email,
              city: parsed.data.city,
            })
            .select("id, full_name, contact_type")
            .single();

          if (ctErr || !created) {
            return {
              result: {
                error:
                  "No se pudo guardar el contacto (asegúrate de haber ejecutado la migración 005).",
              },
              trace: { name, label, summary: "Error al guardar", ok: false },
            };
          }

          return {
            result: { ok: true, contact: created },
            trace: {
              name,
              label,
              summary: `Guardado ${created.full_name}`,
              ok: true,
            },
          };
        }

        const q = normalizeSearchText(String(args.full_name ?? ""));
        const typeFilter = String(args.contact_type ?? "").trim();
        const { data: contactsList } = await supabase
          .from("contacts")
          .select("*")
          .eq("user_id", userId)
          .limit(100);

        const matched = (contactsList ?? []).filter((ct) => {
          if (ct.deleted_at) return false;
          if (typeFilter && ct.contact_type !== typeFilter) return false;
          if (!q) return true;
          return normalizeSearchText(
            `${ct.full_name} ${ct.organization} ${ct.bar_number} ${ct.city}`
          ).includes(q);
        });

        return {
          result: { count: matched.length, contacts: matched.slice(0, 20) },
          trace: {
            name,
            label,
            summary: `${matched.length} contacto(s)`,
            ok: true,
          },
        };
      }

      case "mensajes_cliente": {
        const action = String(args.action ?? "listar").trim().toLowerCase();
        const qName = normalizeSearchText(String(args.client_name ?? ""));
        const { data: clientsList } = await supabase
          .from("clients")
          .select("id, full_name, deleted_at")
          .eq("user_id", userId)
          .limit(200);

        const clientMatch = (clientsList ?? []).find(
          (c) => !c.deleted_at && qName && normalizeSearchText(c.full_name).includes(qName)
        );
        if (!clientMatch) {
          return {
            result: { error: "No encontré ningún cliente con ese nombre." },
            trace: { name, label, summary: "Cliente no encontrado", ok: false },
          };
        }

        if (action === "responder") {
          const body = String(args.body ?? "").trim();
          if (!body) {
            return {
              result: { error: "Indica el texto de respuesta para el portal." },
              trace: { name, label, summary: "Falta mensaje", ok: false },
            };
          }
          const { error: msgErr } = await supabase.from("client_messages").insert({
            user_id: userId,
            client_id: clientMatch.id,
            sender_role: "lawyer",
            channel: "portal",
            body,
            read_by_lawyer: true,
            read_by_client: false,
          });
          if (msgErr) {
            return {
              result: { error: "No se pudo enviar el mensaje al portal." },
              trace: { name, label, summary: "Error al enviar", ok: false },
            };
          }
          return {
            result: {
              ok: true,
              client_name: clientMatch.full_name,
              sent_body: body,
            },
            trace: {
              name,
              label,
              summary: `Mensaje enviado a ${clientMatch.full_name}`,
              ok: true,
            },
          };
        }

        const { data: msgs } = await supabase
          .from("client_messages")
          .select("id, sender_role, channel, body, read_by_lawyer, created_at")
          .eq("user_id", userId)
          .eq("client_id", clientMatch.id)
          .order("created_at", { ascending: false })
          .limit(15);

        return {
          result: {
            client_name: clientMatch.full_name,
            messages: msgs ?? [],
          },
          trace: {
            name,
            label,
            summary: `${(msgs ?? []).length} mensaje(s) de ${clientMatch.full_name}`,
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
