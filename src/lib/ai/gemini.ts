import {
  GoogleGenAI,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Model,
} from "@google/genai";

export const PREFERRED_GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

export const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || PREFERRED_GEMINI_MODELS[0];

let cachedWorkingModel: string | null = null;

export function resetCachedGeminiModel() {
  cachedWorkingModel = null;
}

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

export function isRetryableModelError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  return (
    lower.includes("404") ||
    lower.includes("not_found") ||
    lower.includes("not found") ||
    lower.includes("no longer available") ||
    lower.includes("not supported for generatecontent") ||
    lower.includes("deprecated") ||
    lower.includes("limit: 0")
  );
}

const EXCLUDED_MODEL_PATTERN =
  /embedding|imagen|veo|(?:^|-)tts(?:-|$)|audio|image|robotics|computer-use|aqa|bisection|(?:^|-)live(?:-|$)|gemma|learnlm|nano/i;

export function rankDiscoveredModels(models: Model[]): string[] {
  const scored: Array<{ id: string; score: number }> = [];

  for (const model of models) {
    const rawName = (model.name ?? "").replace(/^models\//, "").trim();
    if (!rawName || !rawName.startsWith("gemini-")) continue;
    if (EXCLUDED_MODEL_PATTERN.test(rawName)) continue;

    if (
      Array.isArray(model.supportedActions) &&
      model.supportedActions.length > 0 &&
      !model.supportedActions.includes("generateContent")
    ) {
      continue;
    }

    let score = 0;
    if (rawName.includes("flash")) score += 50;
    if (rawName.includes("pro")) score += 20;

    // Extraer versión principal/secundaria (ej. 3.8 -> 38, 2.5 -> 25)
    const verMatch = /gemini-(\d+)(?:\.(\d+))?/.exec(rawName);
    if (verMatch) {
      const major = Number(verMatch[1] ?? 0);
      const minor = Number(verMatch[2] ?? 0);
      score += major * 10 + minor;
    }

    // Preferir modelos GA estables sobre preview/exp
    if (rawName.includes("preview") || rawName.includes("exp")) {
      score -= 8;
    }

    scored.push({ id: rawName, score });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.id);
}

async function discoverGenerateContentModels(
  ai: GoogleGenAI
): Promise<string[]> {
  try {
    const pager = await ai.models.list();
    const collected: Model[] = [];
    for await (const model of pager) {
      collected.push(model);
      if (collected.length >= 100) break;
    }
    return rankDiscoveredModels(collected);
  } catch {
    return [];
  }
}

export async function generateContentWithFallback(
  ai: GoogleGenAI,
  request: Omit<GenerateContentParameters, "model">
): Promise<{ response: GenerateContentResponse; model: string }> {
  const candidates: string[] = [];
  const pushUnique = (id: string | null | undefined) => {
    const clean = id?.trim();
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  pushUnique(cachedWorkingModel);
  pushUnique(process.env.GEMINI_MODEL);
  for (const m of PREFERRED_GEMINI_MODELS) {
    pushUnique(m);
  }

  const tried = new Set<string>();
  let lastError: unknown = null;

  for (const model of candidates) {
    tried.add(model);
    try {
      const response = await ai.models.generateContent({
        ...request,
        model,
      });
      cachedWorkingModel = model;
      return { response, model };
    } catch (err) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        throw err;
      }
      if (cachedWorkingModel === model) {
        cachedWorkingModel = null;
      }
    }
  }

  // Último recurso: preguntar a la API qué modelos activos tiene esta API key
  const discovered = await discoverGenerateContentModels(ai);
  let extraTries = 0;

  for (const model of discovered) {
    if (tried.has(model)) continue;
    tried.add(model);
    extraTries++;
    try {
      const response = await ai.models.generateContent({
        ...request,
        model,
      });
      cachedWorkingModel = model;
      return { response, model };
    } catch (err) {
      lastError = err;
      if (!isRetryableModelError(err)) {
        throw err;
      }
    }
    if (extraTries >= 4) break;
  }

  throw lastError ?? new Error("404 No compatible Gemini model available");
}

export function mapAiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const lower = raw.toLowerCase();

  if (
    raw === "GEMINI_API_KEY_MISSING" ||
    lower.includes("api key") ||
    lower.includes("api_key_invalid")
  ) {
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
  if (lower.includes("404") || lower.includes("not found") || lower.includes("not_found")) {
    return "El modelo de IA configurado no está disponible para esta clave de API. Comprueba los modelos activos en Google AI Studio o define GEMINI_MODEL.";
  }
  if (lower.includes("safety") || lower.includes("blocked")) {
    return "La respuesta fue bloqueada por los filtros de seguridad del proveedor de IA.";
  }
  if (lower.includes("timeout") || lower.includes("abort")) {
    return "La consulta a la IA tardó demasiado tiempo. Inténtalo con una pregunta más concreta.";
  }

  return "No se pudo completar la consulta con la IA. Inténtalo de nuevo en unos segundos.";
}
