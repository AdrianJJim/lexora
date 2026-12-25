import { describe, expect, it } from "vitest";
import {
  checkConflictOfInterest,
  namesMatchForConflict,
  normalizeConflictName,
  type ConflictSourceClient,
  type ConflictSourceContact,
  type ConflictSourceMatter,
} from "@/lib/legal/conflicts";

const CLIENTS: ConflictSourceClient[] = [
  {
    id: "c-1",
    full_name: "Inmobiliaria Triana Norte S.L.",
    tax_id: "B90114588",
    status: "active",
    city: "Sevilla",
  },
];

const MATTERS: ConflictSourceMatter[] = [
  {
    id: "m-11",
    client_id: "c-1",
    reference_number: "2026/0011",
    title: "Desahucio local comercial",
    status: "en_tramite",
    opposing_party: "Hostelería Sol del Sur S.L.",
    opposing_counsel: "D. Roberto Castillo Vega",
  },
];

const CONTACTS: ConflictSourceContact[] = [
  {
    id: "ct-1",
    full_name: "Carmen Ortiz Luna",
    contact_type: "procurador",
    organization: "Procuraduría Ortiz",
    tax_id: "28741039V",
  },
  {
    id: "ct-2",
    full_name: "Hostelería Sol del Sur S.L.",
    contact_type: "parte_contraria",
    organization: "Arrendataria",
    tax_id: "B91420380",
  },
];

describe("comprobación manual de conflicto de intereses en 3 columnas", () => {
  it("normaliza sufijos societarios y tratamientos antes de comparar", () => {
    expect(normalizeConflictName("D. Roberto Castillo Vega")).toBe(
      "roberto castillo vega"
    );
    expect(
      namesMatchForConflict("Hosteleria Sol del Sur", "Hostelería Sol del Sur S.L.")
    ).toBe(true);
  });

  it("clasifica como ALTO cuando figura como parte contraria en expediente o contacto", () => {
    const res = checkConflictOfInterest(
      { query: "Hosteleria Sol del Sur" },
      CLIENTS,
      MATTERS,
      CONTACTS
    );
    expect(res.level).toBe("ALTO");
    expect(res.asOpposing).toHaveLength(1);
    expect(res.asOpposing[0]?.reference_number).toBe("2026/0011");
    expect(res.inContacts).toHaveLength(1);
  });

  it("clasifica como REVISAR cuando ya es cliente o contacto colaborador", () => {
    const byClient = checkConflictOfInterest(
      { taxId: "B90114588" },
      CLIENTS,
      MATTERS,
      CONTACTS
    );
    expect(byClient.level).toBe("REVISAR");
    expect(byClient.asClient).toHaveLength(1);

    const byProcurador = checkConflictOfInterest(
      { query: "Carmen Ortiz Luna" },
      CLIENTS,
      MATTERS,
      CONTACTS
    );
    expect(byProcurador.level).toBe("REVISAR");
    expect(byProcurador.inContacts).toHaveLength(1);
  });

  it("clasifica como SIN_COINCIDENCIAS cuando no aparece en ninguna columna", () => {
    const res = checkConflictOfInterest(
      { query: "Sociedad Inexistente Ficticia" },
      CLIENTS,
      MATTERS,
      CONTACTS
    );
    expect(res.level).toBe("SIN_COINCIDENCIAS");
    expect(res.asClient).toHaveLength(0);
    expect(res.asOpposing).toHaveLength(0);
    expect(res.inContacts).toHaveLength(0);
  });
});
