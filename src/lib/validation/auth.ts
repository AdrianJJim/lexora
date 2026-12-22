import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Introduce tu correo electrónico.")
    .email("El formato del correo electrónico no es válido."),
  password: z
    .string()
    .min(6, "La contraseña debe tener al menos 6 caracteres."),
});

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Introduce tu nombre y apellidos.")
    .max(120, "El nombre es demasiado largo."),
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
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres.")
    .max(72, "La contraseña no puede superar los 72 caracteres."),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

export function mapAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Correo o contraseña incorrectos. Verifica tus datos o usa la cuenta demo.";
  }
  if (lower.includes("email not confirmed")) {
    return "Debes confirmar tu correo electrónico antes de iniciar sesión.";
  }
  if (lower.includes("user already registered")) {
    return "Ya existe una cuenta registrada con este correo electrónico.";
  }
  if (lower.includes("rate limit")) {
    return "Demasiados intentos en poco tiempo. Espera unos segundos y vuelve a intentarlo.";
  }
  return "No se pudo completar la autenticación. Inténtalo de nuevo.";
}
