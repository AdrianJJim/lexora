import { describe, expect, it } from "vitest";
import { clientSchema, matterActivitySchema, matterSchema } from "./crm";
import { isValidSpanishTaxId } from "./spanish-tax-id";
import {
  buildTextSnippet,
  formatBytes,
  normalizePhone,
  normalizeSearchText,
} from "@/lib/crm/constants";

describe("CRM validation schemas", () => {
  it("validates a complete client record with valid Spanish CIF and allows empty optional email", () => {
    const valid = clientSchema.safeParse({
      fullName: "Construcciones Sur S.L.",
      clientType: "company",
      taxId: "B41234568",
      email: "",
      phone: "600 112 233",
      status: "active",
      rgpdConsent: true,
    });
    expect(valid.success).toBe(true);

    const validDni = clientSchema.safeParse({
      fullName: "Ana López",
      taxId: "12345678z",
    });
    expect(validDni.success).toBe(true);
    if (validDni.success) {
      expect(validDni.data.taxId).toBe("12345678Z");
    }

    const invalidTaxId = clientSchema.safeParse({
      fullName: "Ana López",
      taxId: "12345678A",
    });
    expect(invalidTaxId.success).toBe(false);

    const missingTaxId = clientSchema.safeParse({
      fullName: "Ana López",
      taxId: "",
    });
    expect(missingTaxId.success).toBe(false);

    const invalidEmail = clientSchema.safeParse({
      fullName: "Ana López",
      taxId: "12345678Z",
      email: "correo-invalido",
    });
    expect(invalidEmail.success).toBe(false);
  });

  it("validates a matter with quick newClientName + valid newClientTaxId or existing clientId", () => {
    const valid = matterSchema.safeParse({
      newClientName: "Carlos Navarro",
      newClientTaxId: "12345678Z",
      title: "Reclamación de cantidad arrendamiento",
      jurisdiction: "civil",
      status: "en_tramite",
      court: "Juzgado de 1ª Instancia nº 4 de Sevilla",
    });
    expect(valid.success).toBe(true);

    const missingNewClientTaxId = matterSchema.safeParse({
      newClientName: "Carlos Navarro",
      title: "Reclamación sin NIF",
    });
    expect(missingNewClientTaxId.success).toBe(false);
  });

  it("validates a matter activity entry", () => {
    const valid = matterActivitySchema.safeParse({
      matterId: "11111111-1111-4111-8111-111111111111",
      activityType: "llamada",
      title: "Llamada con el cliente sobre prueba testifical",
      body: "Confirma que los dos testigos acudirán a la vista.",
    });
    expect(valid.success).toBe(true);
  });

  it("validates all 15 extended demo Spanish DNI, NIE, and CIF identifiers", () => {
    const extraSeedTaxIds = [
      "45821309L",
      "52619043B",
      "31740825C",
      "29483610W",
      "74195208Z",
      "48306194F",
      "X4182930N",
      "Y2750418T",
      "B29410636",
      "B41735200",
      "A28541092",
      "H41608324",
      "B14820575",
      "F41309261",
      "B21504832",
    ];
    expect(new Set(extraSeedTaxIds).size).toBe(15);
    for (const id of extraSeedTaxIds) {
      expect(isValidSpanishTaxId(id), `Invalid tax ID: ${id}`).toBe(true);
    }
  });
});

describe("CRM text & search helpers", () => {
  it("normalizes accents and phone formatting for tolerant search", () => {
    expect(normalizeSearchText("Martín Gómez")).toBe("martin gomez");
    expect(normalizePhone("+34 612-345-678")).toBe("34612345678");
  });

  it("formats file sizes cleanly", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("builds a centered snippet around search matches", () => {
    const text =
      "En Sevilla a doce de enero. El Juzgado de Primera Instancia acuerda requerir a la parte demandada en plazo de veinte días hábiles para contestar la demanda.";
    const snippet = buildTextSnippet(text, "veinte dias habiles", 80);
    expect(normalizeSearchText(snippet)).toContain("veinte dias habiles");
  });
});
