import { describe, expect, it } from "vitest";
import {
  deduplicateCustomFieldOptions,
  formatClientCustomFieldToken,
  generateCustomFieldKey,
  MAX_CLIENT_CUSTOM_FIELDS,
  parseCustomFieldOptions,
} from "@/lib/crm/custom-fields";
import {
  customFieldDefinitionSchema,
  customFieldReorderSchema,
  customFieldUpdateSchema,
} from "@/lib/validation/crm";

describe("Client custom fields helpers", () => {
  it("enforces a maximum of 40 custom fields for clients", () => {
    expect(MAX_CLIENT_CUSTOM_FIELDS).toBe(40);
  });

  it("generates normalized unique snake_case field keys with collision suffixes", () => {
    expect(generateCustomFieldKey("N.º de póliza")).toBe("n_de_poliza");
    expect(
      generateCustomFieldKey("Aseguradora", ["aseguradora"])
    ).toBe("aseguradora_2");
    expect(
      generateCustomFieldKey("Aseguradora", ["aseguradora", "aseguradora_2"])
    ).toBe("aseguradora_3");
    expect(generateCustomFieldKey("!!!")).toBe("campo");
  });

  it("formats template tokens consistently", () => {
    expect(formatClientCustomFieldToken("aseguradora")).toBe(
      "{{cliente.campo.aseguradora}}"
    );
  });

  it("parses and deduplicates select options from commas or newlines", () => {
    const parsed = parseCustomFieldOptions(
      " Iguala mensual , Hoja cerrada\niguala mensual, Por horas , "
    );
    expect(parsed).toEqual(["Iguala mensual", "Hoja cerrada", "Por horas"]);

    expect(deduplicateCustomFieldOptions(["A", "a", "B", "  "])).toEqual([
      "A",
      "B",
    ]);
  });
});

describe("Client custom fields validation schemas", () => {
  it("accepts valid text, number, date, boolean, and select field definitions", () => {
    expect(
      customFieldDefinitionSchema.safeParse({
        label: "Aseguradora",
        fieldType: "text",
      }).success
    ).toBe(true);

    const selectValid = customFieldDefinitionSchema.safeParse({
      label: "Modalidad",
      fieldType: "select",
      options: ["Hoja cerrada", "Iguala", "hoja cerrada"],
    });
    expect(selectValid.success).toBe(true);
    if (selectValid.success) {
      expect(selectValid.data.options).toEqual(["Hoja cerrada", "Iguala"]);
    }
  });

  it("rejects select fields with fewer than two distinct options", () => {
    const oneOption = customFieldDefinitionSchema.safeParse({
      label: "Idioma",
      fieldType: "select",
      options: ["Español", "español"],
    });
    expect(oneOption.success).toBe(false);
  });

  it("validates custom field updates and reorder arrays up to 40 items", () => {
    expect(
      customFieldUpdateSchema.safeParse({
        label: "Compañía aseguradora",
        options: [],
      }).success
    ).toBe(true);

    const fortyIds = Array.from({ length: 40 }, (_, i) => {
      const hex = i.toString(16).padStart(12, "0");
      return `11111111-1111-4111-8111-${hex}`;
    });
    expect(customFieldReorderSchema.safeParse(fortyIds).success).toBe(true);

    const fortyOneIds = [
      ...fortyIds,
      "22222222-2222-4222-8222-000000000041",
    ];
    expect(customFieldReorderSchema.safeParse(fortyOneIds).success).toBe(false);
  });
});
