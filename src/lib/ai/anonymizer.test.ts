import { describe, expect, it } from "vitest";
import { createPiiSession } from "@/lib/ai/anonymizer";

describe("escudo de secreto profesional (pseudonimización PII)", () => {
  it("sustituye entidades conocidas, NIF, email, teléfono e IBAN y los rehidrata fielmente", () => {
    const pii = createPiiSession([
      { role: "CLIENTE", value: "Carlos Mendoza Ruiz" },
      { role: "CONTRARIO", value: "Logística Norte Ibérica S.L." },
    ]);

    const rawText = [
      "El cliente Carlos Mendoza Ruiz (DNI 11111111H, tel. 600 111 222, correo carlos@ejemplo.test)",
      "reclama frente a Logística Norte Ibérica S.L. el abono en la cuenta ES12 0000 0000 0000 0000 0099.",
    ].join(" ");

    const masked = pii.anonymize(rawText);
    expect(masked).not.toContain("Carlos Mendoza Ruiz");
    expect(masked).not.toContain("Logística Norte Ibérica S.L.");
    expect(masked).not.toContain("11111111H");
    expect(masked).not.toContain("600 111 222");
    expect(masked).not.toContain("carlos@ejemplo.test");
    expect(masked).not.toContain("ES12 0000 0000 0000 0000 0099");

    const rep = pii.report();
    expect(rep.enabled).toBe(true);
    expect(rep.mode).toBe("pseudonymized");
    expect(rep.protectedCount).toBeGreaterThanOrEqual(6);

    const restored = pii.rehydrate(masked);
    expect(restored).toBe(rawText);
  });

  it("no corrompe un NIG judicial de 19 dígitos tratándolo como teléfono", () => {
    const pii = createPiiSession([]);
    const input =
      "Procedimiento con NIG 4109142120260004182 y teléfono de contacto 954 000 111.";

    const masked = pii.anonymize(input);
    expect(masked).toContain("4109142120260004182");
    expect(masked).not.toContain("954 000 111");
    expect(pii.rehydrate(masked)).toBe(input);
  });

  it("rehidrata estructuras JSON anidadas mediante rehydrateDeep", () => {
    const pii = createPiiSession([{ role: "ABOGADO", value: "Elena Navarro Gil" }]);
    const input = "Firmado por Elena Navarro Gil, email elena@ejemplo.test.";
    const masked = pii.anonymize(input);

    const restoredObj = pii.rehydrateDeep({
      summary: masked,
      items: [masked],
    }) as { summary: string; items: string[] };

    expect(restoredObj.summary).toBe(input);
    expect(restoredObj.items[0]).toBe(input);
  });
});
