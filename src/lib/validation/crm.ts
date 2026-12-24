import { z } from "zod";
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
  notes: z.string().trim().max(2000).optional().default(""),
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
    .enum(["nota", "actuacion", "llamada", "escrito", "notificacion", "ia"])
    .default("actuacion"),
  title: z
    .string()
    .trim()
    .min(2, "Introduce un título breve para la actuación.")
    .max(180, "El título es demasiado largo."),
  body: z.string().trim().max(4000).optional().default(""),
  occurredAt: z.string().optional(),
  visibleToClient: z.boolean().optional().default(false),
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

export type ClientFormInput = z.infer<typeof clientSchema>;
export type MatterFormInput = z.infer<typeof matterSchema>;
export type MatterActivityFormInput = z.input<typeof matterActivitySchema>;
