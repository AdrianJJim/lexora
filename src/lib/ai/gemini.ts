import { GoogleGenAI } from "@google/genai";

export const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

export function isAiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY_MISSING");
  }
  return new GoogleGenAI({ apiKey });
}

export function mapAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  if (raw === "GEMINI_API_KEY_MISSING" || lower.includes("api key")) {
    return "La clave GEMINI_API_KEY no está configurada o no es válida en este entorno.";
  }
  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit")
  ) {
    return "Se ha alcanzado temporalmente el límite de peticiones de la API de IA. Espera unos segundos e inténtalo de nuevo.";
  }
  if (lower.includes("404") || lower.includes("not found")) {
    return "El modelo de IA configurado no está disponible en este momento.";
  }
  if (lower.includes("safety") || lower.includes("blocked")) {
    return "La respuesta fue bloqueada por los filtros de seguridad del proveedor de IA.";
  }
  if (lower.includes("timeout") || lower.includes("abort")) {
    return "La consulta a la IA tardó demasiado tiempo. Inténtalo con una pregunta más concreta.";
  }

  return "No se pudo completar la consulta con la IA. Inténtalo de nuevo en unos segundos.";
}
