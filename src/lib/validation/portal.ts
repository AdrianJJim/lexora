import { z } from "zod";
import { strongPasswordSchema } from "@/lib/validation/auth";

const INVITE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function normalizeInviteCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

export function formatInviteCodeDisplay(raw: string): string {
  const clean = normalizeInviteCode(raw);
  if (clean.length === 10 && clean.startsWith("LX")) {
    return `LX-${clean.slice(2, 6)}-${clean.slice(6, 10)}`;
  }
  if (clean.length === 8) {
    return `LX-${clean.slice(0, 4)}-${clean.slice(4, 8)}`;
  }
  return raw.trim().toUpperCase();
}

export function generateInviteCode(): string {
  const chars: string[] = [];
  const randomBytes = new Uint32Array(8);
  crypto.getRandomValues(randomBytes);
  for (let i = 0; i < 8; i++) {
    chars.push(INVITE_ALPHABET[randomBytes[i] % INVITE_ALPHABET.length]);
  }
  return `LX-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}`;
}

export const clientInviteRegisterSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .transform((val) => normalizeInviteCode(val))
    .refine(
      (val) => val.length >= 6 && val.length <= 24,
      "Introduce el código de invitación completo que te facilitó tu despacho."
    ),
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
  email: z
    .string()
    .trim()
    .min(1, "Introduce tu correo electrónico.")
    .email("El formato del correo electrónico no es válido."),
  password: strongPasswordSchema,
});

export type ClientInviteRegisterInput = z.infer<
  typeof clientInviteRegisterSchema
>;

export function mapInviteReasonMessage(reason?: string): string {
  switch (reason) {
    case "already_used":
      return "Este código de invitación ya fue activado. Entra desde «Ya tengo cuenta» con tu correo, contraseña o Google.";
    case "already_linked_other":
      return "Tu cuenta ya está vinculada a otro portal de cliente.";
    case "lawyer_account":
      return "Esta cuenta pertenece a un despacho de abogados. Inicia sesión desde la pestaña «Abogado».";
    case "expired":
      return "Este código de invitación ha caducado. Pide a tu abogado un código nuevo.";
    case "disabled":
      return "El acceso al portal está desactivado temporalmente por tu despacho.";
    case "missing":
      return "Introduce el código de invitación completo (ejemplo: LX-XXXX-XXXX).";
    default:
      return "El código de invitación no es válido o no corresponde a ningún cliente activo.";
  }
}
