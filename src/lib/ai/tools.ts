import { Type, type FunctionDeclaration } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  calculateProceduralDeadline,
  daysUntilDate,
  type DeadlineUnit,
} from "@/lib/legal/deadlines";
import {
  loadPortfolioHealth,
  loadSingleMatterHealth,
} from "@/lib/legal/matter-health-server";
import {
  AUTONOMOUS_COMMUNITY_LABELS,
  getHolidaysForYear,
} from "@/lib/legal/holidays";
import {
  PROCEDURAL_DEADLINES_CATALOG,
  searchProceduralCatalog,
} from "@/lib/legal/procedural-catalog";
import {
  buildTextSnippet,
  JURISDICTION_LABELS,
  MATTER_INSTANCE_STAGE_LABELS,
  MATTER_STATUS_LABELS,
  normalizeSearchText,
  TEMPLATE_TYPE_LABELS,
  TEMPLATE_TYPES,
} from "@/lib/crm/constants";
import {
  buildSelectableTemplates,
  getCommonTemplateById,
} from "@/lib/templates/common-templates";
import {
  CORE_TEMPLATE_VARIABLES,
  extractTemplateVariables,
  findUnknownTemplateVariables,
} from "@/lib/templates/variables";
import { generateAndSaveMatterDocument } from "@/lib/templates/server-generator";
import {
  clientSchema,
  contactSchema,
  matterActivitySchema,
  matterAdvanceInstanceSchema,
  matterPartySchema,
  matterSchema,
} from "@/lib/validation/crm";
import { summarizeMatterEconomy } from "@/lib/legal/matter-tools";
import {
  getFolderDepth,
  getFolderPathString,
  matchesDocumentQuery,
  MAX_FOLDER_DEPTH,
  parseAdvancedDocumentQuery,
} from "@/lib/documents/search";
import { generateInviteCode } from "@/lib/validation/portal";
import { deadlineSchema, firmHolidaySchema } from "@/lib/validation/deadlines";
import {
  checkConflictOfInterest,
  type ConflictSourceClient,
  type ConflictSourceContact,
  type ConflictSourceMatter,
} from "@/lib/legal/conflicts";
import type {
  ActivityType,
  Client,
  ContactType,
  Deadline,
  DocumentFolder,
  DocumentRecord,
  DocumentTemplate,
  FirmHoliday,
  HolidayScope,
  Jurisdiction,
  Matter,
  MatterActivity,
  MatterFeeType,
  MatterFinanceEntry,
  MatterInstanceStage,
  MatterPartyRole,
  Priority,
  TemplateType,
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
  calcular_plazo_lec: "Calcular plazo procesal",
  consultar_catalogo_plazos: "Consultar catálogo de 94 plazos (BOE)",
  marcar_plazo_cumplido: "Marcar plazo como cumplido",
  gestionar_festivos: "Consultar o añadir festivos del despacho",
  anotar_actuacion: "Anotar actuación en bitácora",
  crear_plazo_o_tarea: "Crear plazo o tarea",
  crear_cliente: "Dar de alta cliente",
  crear_expediente: "Crear nuevo expediente",
  actualizar_cliente: "Actualizar ficha de cliente",
  comprobar_conflicto_intereses: "Comprobar conflicto de intereses",
  gestionar_contactos: "Consultar o guardar contactos",
  mensajes_cliente: "Mensajes con el cliente",
  gestionar_partes_expediente: "Gestionar partes del expediente",
  pasar_instancia_expediente: "Pasar expediente a otra instancia",
  leer_documento: "Leer contenido de documento",
  organizar_carpetas_expediente: "Crear carpetas y ordenar documentos",
  listar_plantillas: "Consultar plantillas de escritos",
  leer_plantilla: "Leer plantilla de escrito",
  crear_plantilla: "Guardar nueva plantilla del despacho",
  generar_escrito_expediente: "Generar escrito en Word en expediente",
  gestionar_portal_cliente: "Gestionar acceso al portal del cliente",
  compartir_en_portal: "Compartir documento o actuación en el portal",
  consultar_salud_expedientes: "Diagnosticar salud de expedientes",
  consultar_revisiones_escritos: "Consultar revisiones de escritos",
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
            "Si target_type es seccion: inicio, clientes, expedientes, plantillas, documentos, plazos, perfil o membrete.",
        },
      },
      required: ["target_type"],
    },
  },
  {
    name: "buscar_en_documentos",
    description:
      "Busca documentos del despacho por nombre o por texto extraído de su contenido (admite frases exactas entre comillas, OR y -exclusión), opcionalmente filtrado a un expediente por ID, referencia o nombre del cliente/asunto.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Palabras clave o consulta avanzada (ej. '\"rendimiento\" OR despido -borrador').",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID opcional del expediente al que limitar la búsqueda.",
        },
        reference_number: {
          type: Type.STRING,
          description: "Referencia opcional del expediente (ej. 2026/0014).",
        },
        matter_query: {
          type: Type.STRING,
          description:
            "Nombre del cliente o título del asunto si no se conoce el UUID o referencia (ej. 'despido de Elena Prieto').",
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
      "Calcula de forma exacta y determinista un plazo procesal o administrativo aplicando la jurisdicción indicada, los festivos nacionales, los de la comunidad autónoma del despacho y los festivos locales configurados. Admite también cálculo previo de fecha de notificación por LexNET (arts. 151.2 y 162.2 LEC). Úsala SIEMPRE que te pidan calcular un plazo.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        notification_date: {
          type: Type.STRING,
          description:
            "Fecha de notificación en formato AAAA-MM-DD (o fecha de puesta a disposición si viene de LexNET).",
        },
        amount: {
          type: Type.NUMBER,
          description: "Número entero de días, meses o años.",
        },
        unit: {
          type: Type.STRING,
          description: "habiles, naturales, meses o anios.",
        },
        jurisdiction: {
          type: Type.STRING,
          description:
            "Jurisdicción opcional: civil, mercantil, familia, penal, social, contencioso, administrativa o extrajudicial. Por defecto civil.",
        },
        urgent_august_enabled: {
          type: Type.BOOLEAN,
          description:
            "true si es actuación urgente con agosto hábil (despidos, tutela DF, instrucción penal, art. 131.2 LEC).",
        },
        lexnet_put_at_disposal: {
          type: Type.STRING,
          description:
            "Opcional (AAAA-MM-DD): fecha de puesta a disposición en LexNET si hay que calcular primero la fecha de notificación.",
        },
        lexnet_sent_after_15h: {
          type: Type.BOOLEAN,
          description: "true si la remisión en LexNET fue después de las 15:00 h.",
        },
        lexnet_via_procurator: {
          type: Type.BOOLEAN,
          description:
            "true si llegó a través de procurador (art. 151.2 LEC); false si fue recepción directa (art. 162.2 LEC).",
        },
        lexnet_accessed_at: {
          type: Type.STRING,
          description:
            "Opcional (AAAA-MM-DD): fecha en que se accedió al contenido en LexNET (recepción directa).",
        },
      },
      required: ["notification_date", "amount", "unit"],
    },
  },
  {
    name: "consultar_catalogo_plazos",
    description:
      "Consulta el catálogo oficial de 94 plazos procesales y administrativos típicos de España con el artículo y su cita del BOE (ej. '¿Cuántos días hay para recurrir en apelación?', 'plazo para contestar demanda verbal', 'demanda por despido').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Términos de búsqueda del trámite o recurso (ej. 'apelación', 'despido', 'reposición', 'monitorio', 'alzada').",
        },
        jurisdiction: {
          type: Type.STRING,
          description:
            "Filtro opcional por jurisdicción: civil, mercantil, familia, penal, social, contencioso, administrativa o extrajudicial.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "marcar_plazo_cumplido",
    description:
      "Marca como cumplido (o reabre) un plazo procesal o tarea existente del despacho a partir de su ID o buscando por título / expediente (ej. 'Marca como cumplido el plazo de contestar a la reconvención').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        deadline_id: {
          type: Type.STRING,
          description: "UUID del plazo si se conoce.",
        },
        query: {
          type: Type.STRING,
          description:
            "Palabras clave del título del plazo o cliente/expediente para localizarlo (ej. 'contestar a la reconvención').",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID opcional del expediente para acotar la búsqueda.",
        },
        status: {
          type: Type.STRING,
          description: "completado (por defecto) o pendiente para reabrirlo.",
        },
      },
    },
  },
  {
    name: "gestionar_festivos",
    description:
      "Consulta los festivos del calendario procesal del despacho o añade/quita un festivo local o autonómico (ej. 'Añade el 15 de mayo como festivo local').",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: "listar, anadir o quitar.",
        },
        holiday_date: {
          type: Type.STRING,
          description: "Fecha del festivo en formato AAAA-MM-DD (obligatoria en anadir o quitar).",
        },
        name: {
          type: Type.STRING,
          description: "Nombre del festivo (ej. 'San Isidro'). Obligatorio en anadir.",
        },
        scope: {
          type: Type.STRING,
          description: "local (por defecto) o autonomico.",
        },
        year: {
          type: Type.NUMBER,
          description: "Año opcional para listar festivos (por defecto el año actual).",
        },
      },
      required: ["action"],
    },
  },
  {
    name: "anotar_actuacion",
    description:
      "Anota una nueva entrada en la bitácora de actuaciones de un expediente (nota, escrito, notificacion, resolucion, llamada, email, reunion, vista u otro). Permite apuntar minutos dedicados (que pasan a las horas facturables del expediente) y marcar si se comparte con el cliente.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente (o usa reference_number o client_name si no tienes el UUID).",
        },
        reference_number: {
          type: Type.STRING,
          description: "Número de referencia del expediente (ej. 2026/0011).",
        },
        client_name: {
          type: Type.STRING,
          description:
            "Nombre del cliente o palabras clave del título para localizar el expediente si no se dio la referencia.",
        },
        activity_type: {
          type: Type.STRING,
          description:
            "nota, escrito, notificacion, resolucion, llamada, email, reunion, vista, otro o actuacion.",
        },
        title: {
          type: Type.STRING,
          description: "Título breve y claro de la actuación.",
        },
        body: {
          type: Type.STRING,
          description: "Detalle o contenido de la actuación.",
        },
        duration_minutes: {
          type: Type.NUMBER,
          description:
            "Minutos dedicados opcionales (ej. 15). Se anotan también en las horas facturables del expediente.",
        },
        visible_to_client: {
          type: Type.BOOLEAN,
          description: "true para compartir con el cliente en su portal; por defecto false (interna).",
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
        client_name: {
          type: Type.STRING,
          description:
            "Nombre del cliente o palabras del asunto para localizar el expediente (ej. 'Construcciones Albar').",
        },
        jurisdiction: {
          type: Type.STRING,
          description:
            "Jurisdicción opcional del plazo (civil, social, administrativa, etc.).",
        },
        calculation_basis: {
          type: Type.STRING,
          description: "Explicación del cómputo devuelta por calcular_plazo_lec.",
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
        subject_area: {
          type: Type.STRING,
          description: "Materia del asunto (ej. Arrendamientos urbanos, Despido, Divorcio).",
        },
        procedure_type: {
          type: Type.STRING,
          description: "Tipo de procedimiento (ej. Juicio ordinario, Juicio verbal, Monitorio).",
        },
        client_position: {
          type: Type.STRING,
          description: "Posición del cliente (ej. Demandante, Demandado, Recurrente).",
        },
        claim_amount: {
          type: Type.NUMBER,
          description: "Cuantía del asunto en euros (opcional).",
        },
        fee_type: {
          type: Type.STRING,
          description: "Modalidad de honorarios: fijo, horas, cuota_litis, mixto o iguala.",
        },
        fee_amount: {
          type: Type.NUMBER,
          description: "Importe pactado en € (o porcentaje en cuota litis).",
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
  {
    name: "gestionar_partes_expediente",
    description:
      "Añade una parte interviniente (parte contraria, letrado contrario, procurador, perito, notario, juzgado u otro) o un cliente adicional a un expediente, enlazándola o creándola automáticamente en Contactos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reference_number: {
          type: Type.STRING,
          description: "Referencia del expediente (ej. 2026/0014).",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente si se conoce.",
        },
        client_name: {
          type: Type.STRING,
          description: "Nombre del cliente si no se conoce la referencia.",
        },
        role: {
          type: Type.STRING,
          description:
            "procurador, parte_contraria, abogado_contrario, perito, notario, juzgado, otro o cliente_adicional.",
        },
        full_name: {
          type: Type.STRING,
          description: "Nombre completo o razón social de la parte a añadir.",
        },
        external_reference: {
          type: Type.STRING,
          description: "Referencia opcional (ej. número de siniestro o póliza).",
        },
        notes: {
          type: Type.STRING,
          description: "Notas opcionales sobre su intervención.",
        },
      },
      required: ["role", "full_name"],
    },
  },
  {
    name: "pasar_instancia_expediente",
    description:
      "Pasa un expediente a una nueva instancia procesal (apelacion, casacion, ejecucion, recurso_suplicacion, otra): archiva la instancia en curso con su resultado, costas y firmeza, y abre la nueva instancia actualizando juzgado y autos.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reference_number: {
          type: Type.STRING,
          description: "Referencia del expediente (ej. 2026/0011).",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente si se conoce.",
        },
        client_name: {
          type: Type.STRING,
          description: "Nombre del cliente si no se indicó la referencia.",
        },
        new_stage_type: {
          type: Type.STRING,
          description:
            "apelacion, casacion, ejecucion, recurso_suplicacion, primera_instancia, via_administrativa u otra.",
        },
        new_court: {
          type: Type.STRING,
          description: "Órgano judicial de la nueva instancia (ej. Audiencia Provincial de Sevilla).",
        },
        new_case_number: {
          type: Type.STRING,
          description: "Número de autos o rollo en la nueva instancia (opcional).",
        },
        previous_outcome: {
          type: Type.STRING,
          description: "Resultado de la instancia que termina (ej. Estimada en parte, Desestimada).",
        },
        previous_costs_ruling: {
          type: Type.STRING,
          description: "Pronunciamiento sobre costas (ej. Sin imposición de costas).",
        },
        previous_is_final: {
          type: Type.BOOLEAN,
          description: "true si la resolución es firme, false si no es firme.",
        },
        notes: {
          type: Type.STRING,
          description: "Observaciones adicionales de la nueva instancia.",
        },
      },
      required: ["new_stage_type"],
    },
  },
  {
    name: "leer_documento",
    description:
      "Lee el texto extraído y el análisis IA de un documento concreto del despacho (por document_id, o buscando por nombre de archivo + referencia/cliente del expediente).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        document_id: {
          type: Type.STRING,
          description: "UUID exacto del documento si se conoce.",
        },
        document_name: {
          type: Type.STRING,
          description:
            "Nombre o palabras clave del documento (ej. 'carta de despido').",
        },
        reference_number: {
          type: Type.STRING,
          description: "Referencia opcional del expediente (ej. 2026/0014).",
        },
        matter_query: {
          type: Type.STRING,
          description: "Nombre del cliente o título del asunto si no hay referencia.",
        },
      },
    },
  },
  {
    name: "organizar_carpetas_expediente",
    description:
      "Crea carpetas (o subcarpetas) dentro de un expediente y opcionalmente mueve documentos del expediente a esas carpetas.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        reference_number: {
          type: Type.STRING,
          description: "Referencia del expediente (ej. 2026/0014).",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente si se conoce.",
        },
        matter_query: {
          type: Type.STRING,
          description: "Nombre del cliente o asunto si no hay referencia.",
        },
        folders_to_create: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "Lista de carpetas a crear (ej. ['Escritos', 'Prueba', 'Resoluciones']). Admite subcarpetas con '/'.",
        },
        auto_organize_by_category: {
          type: Type.BOOLEAN,
          description:
            "Si es true, ordena automáticamente los documentos del expediente en las carpetas creadas o existentes según su categoría.",
        },
      },
    },
  },
  {
    name: "listar_plantillas",
    description:
      "Lista las plantillas de escritos disponibles (las propias del despacho salen primero, luego las comunes de Lexora). Permite filtrar por texto, tipo de escrito o jurisdicción.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Texto opcional para buscar por nombre o finalidad (ej. 'requerimiento de pago', 'personación', 'testigos').",
        },
        template_type: {
          type: Type.STRING,
          description:
            "Filtro opcional: escrito_tramite, demanda_contestacion, recurso, contrato, carta_burofax, hoja_encargo u otro.",
        },
        jurisdiction: {
          type: Type.STRING,
          description: "Filtro opcional de jurisdicción.",
        },
      },
    },
  },
  {
    name: "leer_plantilla",
    description:
      "Lee el texto completo y las variables de una plantilla concreta (propia del despacho o común de Lexora) por ID o nombre.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        template_id: {
          type: Type.STRING,
          description: "ID exacto de la plantilla (UUID o 'common:...').",
        },
        template_name: {
          type: Type.STRING,
          description: "Nombre o palabras clave de la plantilla.",
        },
      },
    },
  },
  {
    name: "crear_plantilla",
    description:
      "Crea y guarda una nueva plantilla de texto en «De tu despacho» usando las variables automáticas entre llaves dobles (ej. {{cliente.nombre_completo}}, {{expediente.numero_autos}}, {{extra}}). Nota: no puede subir archivos Word (.docx); eso se hace desde la pantalla Plantillas.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: "Nombre de la plantilla.",
        },
        template_type: {
          type: Type.STRING,
          description:
            "escrito_tramite, demanda_contestacion, recurso, contrato, carta_burofax, hoja_encargo u otro.",
        },
        jurisdiction: {
          type: Type.STRING,
          description: "Jurisdicción opcional.",
        },
        description: {
          type: Type.STRING,
          description: "Para qué sirve esta plantilla.",
        },
        content: {
          type: Type.STRING,
          description:
            "Texto completo de la plantilla con variables entre llaves dobles {{...}}.",
        },
      },
      required: ["name", "content"],
    },
  },
  {
    name: "generar_escrito_expediente",
    description:
      "Genera un escrito borrador en Word (.docx) dentro de un expediente, lo guarda en Documentos como «Interno» (con membrete del despacho o conservando el diseño del Word si la plantilla es Word) y lo anota en la bitácora. Úsala tanto con una plantilla (template_id o template_name + extra_text opcional) como redactando el texto directamente (raw_content) si no existe plantilla adecuada.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente si se conoce.",
        },
        reference_number: {
          type: Type.STRING,
          description: "Número de referencia del expediente (ej. 2026/0014).",
        },
        matter_query: {
          type: Type.STRING,
          description: "Nombre del cliente o título del expediente si no se conoce la referencia.",
        },
        template_id: {
          type: Type.STRING,
          description: "ID exacto de la plantilla a usar (opcional si se pasa template_name o raw_content).",
        },
        template_name: {
          type: Type.STRING,
          description: "Nombre o palabras clave de la plantilla a utilizar (ej. 'citación de testigos', 'aportar documentos').",
        },
        extra_text: {
          type: Type.STRING,
          description: "Texto específico propio de este escrito (se inserta en {{extra}} o antes del SUPLICO).",
        },
        custom_title: {
          type: Type.STRING,
          description: "Título opcional del archivo .docx generado.",
        },
        raw_content: {
          type: Type.STRING,
          description:
            "Texto completo redactado por la IA cuando NO hay plantilla para el escrito solicitado. Usa [COMPLETAR: ...] para datos que falten.",
        },
        template_type: {
          type: Type.STRING,
          description:
            "Tipo de escrito cuando se usa raw_content: escrito_tramite, demanda_contestacion, recurso, contrato, carta_burofax, hoja_encargo u otro.",
        },
      },
    },
  },
  {
    name: "gestionar_portal_cliente",
    description:
      "Crea o regenera el acceso al Portal del Cliente para un cliente del despacho y devuelve su código y enlace de invitación (o consulta/desactiva su acceso). Úsala cuando te pidan «Dale acceso al portal a... y dame el enlace».",
    parameters: {
      type: Type.OBJECT,
      properties: {
        client_name: {
          type: Type.STRING,
          description: "Nombre o apellidos del cliente.",
        },
        client_id: {
          type: Type.STRING,
          description: "UUID del cliente si se conoce.",
        },
        action: {
          type: Type.STRING,
          description: "crear_acceso (por defecto), estado, desactivar o reactivar.",
        },
        portal_email: {
          type: Type.STRING,
          description: "Correo opcional para el acceso al portal del cliente.",
        },
      },
    },
  },
  {
    name: "compartir_en_portal",
    description:
      "Marca un documento como «Compartido»/«Interno» o una actuación de la bitácora como «Visible al cliente»/«Interna» en el Portal del Cliente. Úsala para peticiones como «Comparte el decreto de admisión con Elena Prieto» o «Haz visible para el cliente la actuación de hoy del despido de Elena».",
    parameters: {
      type: Type.OBJECT,
      properties: {
        target_type: {
          type: Type.STRING,
          description: "documento o actuacion.",
        },
        query: {
          type: Type.STRING,
          description:
            "Nombre o palabras clave del documento o título de la actuación.",
        },
        client_or_matter_query: {
          type: Type.STRING,
          description:
            "Nombre del cliente, referencia (ej. 2026/0014) o título del asunto.",
        },
        visible: {
          type: Type.BOOLEAN,
          description: "true para compartir/hacer visible en el portal (por defecto), false para devolver a interno.",
        },
      },
      required: ["target_type"],
    },
  },
  {
    name: "consultar_salud_expedientes",
    description:
      "Obtiene el diagnóstico determinista de «Salud de los expedientes» (semáforo rojo/amarillo/verde) del despacho completo o de un expediente concreto, incluyendo motivos exactos, plazos próximos, tareas vencidas, documentación pendiente, última actividad y recomendaciones. Solo lectura: no modifica ningún dato.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        matter_id: {
          type: Type.STRING,
          description:
            "UUID de un expediente concreto si se quiere diagnosticar solo ese asunto.",
        },
        reference_number: {
          type: Type.STRING,
          description:
            "Número de referencia de un expediente concreto (ej. 2026/0011).",
        },
        query: {
          type: Type.STRING,
          description:
            "Nombre del asunto o cliente si se busca diagnosticar un expediente específico.",
        },
        status_filter: {
          type: Type.STRING,
          description:
            "Filtro opcional para diagnóstico global: todos, urgentes (red), atencion (yellow) o en_orden (green).",
        },
      },
    },
  },
  {
    name: "consultar_revisiones_escritos",
    description:
      "Consulta el historial y detalle de informes del «Revisor inteligente de escritos» de un expediente, documento o revisión concreta. Permite explicar incidencias, citar los fragmentos detectados y fuentes de contraste, y resumir problemas críticos. Solo lectura.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        review_id: {
          type: Type.STRING,
          description: "UUID de una revisión concreta para obtener sus incidencias completas.",
        },
        matter_id: {
          type: Type.STRING,
          description: "UUID del expediente para consultar sus revisiones de escritos.",
        },
        reference_number: {
          type: Type.STRING,
          description: "Número de referencia del expediente (ej. 2026/0011).",
        },
        document_id: {
          type: Type.STRING,
          description: "UUID de un documento específico para ver sus revisiones.",
        },
      },
    },
  },
];

async function resolveMatterId(
  supabase: SupabaseClient,
  userId: string,
  matterId?: string,
  referenceNumber?: string,
  fallbackMatterId?: string | null,
  queryHint?: string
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

  if (queryHint && queryHint.trim().length >= 2) {
    const qNorm = normalizeSearchText(queryHint);
    const [{ data: mattersList }, { data: clientsList }] = await Promise.all([
      supabase
        .from("matters")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(100),
      supabase.from("clients").select("id, full_name").eq("user_id", userId),
    ]);
    const clientMap = new Map(
      (clientsList ?? []).map((c) => [c.id, c.full_name])
    );
    const matched = ((mattersList ?? []) as Matter[]).find((m) => {
      if (m.deleted_at) return false;
      const hay = normalizeSearchText(
        `${m.reference_number} ${m.title} ${clientMap.get(m.client_id) ?? ""} ${m.opposing_party}`
      );
      return hay.includes(qNorm);
    });
    if (matched) {
      return {
        id: matched.id,
        reference_number: matched.reference_number,
        title: matched.title,
      };
    }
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

        const [{ data: mattersData }, { data: clientsData }, instancesRes] =
          await Promise.all([
            supabase
              .from("matters")
              .select("*")
              .eq("user_id", userId)
              .order("updated_at", { ascending: false })
              .limit(100),
            supabase.from("clients").select("id, full_name").eq("user_id", userId),
            supabase
              .from("matter_instances")
              .select("matter_id, court, case_number")
              .eq("user_id", userId)
              .limit(300),
          ]);

        const clientMap = new Map(
          (clientsData ?? []).map((c) => [c.id, c.full_name])
        );
        const instByMatter = new Map<string, string>();
        if (!instancesRes.error && instancesRes.data) {
          for (const inst of instancesRes.data as Array<{
            matter_id: string;
            court: string;
            case_number: string;
          }>) {
            instByMatter.set(
              inst.matter_id,
              `${instByMatter.get(inst.matter_id) ?? ""} ${inst.court} ${inst.case_number}`
            );
          }
        }
        const qNorm = normalizeSearchText(query);

        const filtered = ((mattersData ?? []) as Matter[])
          .filter((m) => {
            if (m.deleted_at) return false;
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
              `${m.reference_number} ${m.title} ${clientName} ${m.court} ${m.case_number} ${m.opposing_party} ${m.subject_area ?? ""} ${instByMatter.get(m.id) ?? ""}`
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
            subject_area: m.subject_area ?? "",
            status: MATTER_STATUS_LABELS[m.status] ?? m.status,
            court: m.court,
            case_number: m.case_number,
            procedural_phase: m.procedural_phase,
            opposing_party: m.opposing_party,
            responsible_name: m.responsible_name ?? "",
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

        const [
          matterRes,
          activitiesRes,
          docsRes,
          deadlinesRes,
          partiesRes,
          instancesRes,
          financeRes,
        ] = await Promise.all([
          supabase
            .from("matters")
            .select("*")
            .eq("id", resolved.id)
            .eq("user_id", userId)
            .single(),
          supabase
            .from("matter_activities")
            .select("*")
            .eq("matter_id", resolved.id)
            .eq("user_id", userId)
            .order("occurred_at", { ascending: false })
            .limit(12),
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
          supabase
            .from("matter_parties")
            .select("role, full_name, external_reference, notes")
            .eq("matter_id", resolved.id)
            .eq("user_id", userId)
            .limit(25),
          supabase
            .from("matter_instances")
            .select(
              "stage_type, court, case_number, is_current, started_at, ended_at, outcome, costs_ruling, is_final"
            )
            .eq("matter_id", resolved.id)
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(10),
          supabase
            .from("matter_finance_entries")
            .select("*")
            .eq("matter_id", resolved.id)
            .eq("user_id", userId)
            .limit(100),
        ]);

        const matter = matterRes.data as Matter;
        const { data: clientData } = await supabase
          .from("clients")
          .select("full_name, tax_id, email, phone, rgpd_consent")
          .eq("id", matter.client_id)
          .maybeSingle();

        const financeEntries = financeRes.error
          ? []
          : ((financeRes.data ?? []) as MatterFinanceEntry[]);
        const economy = summarizeMatterEconomy(financeEntries, matter);

        return {
          result: {
            matter,
            ai_memory: {
              facts: matter.ai_facts ?? "",
              strategy: matter.ai_strategy ?? "",
              instructions: matter.ai_instructions ?? "",
            },
            client: clientData,
            parties: partiesRes.error ? [] : partiesRes.data ?? [],
            instances: instancesRes.error ? [] : instancesRes.data ?? [],
            economy,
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
            plantillas: {
              href: "/app/plantillas",
              label: "Plantillas de escritos",
            },
            documentos: { href: "/app/documentos", label: "Documentos" },
            plazos: { href: "/app/plazos", label: "Plazos y tareas" },
            perfil: { href: "/app/perfil", label: "Mi perfil" },
            membrete: {
              href: "/app/perfil?tab=membrete",
              label: "Membrete del despacho",
            },
            campos_propios: {
              href: "/app/perfil?tab=campos-propios",
              label: "Campos propios de clientes",
            },
            festivos: {
              href: "/app/perfil?tab=festivos",
              label: "Festivos y recordatorios",
            },
            recordatorios: {
              href: "/app/perfil?tab=festivos#recordatorios",
              label: "Recordatorios de plazos",
            },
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
        let resolvedMatterId =
          typeof args.matter_id === "string" && args.matter_id.trim()
            ? args.matter_id.trim()
            : undefined;

        if (
          !resolvedMatterId &&
          (typeof args.reference_number === "string" ||
            typeof args.matter_query === "string")
        ) {
          const foundMatter = await resolveMatterId(
            supabase,
            userId,
            undefined,
            typeof args.reference_number === "string"
              ? args.reference_number
              : undefined,
            null,
            typeof args.matter_query === "string" ? args.matter_query : undefined
          );
          if (foundMatter) resolvedMatterId = foundMatter.id;
        } else if (!resolvedMatterId && currentMatterId) {
          resolvedMatterId = currentMatterId;
        }

        let req = supabase
          .from("documents")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(120);

        if (resolvedMatterId) {
          req = req.eq("matter_id", resolvedMatterId);
        }

        const [{ data }, { data: mattersList }] = await Promise.all([
          req,
          supabase
            .from("matters")
            .select("id, reference_number, title")
            .eq("user_id", userId),
        ]);

        const matterMap = new Map(
          (mattersList ?? []).map((m) => [
            m.id,
            `${m.reference_number} · ${m.title}`,
          ])
        );
        const parsedQuery = parseAdvancedDocumentQuery(query);

        const matches = ((data ?? []) as DocumentRecord[])
          .filter((doc) => {
            if (doc.deleted_at) return false;
            if (!parsedQuery.raw) return true;
            return matchesDocumentQuery(
              `${doc.name} ${doc.folder ?? ""} ${doc.extracted_text ?? ""}`,
              parsedQuery
            );
          })
          .slice(0, 10)
          .map((doc) => ({
            id: doc.id,
            name: doc.name,
            category: doc.category,
            folder: doc.folder || "General",
            matter_id: doc.matter_id,
            matter: doc.matter_id ? matterMap.get(doc.matter_id) ?? "" : "General",
            shared_with_client: Boolean(doc.shared_with_client),
            snippet: doc.extracted_text
              ? buildTextSnippet(
                  doc.extracted_text,
                  parsedQuery.highlightTokens[0] ?? query,
                  280
                )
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
            if (d.deleted_at) return false;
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
        const jurisdiction: Jurisdiction = allowedJurisdictions.includes(rawJur)
          ? rawJur
          : "civil";

        let autonomousCommunity = "";
        let firmHolidays: Array<
          Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
        > = [];

        if (typeof supabase?.from === "function") {
          try {
            const [profileRes, holidaysRes] = await Promise.all([
              supabase
                .from("profiles")
                .select("autonomous_community")
                .eq("id", userId)
                .maybeSingle(),
              supabase
                .from("firm_holidays")
                .select("id, holiday_date, name, scope")
                .eq("user_id", userId),
            ]);

            autonomousCommunity = String(
              (profileRes.data as { autonomous_community?: string } | null)
                ?.autonomous_community ?? ""
            );
            firmHolidays = holidaysRes.error
              ? []
              : ((holidaysRes.data ?? []) as Array<
                  Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
                >);
          } catch {
            // Mantener cálculo determinista aunque la BD no responda
          }
        }

        const lexnetPut =
          typeof args.lexnet_put_at_disposal === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(args.lexnet_put_at_disposal.trim())
            ? args.lexnet_put_at_disposal.trim()
            : "";

        const calc = calculateProceduralDeadline({
          notificationDate: lexnetPut || notificationDate,
          amount,
          unit,
          jurisdiction,
          urgentAugustEnabled: urgent,
          autonomousCommunity,
          firmHolidays,
          lexnet: lexnetPut
            ? {
                putAtDisposalDate: lexnetPut,
                sentAfter15h: Boolean(args.lexnet_sent_after_15h),
                viaProcurator: args.lexnet_via_procurator !== false,
                accessedDate:
                  typeof args.lexnet_accessed_at === "string"
                    ? args.lexnet_accessed_at.trim()
                    : undefined,
              }
            : null,
        });

        return {
          result: {
            jurisdiction: calc.jurisdiction,
            notification_date: calc.notificationDate,
            lexnet: calc.lexnetResult ?? null,
            due_date: calc.dueDate,
            grace_date: calc.graceDate,
            has_grace_period: calc.hasGracePeriod,
            start_date: calc.startDate,
            skipped_holidays_count: calc.skippedHolidaysCount,
            skipped_weekends_count: calc.skippedWeekendsCount,
            skipped_holidays: calc.skippedDays
              .filter((d) => d.category !== "weekend")
              .slice(0, 20),
            autonomous_community: autonomousCommunity
              ? AUTONOMOUS_COMMUNITY_LABELS[autonomousCommunity] ??
                autonomousCommunity
              : "No configurada (solo nacionales)",
            firm_holidays_applied: firmHolidays.length,
            uses_provisional_year: calc.usesProvisionalYear,
            explanation: calc.explanation,
            legal_disclaimer: calc.legalDisclaimer,
          },
          trace: {
            name,
            label,
            summary: calc.graceDate
              ? `Vence ${calc.dueDate} (gracia ${calc.graceDate})`
              : `Vence ${calc.dueDate} (sin día de gracia)`,
            ok: true,
          },
        };
      }

      case "consultar_catalogo_plazos": {
        const query = String(args.query ?? "").trim();
        const jurisdiction =
          typeof args.jurisdiction === "string"
            ? args.jurisdiction.trim()
            : undefined;
        const matches = searchProceduralCatalog(query, jurisdiction);

        return {
          result: {
            total_catalog_size: PROCEDURAL_DEADLINES_CATALOG.length,
            matches_count: matches.length,
            matches: matches.map((m) => ({
              title: m.title,
              jurisdiction: JURISDICTION_LABELS[m.jurisdiction],
              duration: `${m.amount} ${
                m.unit === "habiles"
                  ? "días hábiles"
                  : m.unit === "naturales"
                  ? "días naturales"
                  : m.unit === "meses"
                  ? "meses"
                  : "años"
              }`,
              urgent_august: m.urgentAugust,
              article: m.article,
              boe_citation: m.boeCitation,
              notes: m.notes,
            })),
            note: "Catálogo orientativo de 94 plazos procesales españoles. Revisa siempre la resolución judicial.",
          },
          trace: {
            name,
            label,
            summary: `${matches.length} coincidencia(s) en catálogo (${PROCEDURAL_DEADLINES_CATALOG.length} plazos)`,
            ok: true,
          },
        };
      }

      case "marcar_plazo_cumplido": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "No se puede actualizar el plazo porque el correo del usuario no está verificado.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        const nextStatus =
          String(args.status ?? "completado").trim().toLowerCase() ===
          "pendiente"
            ? "pendiente"
            : "completado";
        const explicitId =
          typeof args.deadline_id === "string" ? args.deadline_id.trim() : "";
        const query = String(args.query ?? "").trim();
        const filterMatterId =
          typeof args.matter_id === "string" && args.matter_id.trim()
            ? args.matter_id.trim()
            : currentMatterId ?? undefined;

        let req = supabase
          .from("deadlines")
          .select("*")
          .eq("user_id", userId)
          .order("due_date", { ascending: true })
          .limit(100);

        if (filterMatterId && !explicitId) {
          req = req.eq("matter_id", filterMatterId);
        }

        const { data: rows } = await req;
        const activeRows = ((rows ?? []) as Deadline[]).filter(
          (d) => !d.deleted_at
        );

        let target: Deadline | undefined;
        if (explicitId) {
          target = activeRows.find((d) => d.id === explicitId);
        } else if (query) {
          const tokens = normalizeSearchText(query).split(/\s+/).filter(Boolean);
          target = activeRows.find((d) => {
            if (nextStatus === "completado" && d.status === "completado") {
              return false;
            }
            const hay = normalizeSearchText(`${d.title} ${d.notes}`);
            return tokens.every((t) => hay.includes(t));
          });
          if (!target) {
            target = activeRows.find((d) => {
              const hay = normalizeSearchText(`${d.title} ${d.notes}`);
              return tokens.some((t) => hay.includes(t));
            });
          }
        }

        if (!target) {
          return {
            result: {
              error:
                "No encontré ningún plazo pendiente que coincida con esa descripción.",
              pending_deadlines: activeRows
                .filter((d) => d.status === "pendiente")
                .slice(0, 8)
                .map((d) => ({
                  id: d.id,
                  title: d.title,
                  due_date: d.due_date,
                })),
            },
            trace: { name, label, summary: "Plazo no localizado", ok: false },
          };
        }

        const { error } = await supabase
          .from("deadlines")
          .update({
            status: nextStatus,
            completed_at:
              nextStatus === "completado" ? new Date().toISOString() : null,
          })
          .eq("id", target.id)
          .eq("user_id", userId);

        if (error) {
          return {
            result: { error: "No se pudo actualizar el estado del plazo." },
            trace: { name, label, summary: "Error al actualizar", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            id: target.id,
            title: target.title,
            due_date: target.due_date,
            status: nextStatus,
          },
          trace: {
            name,
            label,
            summary:
              nextStatus === "completado"
                ? `Cumplido: ${target.title}`
                : `Reabierto: ${target.title}`,
            ok: true,
          },
        };
      }

      case "gestionar_festivos": {
        const action = String(args.action ?? "listar").trim().toLowerCase();

        if (action === "listar") {
          const year = Number(args.year) || new Date().getFullYear();
          const [profileRes, holidaysRes] = await Promise.all([
            supabase
              .from("profiles")
              .select("autonomous_community")
              .eq("id", userId)
              .maybeSingle(),
            supabase
              .from("firm_holidays")
              .select("*")
              .eq("user_id", userId)
              .order("holiday_date", { ascending: true }),
          ]);
          const cc = String(
            (profileRes.data as { autonomous_community?: string } | null)
              ?.autonomous_community ?? ""
          );
          const firmList = holidaysRes.error
            ? []
            : ((holidaysRes.data ?? []) as FirmHoliday[]);
          const merged = getHolidaysForYear(year, cc, firmList);

          return {
            result: {
              year,
              autonomous_community: cc
                ? AUTONOMOUS_COMMUNITY_LABELS[cc] ?? cc
                : "Sin especificar (solo nacionales)",
              holidays: merged.map((h) => ({
                date: h.date,
                name: h.name,
                scope: h.scope,
                source: h.source,
                provisional: h.provisional,
              })),
            },
            trace: {
              name,
              label,
              summary: `${merged.length} festivo(s) en ${year}`,
              ok: true,
            },
          };
        }

        if (!emailVerified) {
          return {
            result: {
              error:
                "Verifica tu correo electrónico antes de modificar los festivos del despacho.",
            },
            trace: { name, label, summary: "Correo sin verificar", ok: false },
          };
        }

        if (action === "anadir" || action === "añadir") {
          const parsedHoliday = firmHolidaySchema.safeParse({
            holidayDate: String(args.holiday_date ?? "").trim(),
            name: String(args.name ?? "").trim(),
            scope:
              String(args.scope ?? "local").trim().toLowerCase() ===
              "autonomico"
                ? ("autonomico" as HolidayScope)
                : ("local" as HolidayScope),
          });
          if (!parsedHoliday.success) {
            return {
              result: {
                error:
                  parsedHoliday.error.issues[0]?.message ??
                  "Indica fecha (AAAA-MM-DD) y nombre del festivo.",
              },
              trace: { name, label, summary: "Datos incompletos", ok: false },
            };
          }

          const { error } = await supabase.from("firm_holidays").upsert(
            {
              user_id: userId,
              holiday_date: parsedHoliday.data.holidayDate,
              name: parsedHoliday.data.name,
              scope: parsedHoliday.data.scope,
            },
            { onConflict: "user_id,holiday_date" }
          );

          if (error) {
            return {
              result: {
                error:
                  "No se pudo guardar el festivo. Comprueba que la migración 010_plazos_complete.sql esté aplicada en Supabase.",
              },
              trace: { name, label, summary: "Error al guardar festivo", ok: false },
            };
          }

          return {
            result: {
              ok: true,
              holiday_date: parsedHoliday.data.holidayDate,
              name: parsedHoliday.data.name,
              scope: parsedHoliday.data.scope,
            },
            trace: {
              name,
              label,
              summary: `Festivo añadido: ${parsedHoliday.data.holidayDate} (${parsedHoliday.data.name})`,
              ok: true,
            },
          };
        }

        if (action === "quitar" || action === "eliminar") {
          const holidayDate = String(args.holiday_date ?? "").trim();
          if (!/^\d{4}-\d{2}-\d{2}$/.test(holidayDate)) {
            return {
              result: {
                error:
                  "Indica la fecha exacta (AAAA-MM-DD) del festivo del despacho que deseas quitar.",
              },
              trace: { name, label, summary: "Fecha requerida", ok: false },
            };
          }

          const { error } = await supabase
            .from("firm_holidays")
            .delete()
            .eq("user_id", userId)
            .eq("holiday_date", holidayDate);

          if (error) {
            return {
              result: { error: "No se pudo quitar el festivo." },
              trace: { name, label, summary: "Error al quitar festivo", ok: false },
            };
          }

          return {
            result: { ok: true, removed_date: holidayDate },
            trace: {
              name,
              label,
              summary: `Festivo eliminado: ${holidayDate}`,
              ok: true,
            },
          };
        }

        return {
          result: { error: "Acción no reconocida. Usa listar, anadir o quitar." },
          trace: { name, label, summary: "Acción no válida", ok: false },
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
          currentMatterId,
          typeof args.client_name === "string" ? args.client_name : undefined
        );

        if (!resolved) {
          return {
            result: {
              error:
                "Indica el número de referencia o el cliente del expediente donde quieres anotar la actuación.",
            },
            trace: { name, label, summary: "Expediente no especificado", ok: false },
          };
        }

        const allowedTypes: ActivityType[] = [
          "nota",
          "escrito",
          "notificacion",
          "resolucion",
          "llamada",
          "email",
          "reunion",
          "vista",
          "otro",
          "actuacion",
        ];
        const rawType = String(args.activity_type ?? "nota")
          .trim()
          .toLowerCase() as ActivityType;
        const activityType = allowedTypes.includes(rawType) ? rawType : "nota";

        const parsedActivity = matterActivitySchema.safeParse({
          matterId: resolved.id,
          activityType,
          title: String(args.title ?? "").trim(),
          body: String(args.body ?? "").trim(),
          durationMinutes:
            typeof args.duration_minutes === "number"
              ? args.duration_minutes
              : undefined,
          visibleToClient: Boolean(args.visible_to_client),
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

        const nowIso = new Date().toISOString();
        let { data: actInserted, error } = await supabase
          .from("matter_activities")
          .insert({
            user_id: userId,
            matter_id: parsedActivity.data.matterId,
            activity_type: parsedActivity.data.activityType,
            title: parsedActivity.data.title,
            body: parsedActivity.data.body,
            duration_minutes: parsedActivity.data.durationMinutes,
            visible_to_client: parsedActivity.data.visibleToClient,
            created_by_ai: true,
            occurred_at: nowIso,
          })
          .select("id")
          .single();

        if (error) {
          const legacySet = new Set([
            "nota",
            "actuacion",
            "llamada",
            "escrito",
            "notificacion",
          ]);
          const retry = await supabase
            .from("matter_activities")
            .insert({
              user_id: userId,
              matter_id: parsedActivity.data.matterId,
              activity_type: legacySet.has(parsedActivity.data.activityType)
                ? parsedActivity.data.activityType
                : "actuacion",
              title: parsedActivity.data.title,
              body: parsedActivity.data.body,
              visible_to_client: parsedActivity.data.visibleToClient,
              created_by_ai: true,
              occurred_at: nowIso,
            })
            .select("id")
            .single();
          actInserted = retry.data;
          error = retry.error;
        }

        if (error) {
          return {
            result: { error: "No se pudo guardar la actuación en la base de datos." },
            trace: { name, label, summary: "Error al guardar", ok: false },
          };
        }

        if (
          parsedActivity.data.durationMinutes &&
          parsedActivity.data.durationMinutes > 0
        ) {
          await supabase.from("matter_finance_entries").insert({
            user_id: userId,
            matter_id: resolved.id,
            activity_id: actInserted?.id ?? null,
            entry_type: "tiempo",
            concept: parsedActivity.data.title,
            entry_date: nowIso.slice(0, 10),
            minutes: parsedActivity.data.durationMinutes,
            hourly_rate: 0,
            amount: 0,
            billable: true,
            billed: false,
          });
        }

        await supabase
          .from("matters")
          .update({ updated_at: nowIso })
          .eq("id", resolved.id)
          .eq("user_id", userId);

        return {
          result: {
            ok: true,
            matter_reference: resolved.reference_number,
            matter_title: resolved.title,
            activity_type: parsedActivity.data.activityType,
            title: parsedActivity.data.title,
            duration_minutes: parsedActivity.data.durationMinutes,
          },
          trace: {
            name,
            label,
            summary: parsedActivity.data.durationMinutes
              ? `Anotado en ${resolved.reference_number} (${parsedActivity.data.durationMinutes} min)`
              : `Anotado en ${resolved.reference_number}`,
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
          currentMatterId,
          typeof args.client_name === "string" ? args.client_name : undefined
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
          jurisdiction:
            typeof args.jurisdiction === "string" && args.jurisdiction.trim()
              ? args.jurisdiction.trim()
              : "civil",
          calculationBasis:
            typeof args.calculation_basis === "string"
              ? args.calculation_basis.trim()
              : "",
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
          jurisdiction: parsedDeadline.data.jurisdiction || "civil",
          calculation_basis: parsedDeadline.data.calculationBasis || "",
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

        const allowedFeeTypes: MatterFeeType[] = [
          "fijo",
          "horas",
          "cuota_litis",
          "mixto",
          "iguala",
        ];
        const rawFee = String(args.fee_type ?? "fijo")
          .trim()
          .toLowerCase() as MatterFeeType;
        const feeType = allowedFeeTypes.includes(rawFee) ? rawFee : "fijo";

        const parsedMatter = matterSchema.safeParse({
          clientId: resolvedClientId,
          title,
          jurisdiction,
          status: "abierto",
          court: String(args.court ?? "").trim(),
          opposingParty: String(args.opposing_party ?? "").trim(),
          description: String(args.description ?? "").trim(),
          subjectArea: String(args.subject_area ?? "").trim(),
          procedureType: String(args.procedure_type ?? "").trim(),
          clientPosition: String(args.client_position ?? "").trim(),
          claimAmount:
            typeof args.claim_amount === "number" ? args.claim_amount : null,
          feeType,
          feeAmount:
            typeof args.fee_amount === "number" ? args.fee_amount : null,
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

        const baseMatterInsert = {
          user_id: userId,
          client_id: resolvedClientId,
          reference_number: referenceNumber,
          title: parsedMatter.data.title,
          jurisdiction: parsedMatter.data.jurisdiction,
          status: "abierto" as const,
          court: parsedMatter.data.court,
          opposing_party: parsedMatter.data.opposingParty,
          description: parsedMatter.data.description,
        };

        let { data: createdMatter, error: mErr } = await supabase
          .from("matters")
          .insert({
            ...baseMatterInsert,
            subject_area: parsedMatter.data.subjectArea,
            procedure_type: parsedMatter.data.procedureType,
            client_position: parsedMatter.data.clientPosition,
            claim_amount: parsedMatter.data.claimAmount,
            fee_type: parsedMatter.data.feeType,
            fee_amount: parsedMatter.data.feeAmount,
          })
          .select("id, reference_number, title")
          .single();

        if (mErr) {
          const retry = await supabase
            .from("matters")
            .insert(baseMatterInsert)
            .select("id, reference_number, title")
            .single();
          createdMatter = retry.data;
          mErr = retry.error;
        }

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

      case "gestionar_partes_expediente": {
        if (!emailVerified) {
          return {
            result: { error: "Verifica tu correo antes de añadir partes a un expediente." },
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
          currentMatterId,
          typeof args.client_name === "string" ? args.client_name : undefined
        );

        if (!resolved) {
          return {
            result: {
              error:
                "Indica la referencia o cliente del expediente al que añadir la parte.",
            },
            trace: { name, label, summary: "Expediente no localizado", ok: false },
          };
        }

        const allowedRoles: MatterPartyRole[] = [
          "cliente_adicional",
          "parte_contraria",
          "abogado_contrario",
          "procurador",
          "perito",
          "notario",
          "juzgado",
          "otro",
        ];
        const rawRole = String(args.role ?? "otro")
          .trim()
          .toLowerCase() as MatterPartyRole;
        const role = allowedRoles.includes(rawRole) ? rawRole : "otro";
        const fullName = String(args.full_name ?? "").trim();

        let additionalClientId: string | null = null;
        if (role === "cliente_adicional") {
          const { data: clList } = await supabase
            .from("clients")
            .select("id, full_name, deleted_at")
            .eq("user_id", userId);
          const foundCl = (clList ?? []).find(
            (c) =>
              !c.deleted_at &&
              normalizeSearchText(c.full_name).includes(
                normalizeSearchText(fullName)
              )
          );
          if (!foundCl) {
            return {
              result: {
                error: `No se encontró el cliente adicional «${fullName}» en la lista de clientes.`,
              },
              trace: { name, label, summary: "Cliente no encontrado", ok: false },
            };
          }
          additionalClientId = foundCl.id;
        }

        const parsedParty = matterPartySchema.safeParse({
          matterId: resolved.id,
          role,
          fullName,
          additionalClientId,
          externalReference: String(args.external_reference ?? "").trim(),
          notes: String(args.notes ?? "").trim(),
        });

        if (!parsedParty.success) {
          return {
            result: {
              error:
                parsedParty.error.issues[0]?.message ??
                "Revisa el nombre y papel de la parte.",
            },
            trace: { name, label, summary: "Datos incompletos", ok: false },
          };
        }

        let contactId: string | null = null;
        if (role !== "cliente_adicional") {
          const { data: contactsList } = await supabase
            .from("contacts")
            .select("id, full_name")
            .eq("user_id", userId);
          const existing = (contactsList ?? []).find(
            (c) =>
              normalizeSearchText(c.full_name) ===
              normalizeSearchText(parsedParty.data.fullName)
          );
          if (existing) {
            contactId = existing.id;
          } else {
            const roleMap: Record<string, ContactType> = {
              parte_contraria: "parte_contraria",
              abogado_contrario: "abogado_contrario",
              procurador: "procurador",
              perito: "perito",
              notario: "notario",
              juzgado: "juzgado",
              otro: "otro",
            };
            const { data: createdCt } = await supabase
              .from("contacts")
              .insert({
                user_id: userId,
                contact_type: roleMap[role] ?? "otro",
                full_name: parsedParty.data.fullName,
                notes: parsedParty.data.notes,
              })
              .select("id")
              .single();
            contactId = createdCt?.id ?? null;
          }
        }

        const { error: partyErr } = await supabase.from("matter_parties").insert({
          user_id: userId,
          matter_id: resolved.id,
          role,
          full_name: parsedParty.data.fullName,
          contact_id: contactId,
          additional_client_id: additionalClientId,
          external_reference: parsedParty.data.externalReference,
          notes: parsedParty.data.notes,
        });

        if (partyErr) {
          return {
            result: {
              error:
                "No se pudo añadir la parte (comprueba haber ejecutado la migración 006_matters_complete.sql).",
            },
            trace: { name, label, summary: "Error al guardar parte", ok: false },
          };
        }

        // Actualizar campo rápido principal en matters si aplica
        if (role === "procurador") {
          await supabase
            .from("matters")
            .update({ procurator: parsedParty.data.fullName })
            .eq("id", resolved.id)
            .eq("user_id", userId);
        } else if (role === "parte_contraria") {
          await supabase
            .from("matters")
            .update({ opposing_party: parsedParty.data.fullName })
            .eq("id", resolved.id)
            .eq("user_id", userId);
        } else if (role === "abogado_contrario") {
          await supabase
            .from("matters")
            .update({ opposing_counsel: parsedParty.data.fullName })
            .eq("id", resolved.id)
            .eq("user_id", userId);
        }

        return {
          result: {
            ok: true,
            matter_reference: resolved.reference_number,
            role,
            full_name: parsedParty.data.fullName,
            linked_contact: Boolean(contactId),
            href: `/app/expedientes/${resolved.id}`,
          },
          trace: {
            name,
            label,
            summary: `Añadido ${parsedParty.data.fullName} (${role}) a ${resolved.reference_number}`,
            ok: true,
          },
        };
      }

      case "pasar_instancia_expediente": {
        if (!emailVerified) {
          return {
            result: { error: "Verifica tu correo antes de cambiar la instancia del expediente." },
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
          currentMatterId,
          typeof args.client_name === "string" ? args.client_name : undefined
        );

        if (!resolved) {
          return {
            result: {
              error:
                "Indica la referencia o cliente del expediente que deseas pasar a otra instancia.",
            },
            trace: { name, label, summary: "Expediente no localizado", ok: false },
          };
        }

        const allowedStages: MatterInstanceStage[] = [
          "primera_instancia",
          "apelacion",
          "casacion",
          "ejecucion",
          "recurso_suplicacion",
          "via_administrativa",
          "otra",
        ];
        const rawStage = String(args.new_stage_type ?? "apelacion")
          .trim()
          .toLowerCase() as MatterInstanceStage;
        const stageType = allowedStages.includes(rawStage)
          ? rawStage
          : "apelacion";

        const parsedInst = matterAdvanceInstanceSchema.safeParse({
          matterId: resolved.id,
          newStageType: stageType,
          newCourt:
            String(args.new_court ?? "").trim() ||
            `Órgano competente (${MATTER_INSTANCE_STAGE_LABELS[stageType]})`,
          newCaseNumber: String(args.new_case_number ?? "").trim(),
          previousOutcome: String(args.previous_outcome ?? "").trim(),
          previousCostsRuling: String(args.previous_costs_ruling ?? "").trim(),
          previousIsFinal: Boolean(args.previous_is_final),
          notes: String(args.notes ?? "").trim(),
        });

        if (!parsedInst.success) {
          return {
            result: {
              error:
                parsedInst.error.issues[0]?.message ??
                "Datos de la nueva instancia inválidos.",
            },
            trace: { name, label, summary: "Validación fallida", ok: false },
          };
        }

        const todayIso = new Date().toISOString().slice(0, 10);
        const [{ data: matterRow }, { data: currentInst }] = await Promise.all([
          supabase
            .from("matters")
            .select("court, case_number")
            .eq("id", resolved.id)
            .eq("user_id", userId)
            .maybeSingle(),
          supabase
            .from("matter_instances")
            .select("id")
            .eq("matter_id", resolved.id)
            .eq("user_id", userId)
            .eq("is_current", true)
            .maybeSingle(),
        ]);

        if (currentInst?.id) {
          await supabase
            .from("matter_instances")
            .update({
              is_current: false,
              ended_at: todayIso,
              outcome: parsedInst.data.previousOutcome,
              costs_ruling: parsedInst.data.previousCostsRuling,
              is_final: parsedInst.data.previousIsFinal,
            })
            .eq("id", currentInst.id)
            .eq("user_id", userId);
        } else if (matterRow && (matterRow.court || matterRow.case_number)) {
          await supabase.from("matter_instances").insert({
            user_id: userId,
            matter_id: resolved.id,
            stage_type: "primera_instancia",
            court: matterRow.court || "",
            case_number: matterRow.case_number || "",
            is_current: false,
            ended_at: todayIso,
            outcome: parsedInst.data.previousOutcome,
            costs_ruling: parsedInst.data.previousCostsRuling,
            is_final: parsedInst.data.previousIsFinal,
          });
        }

        const { error: instErr } = await supabase
          .from("matter_instances")
          .insert({
            user_id: userId,
            matter_id: resolved.id,
            stage_type: parsedInst.data.newStageType,
            court: parsedInst.data.newCourt,
            case_number: parsedInst.data.newCaseNumber,
            is_current: true,
            started_at: todayIso,
            notes: parsedInst.data.notes,
          });

        if (instErr) {
          return {
            result: {
              error:
                "No se pudo pasar de instancia (comprueba haber ejecutado la migración 006_matters_complete.sql).",
            },
            trace: { name, label, summary: "Error en cambio de instancia", ok: false },
          };
        }

        const stageLabel = MATTER_INSTANCE_STAGE_LABELS[parsedInst.data.newStageType];

        await supabase
          .from("matters")
          .update({
            court: parsedInst.data.newCourt,
            case_number: parsedInst.data.newCaseNumber || matterRow?.case_number || "",
            procedural_phase: stageLabel,
            updated_at: new Date().toISOString(),
          })
          .eq("id", resolved.id)
          .eq("user_id", userId);

        await supabase.from("matter_activities").insert({
          user_id: userId,
          matter_id: resolved.id,
          activity_type: "nota",
          title: `Paso a nueva instancia: ${stageLabel}`,
          body: [
            parsedInst.data.previousOutcome
              ? `Resultado anterior: ${parsedInst.data.previousOutcome}.`
              : "",
            parsedInst.data.previousCostsRuling
              ? `Costas: ${parsedInst.data.previousCostsRuling}.`
              : "",
            `Firmeza: ${parsedInst.data.previousIsFinal ? "Sí" : "No"}.`,
            `Nuevo órgano: ${parsedInst.data.newCourt}.`,
          ]
            .filter(Boolean)
            .join(" "),
          created_by_ai: true,
        });

        return {
          result: {
            ok: true,
            matter_reference: resolved.reference_number,
            new_stage: stageLabel,
            new_court: parsedInst.data.newCourt,
            new_case_number: parsedInst.data.newCaseNumber,
            href: `/app/expedientes/${resolved.id}`,
          },
          trace: {
            name,
            label,
            summary: `${resolved.reference_number} → ${stageLabel}`,
            ok: true,
          },
        };
      }

      case "leer_documento": {
        const docId =
          typeof args.document_id === "string" ? args.document_id.trim() : "";
        const docName = String(args.document_name ?? "").trim();

        let targetDoc: DocumentRecord | null = null;

        if (docId) {
          const { data } = await supabase
            .from("documents")
            .select("*")
            .eq("id", docId)
            .eq("user_id", userId)
            .maybeSingle();
          targetDoc = (data as DocumentRecord | null) ?? null;
        } else {
          const resolvedMatter = await resolveMatterId(
            supabase,
            userId,
            undefined,
            typeof args.reference_number === "string"
              ? args.reference_number
              : undefined,
            currentMatterId,
            typeof args.matter_query === "string"
              ? args.matter_query
              : undefined
          );

          let req = supabase
            .from("documents")
            .select("*")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(80);
          if (resolvedMatter) {
            req = req.eq("matter_id", resolvedMatter.id);
          }

          const { data } = await req;
          const activeDocs = ((data ?? []) as DocumentRecord[]).filter(
            (d) => !d.deleted_at
          );
          const qNorm = normalizeSearchText(docName);

          targetDoc =
            (qNorm
              ? activeDocs.find((d) =>
                  normalizeSearchText(d.name).includes(qNorm)
                ) ??
                activeDocs.find((d) =>
                  normalizeSearchText(
                    `${d.name} ${d.extracted_text ?? ""}`
                  ).includes(qNorm)
                )
              : activeDocs[0]) ?? null;
        }

        if (!targetDoc || targetDoc.deleted_at) {
          return {
            result: {
              error:
                "No encontré ningún documento activo con ese nombre o identificador.",
            },
            trace: { name, label, summary: "Documento no encontrado", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            id: targetDoc.id,
            name: targetDoc.name,
            category: targetDoc.category,
            folder: targetDoc.folder || "General",
            shared_with_client: Boolean(targetDoc.shared_with_client),
            extracted_text: (targetDoc.extracted_text || "").slice(0, 14_000),
            ai_analysis: targetDoc.ai_analysis ?? null,
          },
          trace: {
            name,
            label,
            summary: `Leído «${targetDoc.name}»`,
            ok: true,
          },
        };
      }

      case "organizar_carpetas_expediente": {
        if (!emailVerified) {
          return {
            result: { error: "Verifica tu correo antes de organizar carpetas." },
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
          currentMatterId,
          typeof args.matter_query === "string" ? args.matter_query : undefined
        );

        if (!resolved) {
          return {
            result: {
              error:
                "Indica la referencia o el asunto del expediente donde quieres crear las carpetas.",
            },
            trace: { name, label, summary: "Expediente no localizado", ok: false },
          };
        }

        const rawList = Array.isArray(args.folders_to_create)
          ? (args.folders_to_create as unknown[])
              .map((v) => String(v ?? "").trim())
              .filter(Boolean)
          : [];
        const autoOrganize = Boolean(args.auto_organize_by_category);

        const { data: existingFoldersData, error: listErr } = await supabase
          .from("document_folders")
          .select("*")
          .eq("matter_id", resolved.id)
          .eq("user_id", userId);

        if (listErr) {
          return {
            result: {
              error:
                "Ejecuta primero supabase/migrations/007_documents_complete.sql en Supabase para usar carpetas jerárquicas.",
            },
            trace: { name, label, summary: "Falta migración 007", ok: false },
          };
        }

        const folders = [...((existingFoldersData ?? []) as DocumentFolder[])];
        const createdNames: string[] = [];

        for (const folderSpec of rawList.slice(0, 20)) {
          const segments = folderSpec
            .split("/")
            .map((s) => s.trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, MAX_FOLDER_DEPTH);

          let parentId: string | null = null;
          for (const seg of segments) {
            const found = folders.find(
              (f) =>
                (f.parent_id ?? null) === parentId &&
                normalizeSearchText(f.name) === normalizeSearchText(seg)
            );
            if (found) {
              parentId = found.id;
              continue;
            }
            if (getFolderDepth(parentId, folders) >= MAX_FOLDER_DEPTH) break;

            const { data: created } = await supabase
              .from("document_folders")
              .insert({
                user_id: userId,
                matter_id: resolved.id,
                parent_id: parentId,
                name: seg,
                position: folders.length,
              })
              .select("*")
              .single();

            if (created) {
              const cf = created as DocumentFolder;
              folders.push(cf);
              parentId = cf.id;
              createdNames.push(getFolderPathString(cf.id, folders));
            }
          }
        }

        let movedCount = 0;
        if (autoOrganize && folders.length > 0) {
          const { data: matterDocs } = await supabase
            .from("documents")
            .select("*")
            .eq("matter_id", resolved.id)
            .eq("user_id", userId);

          const findFolderByHint = (hints: string[]): DocumentFolder | undefined =>
            folders.find((f) =>
              hints.some((h) => normalizeSearchText(f.name).includes(h))
            );

          for (const doc of ((matterDocs ?? []) as DocumentRecord[]).filter(
            (d) => !d.deleted_at
          )) {
            let target: DocumentFolder | undefined;
            if (doc.category === "escrito") {
              target = findFolderByHint(["escrito", "demanda"]);
            } else if (
              doc.category === "resolucion" ||
              doc.category === "notificacion_lexnet"
            ) {
              target = findFolderByHint(["resolucion", "notificacion", "juzgado"]);
            } else if (doc.category === "prueba") {
              target = findFolderByHint(["prueba", "documental"]);
            } else if (
              doc.category === "contrato" ||
              doc.category === "hoja_encargo"
            ) {
              target = findFolderByHint(["encargo", "contrato", "cliente"]);
            }

            if (target && doc.folder_id !== target.id) {
              const pathLabel = getFolderPathString(target.id, folders);
              await supabase
                .from("documents")
                .update({ folder_id: target.id, folder: pathLabel })
                .eq("id", doc.id)
                .eq("user_id", userId);
              movedCount++;
            }
          }
        }

        return {
          result: {
            ok: true,
            matter_reference: resolved.reference_number,
            created_folders: createdNames,
            moved_documents: movedCount,
            href: `/app/expedientes/${resolved.id}?tab=documentos`,
          },
          trace: {
            name,
            label,
            summary: `${createdNames.length} carpeta(s) creada(s), ${movedCount} doc(s) ordenados`,
            ok: true,
          },
        };
      }

      case "listar_plantillas": {
        const query = String(args.query ?? "").trim();
        const typeFilter = String(args.template_type ?? "").trim();
        const jurFilter = String(args.jurisdiction ?? "").trim();

        const { data: firmData, error: tplErr } = await supabase
          .from("document_templates")
          .select("*")
          .eq("user_id", userId)
          .is("archived_at", null)
          .order("updated_at", { ascending: false });

        const firmTemplates = tplErr
          ? []
          : ((firmData ?? []) as DocumentTemplate[]);
        const allOptions = buildSelectableTemplates(firmTemplates);
        const qNorm = normalizeSearchText(query);

        const filtered = allOptions.filter((t) => {
          if (typeFilter && t.template_type !== typeFilter) return false;
          if (jurFilter && t.jurisdiction !== jurFilter) return false;
          if (!qNorm) return true;
          return normalizeSearchText(
            `${t.name} ${t.description} ${TEMPLATE_TYPE_LABELS[t.template_type]} ${t.originLabel}`
          ).includes(qNorm);
        });

        return {
          result: {
            count: filtered.length,
            templates: filtered.slice(0, 25).map((t) => ({
              id: t.id,
              name: t.name,
              origin: t.originLabel,
              source_kind: t.source_kind,
              template_type: t.template_type,
              template_type_label: TEMPLATE_TYPE_LABELS[t.template_type],
              jurisdiction: t.jurisdiction,
              description: t.description,
              variables_count: t.variables.length,
              href: `/app/plantillas/${encodeURIComponent(t.id)}`,
            })),
          },
          trace: {
            name,
            label,
            summary: `${filtered.length} plantilla(s) encontrada(s)`,
            ok: true,
          },
        };
      }

      case "leer_plantilla": {
        const templateId = String(args.template_id ?? "").trim();
        const templateName = String(args.template_name ?? "").trim();

        if (templateId.startsWith("common:")) {
          const common = getCommonTemplateById(templateId);
          if (!common) {
            return {
              result: { error: "Plantilla común no encontrada." },
              trace: { name, label, summary: "No encontrada", ok: false },
            };
          }
          return {
            result: {
              id: common.id,
              name: common.name,
              origin: "Común de Lexora",
              template_type: common.template_type,
              description: common.description,
              variables: common.variables,
              content: common.content,
            },
            trace: { name, label, summary: `Leída «${common.name}»`, ok: true },
          };
        }

        const { data: firmData, error: tplErr } = await supabase
          .from("document_templates")
          .select("*")
          .eq("user_id", userId)
          .is("archived_at", null);

        const firmTemplates = tplErr
          ? []
          : ((firmData ?? []) as DocumentTemplate[]);
        const allOptions = buildSelectableTemplates(firmTemplates);
        const qNorm = normalizeSearchText(templateName);

        const match =
          (templateId
            ? allOptions.find((t) => t.id === templateId)
            : undefined) ??
          (qNorm
            ? allOptions.find((t) =>
                normalizeSearchText(`${t.name} ${t.description}`).includes(qNorm)
              )
            : undefined);

        if (!match) {
          return {
            result: {
              error: "No encontré ninguna plantilla con ese nombre o ID.",
              available: allOptions.slice(0, 12).map((t) => ({
                id: t.id,
                name: t.name,
                origin: t.originLabel,
              })),
            },
            trace: { name, label, summary: "Plantilla no encontrada", ok: false },
          };
        }

        return {
          result: {
            id: match.id,
            name: match.name,
            origin: match.originLabel,
            source_kind: match.source_kind,
            template_type: match.template_type,
            description: match.description,
            variables: match.variables,
            content: match.content,
          },
          trace: { name, label, summary: `Leída «${match.name}»`, ok: true },
        };
      }

      case "crear_plantilla": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "Verifica tu correo electrónico para guardar nuevas plantillas en el despacho.",
            },
            trace: { name, label, summary: "Email sin verificar", ok: false },
          };
        }

        const tplName = String(args.name ?? "").trim();
        const tplContent = String(args.content ?? "").trim();
        const rawType = String(args.template_type ?? "escrito_tramite").trim();
        const templateType: TemplateType = TEMPLATE_TYPES.includes(
          rawType as TemplateType
        )
          ? (rawType as TemplateType)
          : "escrito_tramite";
        const jurisdiction = String(args.jurisdiction ?? "").trim();
        const description = String(args.description ?? "").trim().slice(0, 500);

        if (tplName.length < 2 || tplContent.length < 10) {
          return {
            result: {
              error:
                "Indica un nombre (mín. 2 caracteres) y el texto de la plantilla.",
            },
            trace: { name, label, summary: "Datos incompletos", ok: false },
          };
        }

        const variables = extractTemplateVariables(tplContent);
        const unknownVars = findUnknownTemplateVariables(
          tplContent,
          CORE_TEMPLATE_VARIABLES
        );

        const { data: created, error: insErr } = await supabase
          .from("document_templates")
          .insert({
            user_id: userId,
            name: tplName.slice(0, 160),
            template_type: templateType,
            jurisdiction,
            description,
            source_kind: "text",
            content: tplContent,
            variables,
          })
          .select("*")
          .single();

        if (insErr || !created) {
          return {
            result: {
              error:
                insErr?.code === "42P01" || insErr?.code === "PGRST205"
                  ? "Falta aplicar la migración 009_templates_and_letterhead.sql en Supabase."
                  : "No se pudo guardar la plantilla en la base de datos.",
            },
            trace: { name, label, summary: "Error al guardar", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            template_id: created.id,
            name: created.name,
            variables_count: variables.length,
            unknown_variables: unknownVars,
            href: `/app/plantillas/${created.id}`,
          },
          trace: {
            name,
            label,
            summary: `Plantilla «${created.name}» guardada`,
            ok: true,
          },
        };
      }

      case "generar_escrito_expediente": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "Verifica tu correo electrónico para generar y guardar escritos en expedientes.",
            },
            trace: { name, label, summary: "Email sin verificar", ok: false },
          };
        }

        const resolvedMatter = await resolveMatterId(
          supabase,
          userId,
          typeof args.matter_id === "string" ? args.matter_id : undefined,
          typeof args.reference_number === "string"
            ? args.reference_number
            : undefined,
          currentMatterId,
          typeof args.matter_query === "string" ? args.matter_query : undefined
        );

        if (!resolvedMatter) {
          return {
            result: {
              error:
                "No encontré el expediente indicado. Indica la referencia (ej. 2026/0014) o el cliente.",
            },
            trace: { name, label, summary: "Expediente no encontrado", ok: false },
          };
        }

        let templateId = String(args.template_id ?? "").trim();
        const templateName = String(args.template_name ?? "").trim();
        const rawContent = String(args.raw_content ?? "").trim();
        const extraText = String(args.extra_text ?? "").trim();
        const customTitle = String(args.custom_title ?? "").trim();
        const rawType = String(args.template_type ?? "escrito_tramite").trim();
        const templateType: TemplateType = TEMPLATE_TYPES.includes(
          rawType as TemplateType
        )
          ? (rawType as TemplateType)
          : "escrito_tramite";

        // Si pidió plantilla por nombre, resolverla dando prioridad a las del despacho
        if (!templateId && templateName) {
          const { data: firmData, error: tplErr } = await supabase
            .from("document_templates")
            .select("*")
            .eq("user_id", userId)
            .is("archived_at", null);
          const firmTemplates = tplErr
            ? []
            : ((firmData ?? []) as DocumentTemplate[]);
          const allOptions = buildSelectableTemplates(firmTemplates);
          const qNorm = normalizeSearchText(templateName);
          const found = allOptions.find((t) =>
            normalizeSearchText(`${t.name} ${t.description}`).includes(qNorm)
          );
          if (found) {
            templateId = found.id;
          } else if (!rawContent) {
            return {
              result: {
                error: `No encontré ninguna plantilla llamada «${templateName}».`,
                available_templates: allOptions.slice(0, 12).map((t) => ({
                  id: t.id,
                  name: t.name,
                  origin: t.originLabel,
                })),
              },
              trace: {
                name,
                label,
                summary: "Plantilla no encontrada",
                ok: false,
              },
            };
          }
        }

        const generated = await generateAndSaveMatterDocument({
          supabase,
          userId,
          matterId: resolvedMatter.id,
          templateId: templateId || undefined,
          customTitle: customTitle || undefined,
          rawContent: !templateId ? rawContent : undefined,
          extraText,
          templateTypeOverride: templateType,
          createdByAi: true,
        });

        if (!generated.ok || !generated.document) {
          return {
            result: {
              error: generated.error ?? "No se pudo generar el escrito.",
            },
            trace: { name, label, summary: "Error al generar", ok: false },
          };
        }

        return {
          result: {
            ok: true,
            matter_reference: resolvedMatter.reference_number,
            document_id: generated.document.id,
            document_name: generated.document.name,
            visibility: "Interno (no visible para el cliente)",
            missing_count: generated.missingCount ?? 0,
            missing_tokens: (generated.missingTokens ?? []).slice(0, 15),
            href: `/app/expedientes/${resolvedMatter.id}?tab=documentos`,
          },
          trace: {
            name,
            label,
            summary: `Escrito guardado en ${resolvedMatter.reference_number} (${generated.missingCount ?? 0} [COMPLETAR])`,
            ok: true,
          },
        };
      }

      case "gestionar_portal_cliente": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "Tu correo electrónico no está verificado. Verifícalo antes de gestionar accesos al portal.",
            },
            trace: { name, label, summary: "Correo no verificado", ok: false },
          };
        }

        const action = String(args.action ?? "crear_acceso").toLowerCase();
        const clientIdArg =
          typeof args.client_id === "string" ? args.client_id.trim() : "";
        const clientNameArg =
          typeof args.client_name === "string" ? args.client_name.trim() : "";
        const portalEmailArg =
          typeof args.portal_email === "string"
            ? args.portal_email.trim().toLowerCase()
            : "";

        const { data: clientsData } = await supabase
          .from("clients")
          .select("*")
          .eq("user_id", userId);

        const allClients = ((clientsData ?? []) as Client[]).filter(
          (c) => !c.deleted_at
        );

        const target = clientIdArg
          ? allClients.find((c) => c.id === clientIdArg)
          : allClients.find((c) =>
              normalizeSearchText(c.full_name).includes(
                normalizeSearchText(clientNameArg)
              )
            );

        if (!target) {
          return {
            result: {
              error: `No encontré ningún cliente que coincida con "${clientNameArg || clientIdArg}".`,
            },
            trace: { name, label, summary: "Cliente no encontrado", ok: false },
          };
        }

        if (action === "estado") {
          return {
            result: {
              client_name: target.full_name,
              portal_enabled: Boolean(target.portal_enabled),
              activated: Boolean(target.portal_user_id),
              portal_email: target.portal_email || target.email,
              invite_code: target.portal_invite_code || null,
            },
            trace: {
              name,
              label,
              summary: `Estado del portal de ${target.full_name}`,
              ok: true,
            },
          };
        }

        if (action === "desactivar" || action === "reactivar") {
          const nextEnabled = action === "reactivar";
          await supabase
            .from("clients")
            .update({ portal_enabled: nextEnabled })
            .eq("id", target.id)
            .eq("user_id", userId);

          return {
            result: {
              ok: true,
              client_name: target.full_name,
              portal_enabled: nextEnabled,
            },
            trace: {
              name,
              label,
              summary: nextEnabled
                ? `Portal reactivado (${target.full_name})`
                : `Portal desactivado (${target.full_name})`,
              ok: true,
            },
          };
        }

        // crear_acceso
        const targetEmail = portalEmailArg || (target.portal_email || target.email || "").trim().toLowerCase();
        if (targetEmail) {
          const emailConflict = allClients.find(
            (c) =>
              c.id !== target.id &&
              (c.portal_email ?? "").trim().toLowerCase() === targetEmail
          );
          if (emailConflict) {
            return {
              result: {
                error: `El correo ${targetEmail} ya da acceso al portal a otro cliente del despacho (${emailConflict.full_name}). Indica un correo distinto.`,
              },
              trace: { name, label, summary: "Correo duplicado", ok: false },
            };
          }
        }

        const code = generateInviteCode();
        const expiresAt = new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString();

        const updatePayload: Record<string, unknown> = {
          portal_invite_code: code,
          portal_invite_expires_at: expiresAt,
          portal_enabled: true,
          portal_user_id: null,
          portal_activated_at: null,
        };
        if (targetEmail) updatePayload.portal_email = targetEmail;

        const { error: updErr } = await supabase
          .from("clients")
          .update(updatePayload)
          .eq("id", target.id)
          .eq("user_id", userId);

        if (updErr && (updErr.message ?? "").toLowerCase().includes("portal_email")) {
          delete updatePayload.portal_email;
          await supabase
            .from("clients")
            .update(updatePayload)
            .eq("id", target.id)
            .eq("user_id", userId);
        }

        const relativeLink = `/login?tipo=cliente&codigo=${encodeURIComponent(code)}`;
        return {
          result: {
            ok: true,
            client_name: target.full_name,
            portal_email: targetEmail || null,
            invite_code: code,
            invite_link: relativeLink,
            note: "Lexora no envía el enlace automáticamente: cópialo y envíaselo al cliente por WhatsApp o email.",
            href: `/app/clientes/${target.id}`,
          },
          trace: {
            name,
            label,
            summary: `Acceso creado para ${target.full_name} (${code})`,
            ok: true,
          },
        };
      }

      case "compartir_en_portal": {
        if (!emailVerified) {
          return {
            result: {
              error:
                "Tu correo electrónico no está verificado. Verifícalo antes de cambiar la visibilidad en el portal.",
            },
            trace: { name, label, summary: "Correo no verificado", ok: false },
          };
        }

        const targetType = String(args.target_type ?? "documento").toLowerCase();
        const query = String(args.query ?? "").trim();
        const contextHint = String(args.client_or_matter_query ?? "").trim();
        const visible = args.visible !== false;

        if (targetType === "actuacion") {
          const resolvedMatter = await resolveMatterId(
            supabase,
            userId,
            undefined,
            undefined,
            currentMatterId,
            contextHint || query
          );

          const { data: actsData } = await supabase
            .from("matter_activities")
            .select("*")
            .eq("user_id", userId)
            .order("occurred_at", { ascending: false })
            .limit(80);

          let candidates = (actsData ?? []) as MatterActivity[];
          if (resolvedMatter) {
            candidates = candidates.filter(
              (a) => a.matter_id === resolvedMatter.id
            );
          }
          const qNorm = normalizeSearchText(query);
          const matched = qNorm
            ? candidates.find((a) =>
                normalizeSearchText(`${a.title} ${a.body}`).includes(qNorm)
              ) ?? candidates[0]
            : candidates[0];

          if (!matched) {
            return {
              result: {
                error:
                  "No encontré ninguna actuación que coincida para cambiar su visibilidad en el portal.",
              },
              trace: { name, label, summary: "Actuación no localizada", ok: false },
            };
          }

          await supabase
            .from("matter_activities")
            .update({ visible_to_client: visible })
            .eq("id", matched.id)
            .eq("user_id", userId);

          return {
            result: {
              ok: true,
              activity_id: matched.id,
              title: matched.title,
              visible_to_client: visible,
              href: `/app/expedientes/${matched.matter_id}?tab=actuaciones`,
            },
            trace: {
              name,
              label,
              summary: visible
                ? `Actuación visible al cliente: ${matched.title}`
                : `Actuación pasada a interna: ${matched.title}`,
              ok: true,
            },
          };
        }

        // target_type === "documento"
        const [{ data: docsData }, { data: clientsData }, { data: mattersData }] =
          await Promise.all([
            supabase
              .from("documents")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: false })
              .limit(120),
            supabase
              .from("clients")
              .select("id, full_name")
              .eq("user_id", userId),
            supabase
              .from("matters")
              .select("id, client_id, reference_number, title")
              .eq("user_id", userId),
          ]);

        const clientMap = new Map(
          (clientsData ?? []).map((c) => [c.id, c.full_name])
        );
        const matterMap = new Map(
          (mattersData ?? []).map((m) => [m.id, m])
        );

        const qNorm = normalizeSearchText(query);
        const ctxNorm = normalizeSearchText(contextHint);

        const candidates = ((docsData ?? []) as DocumentRecord[]).filter(
          (d) => !d.deleted_at
        );

        const matchedDoc = candidates.find((d) => {
          const m = d.matter_id ? matterMap.get(d.matter_id) : undefined;
          const cName =
            (d.client_id ? clientMap.get(d.client_id) : "") ||
            (m ? clientMap.get(m.client_id) : "") ||
            "";
          const docOk = !qNorm || normalizeSearchText(d.name).includes(qNorm);
          const ctxOk =
            !ctxNorm ||
            normalizeSearchText(
              `${cName} ${m?.reference_number ?? ""} ${m?.title ?? ""}`
            ).includes(ctxNorm);
          return docOk && ctxOk;
        });

        if (!matchedDoc) {
          return {
            result: {
              error: `No encontré ningún documento que coincida con "${query}"${
                contextHint ? ` para "${contextHint}"` : ""
              }.`,
            },
            trace: { name, label, summary: "Documento no localizado", ok: false },
          };
        }

        await supabase
          .from("documents")
          .update({ shared_with_client: visible })
          .eq("id", matchedDoc.id)
          .eq("user_id", userId);

        return {
          result: {
            ok: true,
            document_id: matchedDoc.id,
            document_name: matchedDoc.name,
            shared_with_client: visible,
            href: matchedDoc.matter_id
              ? `/app/expedientes/${matchedDoc.matter_id}?tab=documentos`
              : "/app/documentos",
          },
          trace: {
            name,
            label,
            summary: visible
              ? `Documento compartido: ${matchedDoc.name}`
              : `Documento pasado a interno: ${matchedDoc.name}`,
            ok: true,
          },
        };
      }

      case "consultar_salud_expedientes": {
        const rawMatterId = String(args.matter_id ?? "").trim();
        const rawRef = String(args.reference_number ?? "").trim();
        const rawQuery = String(args.query ?? "").trim();
        const statusFilter = normalizeSearchText(
          String(args.status_filter ?? "todos")
        );

        const wantsSingleMatter =
          Boolean(rawMatterId) ||
          Boolean(rawRef) ||
          Boolean(rawQuery);

        if (wantsSingleMatter) {
          const resolved = await resolveMatterId(
            supabase,
            userId,
            rawMatterId || undefined,
            rawRef || undefined,
            currentMatterId,
            rawQuery || undefined
          );
          if (!resolved) {
            return {
              result: {
                error:
                  "No encontré ese expediente en tu despacho para diagnosticar su salud.",
              },
              trace: {
                name,
                label,
                summary: "Expediente no localizado",
                ok: false,
              },
            };
          }

          const loaded = await loadSingleMatterHealth(
            supabase,
            userId,
            resolved.id
          );
          if (!loaded) {
            return {
              result: {
                error: "No se pudo evaluar la salud del expediente.",
              },
              trace: {
                name,
                label,
                summary: "Sin acceso al expediente",
                ok: false,
              },
            };
          }

          const d = loaded.diagnosis;
          return {
            result: {
              mode: "single_matter",
              matter: {
                id: d.matterId,
                reference_number: d.referenceNumber,
                title: d.title,
                client_name: d.clientName,
                matter_status: d.matterStatus,
                jurisdiction: d.jurisdiction,
                court: loaded.matterCourt,
                case_number: loaded.matterCaseNumber,
                procedural_phase: loaded.matterProceduralPhase,
              },
              health: {
                status: d.status,
                status_label: d.statusLabel,
                summary: d.summary,
                primary_reason: d.primaryReason,
                issues: d.issues,
                upcoming_actions: d.upcomingActions,
                last_activity: d.lastActivity,
                inactivity_exception: d.inactivityExceptionReason,
                next_due_date: d.nextDueDate,
                next_due_working_days: d.nextDueWorkingDays,
                recommendations: d.recommendations,
                thresholds: d.thresholdsUsed,
              },
              note: "Diagnóstico 100% determinista de solo lectura. No modifiques el expediente ni envíes mensajes sin confirmación expresa del abogado.",
            },
            trace: {
              name,
              label,
              summary: `${d.referenceNumber} · ${d.statusLabel} (${d.issues.length} ${
                d.issues.length === 1 ? "incidencia" : "incidencias"
              })`,
              ok: true,
            },
          };
        }

        const portfolio = await loadPortfolioHealth(supabase, userId);
        let filtered = portfolio.activeItems;
        if (
          statusFilter === "urgentes" ||
          statusFilter === "rojo" ||
          statusFilter === "red"
        ) {
          filtered = portfolio.activeItems.filter((i) => i.status === "red");
        } else if (
          statusFilter === "atencion" ||
          statusFilter === "requieren atencion" ||
          statusFilter === "amarillo" ||
          statusFilter === "yellow"
        ) {
          filtered = portfolio.activeItems.filter((i) => i.status === "yellow");
        } else if (
          statusFilter === "en_orden" ||
          statusFilter === "en orden" ||
          statusFilter === "verde" ||
          statusFilter === "green"
        ) {
          filtered = portfolio.activeItems.filter((i) => i.status === "green");
        }

        return {
          result: {
            mode: "portfolio",
            evaluated_at: portfolio.evaluatedAt,
            thresholds: portfolio.thresholdsUsed,
            counts: {
              active_total: portfolio.activeTotal,
              red: portfolio.redCount,
              yellow: portfolio.yellowCount,
              green: portfolio.greenCount,
              closed_excluded: portfolio.neutralCount,
              healthy_percentage: portfolio.healthyPercentage,
            },
            matters: filtered.slice(0, 25).map((item) => ({
              id: item.matterId,
              reference_number: item.referenceNumber,
              title: item.title,
              client_name: item.clientName,
              status: item.status,
              status_label: item.statusLabel,
              primary_reason: item.primaryReason,
              next_due_date: item.nextDueDate,
              next_due_working_days: item.nextDueWorkingDays,
              last_activity_date: item.lastActivity.dateIso,
              days_since_activity: item.lastActivity.daysAgo,
              issues_count: item.issues.length,
            })),
            note: "Diagnóstico 100% determinista de solo lectura. Pide confirmación al abogado antes de crear tareas o enviar mensajes.",
          },
          trace: {
            name,
            label,
            summary: `${portfolio.redCount} urgentes · ${portfolio.yellowCount} atención · ${portfolio.greenCount} en orden`,
            ok: true,
          },
        };
      }

      case "consultar_revisiones_escritos": {
        const reviewId = String(args.review_id ?? "").trim();
        const rawMatterId = String(args.matter_id ?? "").trim();
        const rawRef = String(args.reference_number ?? "").trim();
        const rawDocId = String(args.document_id ?? "").trim();

        if (reviewId) {
          const { data: rev, error: revErr } = await supabase
            .from("document_reviews")
            .select("*")
            .eq("id", reviewId)
            .eq("user_id", userId)
            .maybeSingle();

          if (revErr || !rev) {
            return {
              result: {
                error: "Revisión de escrito no encontrada o sin acceso autorizado.",
              },
              trace: { name, label, summary: "No encontrada", ok: false },
            };
          }

          return {
            result: {
              mode: "single_review",
              review: {
                id: rev.id,
                document_name: rev.document_name,
                review_type: rev.review_type,
                overall_status: rev.overall_status,
                summary: rev.summary,
                stats: rev.stats,
                created_at: rev.created_at,
                issues: Array.isArray(rev.issues) ? rev.issues.slice(0, 30) : [],
              },
              note: "Informe de solo lectura. No inventes citas ni afirmes errores confirmados cuando solo sean discrepancias pendientes de revisión profesional.",
            },
            trace: {
              name,
              label,
              summary: `Informe de ${rev.document_name}`,
              ok: true,
            },
          };
        }

        let targetMatterId = rawMatterId || null;
        if (!targetMatterId && rawRef) {
          const resolved = await resolveMatterId(
            supabase,
            userId,
            undefined,
            rawRef,
            currentMatterId
          );
          targetMatterId = resolved?.id ?? null;
        }

        let revQuery = supabase
          .from("document_reviews")
          .select(
            "id, document_id, matter_id, document_name, review_type, overall_status, summary, stats, issues, created_at"
          )
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(10);

        if (targetMatterId) revQuery = revQuery.eq("matter_id", targetMatterId);
        if (rawDocId) revQuery = revQuery.eq("document_id", rawDocId);

        const { data: revList, error: listErr } = await revQuery;
        if (listErr) {
          return {
            result: {
              error:
                "No se pudieron consultar las revisiones (verifica que la migración 011_document_reviews.sql esté aplicada).",
            },
            trace: { name, label, summary: "Sin acceso a tabla", ok: false },
          };
        }

        const items = (revList ?? []).map((r) => ({
          id: r.id,
          document_name: r.document_name,
          review_type: r.review_type,
          overall_status: r.overall_status,
          summary: r.summary,
          stats: r.stats,
          created_at: r.created_at,
          top_issues: Array.isArray(r.issues)
            ? r.issues.slice(0, 6).map((i: Record<string, unknown>) => ({
                id: i.id,
                severity: i.severity,
                category: i.category,
                title: i.title,
                page: i.page,
                excerpt: i.excerpt,
                source_reference: i.source_reference,
                status: i.status,
              }))
            : [],
        }));

        return {
          result: {
            mode: "review_list",
            count: items.length,
            reviews: items,
            note: "Herramienta de asistencia: recuerda siempre al abogado que debe verificar las fuentes y el contenido jurídico final.",
          },
          trace: {
            name,
            label,
            summary: `${items.length} ${
              items.length === 1 ? "revisión encontrada" : "revisiones encontradas"
            }`,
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
