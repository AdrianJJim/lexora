import { z } from "zod";

export const deadlineSchema = z.object({
  matterId: z
    .string()
    .uuid("Expediente no válido.")
    .optional()
    .or(z.literal("")),
  title: z
    .string()
    .trim()
    .min(2, "Introduce un título para el plazo o tarea.")
    .max(180, "El título es demasiado largo."),
  itemType: z.enum(["plazo", "tarea"]).default("plazo"),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha de vencimiento válida."),
  graceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  jurisdiction: z.string().trim().max(40).optional().default("civil"),
  calculationBasis: z.string().trim().max(1500).optional().default(""),
  priority: z.enum(["baja", "media", "alta", "urgente"]).default("media"),
  notes: z.string().trim().max(2000).optional().default(""),
  visibleToClient: z.boolean().optional().default(false),
});

export type DeadlineFormInput = z.input<typeof deadlineSchema>;
