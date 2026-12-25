import { describe, expect, it } from "vitest";
import {
  findConflicts,
  namesLikelyMatch,
  normalizeLegalEntityName,
  type ConflictClientRow,
  type ConflictMatterRow,
} from "@/lib/legal/conflicts";

const CLIENTS: ConflictClientRow[] = [
  {
    id: "cli-1",
    full_name: "Transportes Sur Ficticio, S.L.",
    tax_id: "B90123458",
    email: "legal@transportes-ficticio.test",
    phone: "954 000 111",
    status: "active",
  },
  {
    id: "cli-2",
    full_name: "Carlos Mendoza Ruiz",
    tax_id: "11111111H",
    email: "carlos.mendoza@ejemplo.test",
    phone: "600 111 222",
    status: "active",
  },
];

const MATTERS: ConflictMatterRow[] = [
  {
    id: "mat-1",
    client_id: "cli-1",
    reference_number: "2026/0011",
    title: "Reclamación de portes impagados",
    status: "en_tramite",
    opposing_party: "Logística Norte Ibérica S.A.",
    opposing_counsel: "Sofía Velasco Gómez",
  },
];

describe("motor de detección de conflicto de intereses", () => {
  it("normaliza sufijos societarios y tildes para comparar razones sociales", () => {
    expect(normalizeLegalEntityName("Transportes Sur Ficticio, S.L.")).toBe(
      "transportes sur ficticio"
    );
    expect(
      namesLikelyMatch("Logistica Norte Iberica", "Logística Norte Ibérica S.A.")
    ).toBe(true);
  });

  it("detecta conflicto alto cuando el candidato fue o es parte contraria en otro expediente", () => {
    const conflicts = findConflicts(
      { candidateName: "Logística Norte Ibérica" },
      CLIENTS,
      MATTERS
    );

    expect(conflicts.some((c) => c.severity === "high")).toBe(true);
    expect(conflicts[0]?.href).toBe("/app/expedientes/mat-1");
  });

  it("detecta conflicto alto cuando se intenta demandar a un cliente existente", () => {
    const conflicts = findConflicts(
      {
        candidateName: "Nueva Empresa Consultora S.L.",
        opposingParty: "Carlos Mendoza Ruiz",
      },
      CLIENTS,
      MATTERS
    );

    expect(conflicts.some((c) => c.severity === "high")).toBe(true);
    expect(conflicts.some((c) => c.href === "/app/clientes/cli-2")).toBe(true);
  });

  it("detecta duplicado exacto por DNI/CIF al dar de alta", () => {
    const conflicts = findConflicts(
      {
        candidateName: "Otro Nombre Distinto",
        candidateTaxId: "11111111-h",
      },
      CLIENTS,
      MATTERS
    );

    expect(conflicts.length).toBeGreaterThanOrEqual(1);
    expect(conflicts.some((c) => c.href === "/app/clientes/cli-2")).toBe(true);
  });

  it("no genera falsos positivos ante nombres sin relación", () => {
    const conflicts = findConflicts(
      {
        candidateName: "Elena Navarro Gil",
        candidateTaxId: "00000018H",
        opposingParty: "Construcciones Inventadas S.L.",
      },
      CLIENTS,
      MATTERS
    );

    expect(conflicts).toHaveLength(0);
  });
});
