import { z } from "zod";
import {
  deduplicateCustomFieldOptions,
  MAX_CLIENT_CUSTOM_FIELDS,
  MAX_CUSTOM_FIELD_OPTIONS,
} from "@/lib/crm/custom-fields";
import {
  isValidSpanishTaxId,
  normalizeSpanishTaxId,
} from "@/lib/validation/spanish-tax-id";

export const clientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Introduce el nombre o razón social del cliente.")
    .max(150, "El nombre es demasiado largo."),
  clientType: z.enum(["individual", "company"]).default("individual"),
  taxId: z
    .string()
    .trim()
    .min(1, "Introduce el DNI, NIE o CIF del cliente.")
    .max(30, "DNI / CIF / NIE demasiado largo.")
    .transform((val) => normalizeSpanishTaxId(val))
    .refine(
      (val) => val.length > 0 && isValidSpanishTaxId(val),
      "El DNI, NIE o CIF no tiene un formato o letra de control válida."
    ),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      "El formato del correo electrónico no es válido."
    )
    .optional()
    .default(""),
  phone: z.string().trim().max(30, "Teléfono demasiado largo.").optional().default(""),
  address: z.string().trim().max(200).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  status: z.enum(["active", "potential", "inactive"]).default("active"),
  rgpdConsent: z.boolean().default(false),
  referralSource: z.string().trim().max(140).optional().default(""),
  tags: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    .optional()
    .default([]),
  customFields: z
    .record(
      z.string(),
      z.union([z.string(), z.number(), z.boolean(), z.null()])
    )
    .optional()
    .default({}),
  notes: z.string().trim().max(2000).optional().default(""),
});

export const contactSchema = z.object({
  contactType: z
    .enum([
      "procurador",
      "perito",
      "abogado_contrario",
      "parte_contraria",
      "juzgado",
      "notario",
      "otro",
    ])
    .default("otro"),
  fullName: z
    .string()
    .trim()
    .min(2, "Introduce el nombre del contacto.")
    .max(150, "El nombre es demasiado largo."),
  organization: z.string().trim().max(160).optional().default(""),
  barNumber: z.string().trim().max(60).optional().default(""),
  taxId: z
    .string()
    .trim()
    .max(30)
    .optional()
    .default("")
    .transform((val) => (val ? normalizeSpanishTaxId(val) : ""))
    .refine(
      (val) => val === "" || isValidSpanishTaxId(val),
      "Si indicas un DNI, NIE o CIF debe tener formato válido."
    ),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
      "El formato del correo electrónico no es válido."
    )
    .optional()
    .default(""),
  phone: z.string().trim().max(30).optional().default(""),
  city: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

export const clientMessageSchema = z.object({
  clientId: z.string().uuid("Cliente no válido."),
  matterId: z.string().uuid().optional().nullable(),
  channel: z.enum(["portal", "email", "whatsapp", "nota"]).default("portal"),
  body: z
    .string()
    .trim()
    .min(1, "Escribe el contenido del mensaje.")
    .max(4000, "El mensaje es demasiado largo."),
});

export const customFieldDefinitionSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(2, "Indica el nombre del campo.")
      .max(60, "Nombre demasiado largo."),
    fieldType: z
      .enum(["text", "number", "date", "select", "boolean"])
      .default("text"),
    options: z
      .array(z.string().trim().min(1).max(60))
      .max(MAX_CUSTOM_FIELD_OPTIONS)
      .optional()
      .default([])
      .transform((opts) => deduplicateCustomFieldOptions(opts)),
  })
  .superRefine((data, ctx) => {
    if (data.fieldType === "select" && data.options.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message:
          "Para un campo de lista indica al menos dos opciones distintas.",
      });
    }
  });

export const customFieldUpdateSchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, "Indica el nombre del campo.")
    .max(60, "Nombre demasiado largo."),
  options: z
    .array(z.string().trim().min(1).max(60))
    .max(MAX_CUSTOM_FIELD_OPTIONS)
    .optional()
    .default([])
    .transform((opts) => deduplicateCustomFieldOptions(opts)),
});

export const customFieldReorderSchema = z
  .array(z.string().uuid("Identificador de campo no válido."))
  .min(1)
  .max(MAX_CLIENT_CUSTOM_FIELDS);

export const savedFilterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Ponle un nombre al filtro guardado.")
    .max(60, "Nombre demasiado largo."),
  filterPayload: z.record(z.string(), z.unknown()),
});

export const matterSchema = z
  .object({
    clientId: z
      .string()
      .uuid("Selecciona un cliente válido.")
      .optional()
      .or(z.literal("")),
    newClientName: z.string().trim().max(150).optional().default(""),
    newClientTaxId: z
      .string()
      .trim()
      .max(30, "DNI / CIF / NIE demasiado largo.")
      .optional()
      .default("")
      .transform((val) => normalizeSpanishTaxId(val)),
    referenceNumber: z
      .string()
      .trim()
      .max(40, "El número de referencia es demasiado largo.")
      .optional()
      .default(""),
    title: z
      .string()
      .trim()
      .min(2, "Introduce el título del asunto.")
      .max(180, "El título es demasiado largo."),
    jurisdiction: z
      .enum([
        "civil",
        "mercantil",
        "familia",
        "penal",
        "social",
        "contencioso",
        "administrativa",
        "extrajudicial",
      ])
      .default("civil"),
    status: z
      .enum(["abierto", "en_tramite", "suspendido", "cerrado", "archivado"])
      .default("abierto"),
    court: z.string().trim().max(160).optional().default(""),
    caseNumber: z.string().trim().max(80).optional().default(""),
    nig: z.string().trim().max(60).optional().default(""),
    opposingParty: z.string().trim().max(150).optional().default(""),
    opposingCounsel: z.string().trim().max(150).optional().default(""),
    procurator: z.string().trim().max(150).optional().default(""),
    proceduralPhase: z.string().trim().max(120).optional().default(""),
    description: z.string().trim().max(4000).optional().default(""),
    subjectArea: z.string().trim().max(140).optional().default(""),
    procedureType: z.string().trim().max(140).optional().default(""),
    clientPosition: z.string().trim().max(100).optional().default(""),
    claimAmount: z
      .union([z.number(), z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null || val === "") return null;
        const parsed = typeof val === "number" ? val : Number(String(val).replace(",", "."));
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
      }),
    openedAt: z
      .string()
      .trim()
      .optional()
      .default("")
      .refine(
        (val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val),
        "La fecha de apertura debe tener formato AAAA-MM-DD."
      ),
    feeType: z
      .enum(["fijo", "horas", "cuota_litis", "mixto", "iguala"])
      .optional()
      .default("fijo"),
    feeAmount: z
      .union([z.number(), z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null || val === "") return null;
        const parsed = typeof val === "number" ? val : Number(String(val).replace(",", "."));
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
      }),
    budgetedHours: z
      .union([z.number(), z.string(), z.null()])
      .optional()
      .transform((val) => {
        if (val === undefined || val === null || val === "") return null;
        const parsed = typeof val === "number" ? val : Number(String(val).replace(",", "."));
        return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : null;
      }),
    engagementStatus: z
      .enum(["pendiente", "enviada", "firmada", "no_aplica"])
      .optional()
      .default("pendiente"),
    responsibleName: z.string().trim().max(140).optional().default(""),
    customFields: z
      .record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean(), z.null()])
      )
      .optional()
      .default({}),
  })
  .superRefine((data, ctx) => {
    if (!data.clientId) {
      if (!data.newClientName || data.newClientName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newClientName"],
          message:
            "Selecciona un cliente existente o indica el nombre del nuevo cliente.",
        });
      }
      if (!data.newClientTaxId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newClientTaxId"],
          message: "Introduce el DNI, NIE o CIF del nuevo cliente.",
        });
      } else if (!isValidSpanishTaxId(data.newClientTaxId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["newClientTaxId"],
          message:
            "El DNI, NIE o CIF del nuevo cliente no tiene un formato o letra de control válida.",
        });
      }
    }
  });

export const matterActivitySchema = z.object({
  matterId: z.string().uuid("Expediente no válido."),
  activityType: z
    .enum([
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
      "ia",
    ])
    .default("nota"),
  title: z
    .string()
    .trim()
    .min(2, "Introduce un título breve para la actuación.")
    .max(180, "El título es demasiado largo."),
  body: z.string().trim().max(4000).optional().default(""),
  occurredAt: z.string().optional(),
  durationMinutes: z
    .union([z.number(), z.string(), z.null()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === null || val === "") return null;
      const num = Math.floor(Number(val));
      return Number.isFinite(num) && num > 0 ? Math.min(num, 14400) : null;
    }),
  visibleToClient: z.boolean().optional().default(false),
});

export const matterPartySchema = z
  .object({
    matterId: z.string().uuid("Expediente no válido."),
    role: z
      .enum([
        "cliente_adicional",
        "parte_contraria",
        "abogado_contrario",
        "procurador",
        "perito",
        "notario",
        "juzgado",
        "otro",
      ])
      .default("parte_contraria"),
    fullName: z.string().trim().max(150).optional().default(""),
    contactId: z.string().uuid().optional().nullable(),
    additionalClientId: z.string().uuid().optional().nullable(),
    externalReference: z.string().trim().max(100).optional().default(""),
    notes: z.string().trim().max(1000).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.role === "cliente_adicional") {
      if (!data.additionalClientId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["additionalClientId"],
          message: "Selecciona el cliente adicional que quieres vincular al asunto.",
        });
      }
    } else if (!data.fullName || data.fullName.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["fullName"],
        message: "Escribe el nombre de la parte o elígela de Contactos.",
      });
    }
  });

export const matterAdvanceInstanceSchema = z.object({
  matterId: z.string().uuid("Expediente no válido."),
  previousOutcome: z.string().trim().max(160).optional().default(""),
  previousCostsRuling: z.string().trim().max(160).optional().default(""),
  previousIsFinal: z.boolean().optional().default(false),
  newStageType: z
    .enum([
      "primera_instancia",
      "apelacion",
      "casacion",
      "ejecucion",
      "recurso_suplicacion",
      "via_administrativa",
      "otra",
    ])
    .default("apelacion"),
  newCourt: z
    .string()
    .trim()
    .min(2, "Indica el órgano judicial de la nueva instancia.")
    .max(160),
  newCaseNumber: z.string().trim().max(80).optional().default(""),
  startedAt: z.string().trim().optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

export const matterFinanceEntrySchema = z.object({
  matterId: z.string().uuid("Expediente no válido."),
  entryType: z.enum(["tiempo", "gasto", "provision"]).default("tiempo"),
  concept: z
    .string()
    .trim()
    .min(2, "Indica el concepto de la partida.")
    .max(220),
  entryDate: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine(
      (val) => val === "" || /^\d{4}-\d{2}-\d{2}$/.test(val),
      "Fecha no válida."
    ),
  minutes: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      const n = Math.floor(Number(v ?? 0));
      return Number.isFinite(n) && n >= 0 ? n : 0;
    }),
  hourlyRate: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      const n = Number(String(v ?? 0).replace(",", "."));
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
    }),
  amount: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      const n = Number(String(v ?? 0).replace(",", "."));
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
    }),
  billable: z.boolean().optional().default(true),
});

export const matterAiMemorySchema = z.object({
  matterId: z.string().uuid("Expediente no válido."),
  aiFacts: z.string().trim().max(6000).optional().default(""),
  aiStrategy: z.string().trim().max(6000).optional().default(""),
  aiInstructions: z.string().trim().max(4000).optional().default(""),
});

export const matterTeamNoteSchema = z.object({
  matterId: z.string().uuid("Expediente no válido."),
  body: z
    .string()
    .trim()
    .min(1, "Escribe el comentario para el equipo.")
    .max(3000, "El comentario es demasiado largo."),
});

export const documentCategorySchema = z.enum([
  "escrito",
  "resolucion",
  "notificacion_lexnet",
  "prueba",
  "contrato",
  "hoja_encargo",
  "otro",
]);

export type ClientFormInput = z.input<typeof clientSchema>;
export type ContactFormInput = z.input<typeof contactSchema>;
export type ClientMessageFormInput = z.input<typeof clientMessageSchema>;
export type CustomFieldDefinitionInput = z.input<typeof customFieldDefinitionSchema>;
export type CustomFieldUpdateInput = z.input<typeof customFieldUpdateSchema>;
export type MatterFormInput = z.input<typeof matterSchema>;
export type MatterActivityFormInput = z.input<typeof matterActivitySchema>;
export type MatterPartyFormInput = z.input<typeof matterPartySchema>;
export type MatterAdvanceInstanceInput = z.input<typeof matterAdvanceInstanceSchema>;
export type MatterFinanceEntryInput = z.input<typeof matterFinanceEntrySchema>;
export type MatterAiMemoryInput = z.input<typeof matterAiMemorySchema>;
