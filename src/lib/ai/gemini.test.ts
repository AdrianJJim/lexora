import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleGenAI, Model } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateContentWithFallback,
  isRetryableModelError,
  mapAiError,
  rankDiscoveredModels,
  resetCachedGeminiModel,
} from "./gemini";
import {
  executeLexoraTool,
  LEXORA_TOOL_DECLARATIONS,
  LEXORA_TOOL_LABELS,
} from "./tools";

describe("mapAiError y resiliencia de modelos Gemini", () => {
  beforeEach(() => {
    resetCachedGeminiModel();
  });

  it("traduce falta de API key a mensaje claro en español", () => {
    expect(mapAiError(new Error("GEMINI_API_KEY_MISSING"))).toContain(
      "GEMINI_API_KEY"
    );
  });

  it("traduce errores de cuota 429 / RESOURCE_EXHAUSTED", () => {
    expect(mapAiError(new Error("429 RESOURCE_EXHAUSTED"))).toContain(
      "límite de peticiones"
    );
  });

  it("traduce modelo no encontrado 404", () => {
    expect(mapAiError(new Error("404 Model not found"))).toContain(
      "no está disponible"
    );
  });

  it("traduce bloqueos de seguridad y timeouts", () => {
    expect(mapAiError(new Error("Response blocked by safety filters"))).toContain(
      "filtros de seguridad"
    );
    expect(mapAiError(new Error("Request timeout"))).toContain(
      "tardó demasiado"
    );
  });

  it("devuelve un mensaje genérico seguro ante errores desconocidos", () => {
    expect(mapAiError(new Error("unexpected internal trace"))).toBe(
      "No se pudo completar la consulta con la IA. Inténtalo de nuevo en unos segundos."
    );
  });

  it("identifica correctamente errores recuperables de modelo", () => {
    expect(isRetryableModelError(new Error("404 NOT_FOUND"))).toBe(true);
    expect(
      isRetryableModelError(new Error("models/gemini-2.5-flash is no longer available"))
    ).toBe(true);
    expect(
      isRetryableModelError(new Error("429 Quota exceeded, limit: 0"))
    ).toBe(true);
    expect(isRetryableModelError(new Error("API_KEY_INVALID"))).toBe(false);
  });

  it("ordena los modelos descubiertos priorizando Flash más reciente y excluyendo modelos no textuales", () => {
    const models: Model[] = [
      { name: "models/text-embedding-004", supportedActions: ["embedContent"] },
      { name: "models/gemini-2.5-pro", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.5-flash-lite", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.8-flash", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.1-flash-image", supportedActions: ["generateContent"] },
      { name: "models/gemini-3.9-flash-preview", supportedActions: ["generateContent"] },
    ];

    const ranked = rankDiscoveredModels(models);
    expect(ranked).not.toContain("text-embedding-004");
    expect(ranked).not.toContain("gemini-3.1-flash-image");
    expect(ranked[0]).toBe("gemini-3.8-flash");
    expect(ranked[1]).toBe("gemini-3.5-flash-lite");
    expect(ranked[ranked.length - 1]).toBe("gemini-2.5-pro");
  });

  it("hace fallback automático y descubrimiento dinámico con models.list() cuando los modelos por defecto dan 404", async () => {
    const generateContent = vi.fn(async ({ model }: { model: string }) => {
      if (model === "gemini-4.0-flash") {
        return { text: "OK desde modelo descubierto" };
      }
      throw new Error(`404 models/${model} is not found`);
    });

    const list = vi.fn(async () => ({
      async *[Symbol.asyncIterator]() {
        yield {
          name: "models/gemini-2.5-flash-live",
          supportedActions: ["generateContent"],
        };
        yield {
          name: "models/gemini-4.0-flash",
          supportedActions: ["generateContent"],
        };
      },
    }));

    const fakeAi = {
      models: { generateContent, list },
    } as unknown as GoogleGenAI;

    const { response, model } = await generateContentWithFallback(fakeAi, {
      contents: [{ role: "user", parts: [{ text: "Hola" }] }],
    });

    expect(model).toBe("gemini-4.0-flash");
    expect(response.text).toBe("OK desde modelo descubierto");
    expect(list).toHaveBeenCalledTimes(1);
  });
});

describe("herramientas del Asistente IA de Lexora", () => {
  it("declara las 30 herramientas con etiqueta legible en español", () => {
    const names = LEXORA_TOOL_DECLARATIONS.map((d) => d.name);
    expect(names).toEqual([
      "listar_clientes",
      "listar_expedientes",
      "obtener_expediente",
      "abrir_ficha",
      "buscar_en_documentos",
      "listar_plazos",
      "calcular_plazo_lec",
      "consultar_catalogo_plazos",
      "marcar_plazo_cumplido",
      "gestionar_festivos",
      "anotar_actuacion",
      "crear_plazo_o_tarea",
      "crear_cliente",
      "crear_expediente",
      "actualizar_cliente",
      "comprobar_conflicto_intereses",
      "gestionar_contactos",
      "mensajes_cliente",
      "gestionar_partes_expediente",
      "pasar_instancia_expediente",
      "leer_documento",
      "organizar_carpetas_expediente",
      "listar_plantillas",
      "leer_plantilla",
      "crear_plantilla",
      "generar_escrito_expediente",
      "gestionar_portal_cliente",
      "compartir_en_portal",
      "consultar_salud_expedientes",
      "consultar_revisiones_escritos",
    ]);

    for (const name of names) {
      expect(name && LEXORA_TOOL_LABELS[name]).toBeTruthy();
    }
  });

  it("ejecuta calcular_plazo_lec de forma determinista sin depender de la BD", async () => {
    const dummySupabase = {} as SupabaseClient;
    const { result, trace } = await executeLexoraTool(
      "calcular_plazo_lec",
      {
        notification_date: "2026-07-30",
        amount: 5,
        unit: "habiles",
        urgent_august_enabled: false,
      },
      {
        supabase: dummySupabase,
        userId: "user-test",
        emailVerified: true,
      }
    );

    expect(trace.ok).toBe(true);
    expect(result.due_date).toBe("2026-09-04");
    expect(result.grace_date).toBe("2026-09-07");
  });

  it("consulta el catálogo de 94 plazos típicos con cita del BOE", async () => {
    const dummySupabase = {} as SupabaseClient;
    const { result, trace } = await executeLexoraTool(
      "consultar_catalogo_plazos",
      { query: "recurso de apelación" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: true }
    );

    expect(trace.ok).toBe(true);
    expect(result.total_catalog_size).toBe(94);
    expect(Number(result.matches_count)).toBeGreaterThan(0);
  });

  it("bloquea acciones de escritura cuando el correo no está verificado", async () => {
    const dummySupabase = {} as SupabaseClient;

    const actRes = await executeLexoraTool(
      "anotar_actuacion",
      { reference_number: "2026/0001", title: "Llamada con cliente" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: false }
    );
    expect(actRes.trace.ok).toBe(false);
    expect(String(actRes.result.error)).toContain("verificado");

    const dlRes = await executeLexoraTool(
      "crear_plazo_o_tarea",
      { title: "Revisar escrito", due_date: "2026-10-15" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: false }
    );
    expect(dlRes.trace.ok).toBe(false);
    expect(String(dlRes.result.error)).toContain("verificado");

    const matRes = await executeLexoraTool(
      "crear_expediente",
      { title: "Nuevo asunto", client_name: "Cliente prueba" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: false }
    );
    expect(matRes.trace.ok).toBe(false);
    expect(String(matRes.result.error)).toContain("verificado");
  });

  it("crear_cliente exige Nombre y DNI/CIF/NIE real y rechaza duplicados", async () => {
    const dummySupabase = {} as SupabaseClient;

    // 1. Sin DNI/CIF/NIE
    const missingTax = await executeLexoraTool(
      "crear_cliente",
      { full_name: "Carlos Gómez", tax_id: "" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: true }
    );
    expect(missingTax.trace.ok).toBe(false);
    expect(String(missingTax.result.error)).toContain("DNI");

    // 2. Letra de control falsa
    const badTax = await executeLexoraTool(
      "crear_cliente",
      { full_name: "Carlos Gómez", tax_id: "12345678A" },
      { supabase: dummySupabase, userId: "user-test", emailVerified: true }
    );
    expect(badTax.trace.ok).toBe(false);
    expect(String(badTax.result.error)).toContain("control");

    // 3. DNI válido ya registrado (duplicado)
    const dupSupabase = {
      from: () => ({
        select: () => ({
          eq: () => ({
            ilike: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "existing-client-id",
                  full_name: "Cliente Existente",
                  tax_id: "12345678Z",
                },
              }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const dupRes = await executeLexoraTool(
      "crear_cliente",
      { full_name: "Carlos Gómez", tax_id: "12345678z" },
      { supabase: dupSupabase, userId: "user-test", emailVerified: true }
    );
    expect(dupRes.trace.ok).toBe(false);
    expect(String(dupRes.result.error)).toContain("Ya existe un cliente");
    expect(String(dupRes.result.error)).toContain("12345678Z");
  });
});
