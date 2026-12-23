import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mapAiError } from "./gemini";
import {
  executeLexoraTool,
  LEXORA_TOOL_DECLARATIONS,
  LEXORA_TOOL_LABELS,
} from "./tools";

describe("mapAiError", () => {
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
});

describe("herramientas del Asistente IA de Lexora", () => {
  it("declara las 8 herramientas con etiqueta legible en español", () => {
    const names = LEXORA_TOOL_DECLARATIONS.map((d) => d.name);
    expect(names).toEqual([
      "listar_clientes",
      "listar_expedientes",
      "obtener_expediente",
      "buscar_en_documentos",
      "listar_plazos",
      "calcular_plazo_lec",
      "anotar_actuacion",
      "crear_plazo_o_tarea",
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
  });
});
