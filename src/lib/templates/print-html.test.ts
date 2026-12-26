import { describe, expect, it } from "vitest";
import { sanitizePdfTitle } from "./print-html";

describe("print-html helpers", () => {
  it("limpia extensiones de archivo y caracteres no válidos para nombre de PDF", () => {
    expect(sanitizePdfTitle("Ejemplo 1 — 2026/0032.docx")).toBe(
      "Ejemplo 1 — 2026-0032"
    );
    expect(sanitizePdfTitle("Demanda_Monitorio.DOC")).toBe("Demanda_Monitorio");
    expect(sanitizePdfTitle("  Escrito: recurso*final?.pdf  ")).toBe(
      "Escrito- recurso-final-"
    );
  });

  it("usa un título por defecto cuando la entrada queda vacía", () => {
    expect(sanitizePdfTitle("")).toBe("documento-membrete");
    expect(sanitizePdfTitle("   .docx ")).toBe("documento-membrete");
  });
});
