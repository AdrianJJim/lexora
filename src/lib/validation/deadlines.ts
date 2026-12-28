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
  calculationBasis: z.string().trim().max(2500).optional().default(""),
  priority: z.enum(["baja", "media", "alta", "urgente"]).default("media"),
  status: z.enum(["pendiente", "completado"]).optional(),
  notes: z.string().trim().max(2500).optional().default(""),
  visibleToClient: z.boolean().optional().default(false),
});

export const firmHolidaySchema = z.object({
  holidayDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha válida (AAAA-MM-DD)."),
  name: z
    .string()
    .trim()
    .min(2, "Escribe el nombre del festivo.")
    .max(120, "El nombre del festivo es demasiado largo."),
  scope: z.enum(["local", "autonomico"]).default("local"),
});

export const deadlineReminderConfigSchema = z.object({
  morning_digest_enabled: z.boolean().default(true),
  morning_digest_time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Indica una hora válida (HH:MM).")
    .default("08:30"),
  seven_day_alert_enabled: z.boolean().default(true),
  overdue_alert_enabled: z.boolean().default(true),
});

export type DeadlineFormInput = z.input<typeof deadlineSchema>;
export type FirmHolidayInput = z.input<typeof firmHolidaySchema>;
export type DeadlineReminderConfigInput = z.input<
  typeof deadlineReminderConfigSchema
>;
