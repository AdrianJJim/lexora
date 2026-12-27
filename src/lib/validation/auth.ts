import { z } from "zod";

export const PASSWORD_RULES = [
  {
    id: "minLength",
    label: "Mínimo 8 caracteres",
    test: (value: string) => value.length >= 8,
  },
  {
    id: "uppercase",
    label: "Al menos 1 mayúscula (A-Z)",
    test: (value: string) => /[A-ZÁÉÍÓÚÜÑ]/.test(value),
  },
  {
    id: "number",
    label: "Al menos 1 número (0-9)",
    test: (value: string) => /\d/.test(value),
  },
  {
    id: "special",
    label: "Al menos 1 signo especial (. ! ? @ # ...)",
    test: (value: string) => /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s]/.test(value),
  },
] as const;

export const strongPasswordSchema = z
  .string()
  .min(8, "La contraseña debe tener al menos 8 caracteres.")
  .max(72, "La contraseña no puede superar los 72 caracteres.")
  .regex(/[A-ZÁÉÍÓÚÜÑ]/, "La contraseña debe incluir al menos una letra mayúscula.")
  .regex(/\d/, "La contraseña debe incluir al menos un número.")
  .regex(
    /[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9\s]/,
    "La contraseña debe incluir al menos un signo especial (. ! ? @ # etc.)."
  );

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Introduce tu correo electrónico.")
    .email("El formato del correo electrónico no es válido."),
});

export const resetPasswordSchema = z
  .object({
    password: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Confirma tu nueva contraseña."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Las contraseñas no coinciden.",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Introduce tu correo electrónico.")
    .email("El formato del correo electrónico no es válido."),
  password: z
    .string()
    .min(1, "Introduce tu contraseña."),
  rememberMe: z.boolean().optional().default(true),
});

export const registerSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(2, "Introduce tu nombre.")
    .max(60, "El nombre es demasiado largo."),
  lastName: z
    .string()
    .trim()
    .min(2, "Introduce tus apellidos.")
    .max(80, "Los apellidos son demasiado largos."),
  firmName: z
    .string()
    .trim()
    .min(2, "Introduce el nombre del despacho.")
    .max(120, "El nombre del despacho es demasiado largo."),
  email: z
    .string()
    .trim()
    .min(1, "Introduce tu correo electrónico.")
    .email("El formato del correo electrónico no es válido."),
  password: strongPasswordSchema,
});

export const profileUpdateSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(2, "Introduce tu nombre.")
    .max(60, "El nombre es demasiado largo."),
  lastName: z
    .string()
    .trim()
    .min(1, "Introduce tus apellidos.")
    .max(80, "Los apellidos son demasiado largos."),
  firmName: z
    .string()
    .trim()
    .min(2, "Introduce el nombre del despacho.")
    .max(120, "El nombre del despacho es demasiado largo."),
  barNumber: z
    .string()
    .trim()
    .max(40, "El número de colegiado es demasiado largo.")
    .optional()
    .default(""),
  barAssociation: z
    .string()
    .trim()
    .max(120, "El nombre del colegio es demasiado largo.")
    .optional()
    .default(""),
  firmCity: z
    .string()
    .trim()
    .max(80, "El nombre de la ciudad es demasiado largo.")
    .optional()
    .default(""),
  autonomousCommunity: z
    .string()
    .trim()
    .max(40, "Comunidad autónoma no válida.")
    .optional()
    .default(""),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Introduce tu contraseña actual para confirmar el cambio."),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, "Confirma tu nueva contraseña."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Las nuevas contraseñas no coinciden.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "La nueva contraseña debe ser diferente de la actual.",
    path: ["newPassword"],
  });

export const callRequestSchema = z.object({
  firstName: z.string().trim().min(2, "Introduce tu nombre.").max(60),
  lastName: z.string().trim().min(2, "Introduce tus apellidos.").max(80),
  email: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido."),
  phone: z
    .string()
    .trim()
    .min(7, "Introduce un teléfono de contacto válido.")
    .max(25),
  firmName: z.string().trim().max(120).optional().default(""),
  preferredDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha válida."),
  preferredSlot: z.enum([
    "09:30 - 11:00",
    "11:00 - 13:00",
    "16:00 - 17:30",
    "17:30 - 19:00",
  ]),
  notes: z.string().trim().max(500).optional().default(""),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type CallRequestInput = z.infer<typeof callRequestSchema>;

export function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Correo o contraseña incorrectos. Verifica tus credenciales.";
  }
  if (lower.includes("email not confirmed")) {
    return "Debes confirmar tu correo electrónico antes de iniciar sesión.";
  }
  if (
    lower.includes("user already registered") ||
    lower.includes("already been registered")
  ) {
    return "Ya existe una cuenta registrada con este correo electrónico.";
  }
  if (
    lower.includes("email_address_invalid") ||
    (lower.includes("email address") && lower.includes("invalid")) ||
    lower.includes("unable to validate email address")
  ) {
    if (
      lower.includes("@example.") ||
      lower.includes("@test.") ||
      lower.includes("@localhost")
    ) {
      return "Supabase bloquea el registro público con dominios de ejemplo (como @example.com). Usa un correo con un dominio real o crea el usuario desde Supabase → Authentication.";
    }
    return "Supabase no acepta ese correo electrónico. Comprueba que tenga un dominio válido.";
  }
  if (
    lower.includes("error sending confirmation") ||
    lower.includes("sending confirmation") ||
    lower.includes("error sending recovery") ||
    lower.includes("smtp")
  ) {
    return "No se pudo enviar el correo desde Supabase (límite temporal de envío o configuración SMTP). Espera unos minutos o revisa el correo en Supabase.";
  }
  if (lower.includes("database error saving new user")) {
    return "Error en la base de datos al crear el perfil del usuario. Revisa que las migraciones de Supabase estén aplicadas correctamente.";
  }
  if (
    lower.includes("signups not allowed") ||
    lower.includes("signup is disabled")
  ) {
    return "El registro de nuevas cuentas está desactivado en la configuración de Supabase.";
  }
  if (lower.includes("provider is not enabled")) {
    return "El acceso con Google aún no está activado en el proyecto de Supabase.";
  }
  if (lower.includes("same password") || lower.includes("should be different")) {
    return "La nueva contraseña debe ser diferente de la anterior.";
  }
  if (
    lower.includes("otp_expired") ||
    lower.includes("token has expired") ||
    lower.includes("expired") ||
    lower.includes("invalid recovery")
  ) {
    return "El enlace de recuperación ha caducado o no es válido. Solicita uno nuevo.";
  }
  if (lower.includes("for security purposes") || lower.includes("rate limit")) {
    return "Demasiados intentos en poco tiempo. Espera unos segundos y vuelve a intentarlo.";
  }
  if (
    lower.includes("weak password") ||
    lower.includes("password should be at least")
  ) {
    return "La contraseña no cumple los requisitos mínimos de seguridad.";
  }
  return "No se pudo completar la autenticación. Inténtalo de nuevo.";
}
