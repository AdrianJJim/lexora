import { describe, expect, it } from "vitest";
import {
  buildPortalInvoicesAndProvisions,
  generateSimplePdfBuffer,
  PORTAL_ASSISTANT_DISCLAIMER,
  PORTAL_ASSISTANT_STARTERS,
} from "./portal-tools";
import type { Matter, MatterFinanceEntry } from "@/types/database";

describe("Portal del cliente — Facturas y provisiones", () => {
  const sampleMatters: Pick<
    Matter,
    "id" | "reference_number" | "title" | "fee_type" | "fee_amount"
  >[] = [
    {
      id: "m-1",
      reference_number: "2026/0011",
      title: "Desahucio por impago",
      fee_type: "horas",
      fee_amount: 120,
    },
  ];

  const entries: MatterFinanceEntry[] = [
    // Borrador: NO debe salir nunca en el portal
    {
      id: "e-draft",
      user_id: "u-1",
      matter_id: "m-1",
      activity_id: null,
      entry_type: "tiempo",
      concept: "Borrador sin emitir",
      entry_date: "2026-05-01",
      minutes: 60,
      hourly_rate: 120,
      amount: 120,
      billable: true,
      billed: true,
      invoice_ref: "BORR-2026-001",
      portal_status: "borrador",
      created_at: "2026-05-01T10:00:00Z",
    },
    // Factura emitida con 2 conceptos agrupados bajo la misma referencia
    {
      id: "e-fac-1",
      user_id: "u-1",
      matter_id: "m-1",
      activity_id: null,
      entry_type: "tiempo",
      concept: "Redacción de demanda",
      entry_date: "2026-05-10",
      minutes: 120,
      hourly_rate: 100,
      amount: 200,
      billable: true,
      billed: true,
      invoice_ref: "FAC-2026-0042",
      portal_status: "emitida",
      created_at: "2026-05-10T10:00:00Z",
    },
    {
      id: "e-fac-2",
      user_id: "u-1",
      matter_id: "m-1",
      activity_id: null,
      entry_type: "gasto",
      concept: "Burofax certificado",
      entry_date: "2026-05-11",
      minutes: 0,
      hourly_rate: 0,
      amount: 50,
      billable: true,
      billed: true,
      invoice_ref: "FAC-2026-0042",
      portal_status: "emitida",
      created_at: "2026-05-11T10:00:00Z",
    },
    // Provisión de fondos cobrada
    {
      id: "e-prov-1",
      user_id: "u-1",
      matter_id: "m-1",
      activity_id: null,
      entry_type: "provision",
      concept: "Provisión inicial",
      entry_date: "2026-05-05",
      minutes: 0,
      hourly_rate: 0,
      amount: 500,
      billable: false,
      billed: true,
      invoice_ref: "PROV-2026-01",
      portal_status: "cobrada",
      created_at: "2026-05-05T10:00:00Z",
    },
  ];

  it("excluye borradores y agrupa facturas emitidas/cobradas y provisiones correctamente", () => {
    const result = buildPortalInvoicesAndProvisions(entries, sampleMatters);
    expect(result).toHaveLength(2);
    expect(result.some((r) => r.reference === "BORR-2026-001")).toBe(false);

    const factura = result.find((r) => r.kind === "factura");
    expect(factura).toBeDefined();
    expect(factura?.reference).toBe("FAC-2026-0042");
    expect(factura?.subtotalEur).toBe(250);
    expect(factura?.ivaEur).toBe(52.5);
    expect(factura?.totalEur).toBe(302.5);
    expect(factura?.items).toHaveLength(2);
    expect(factura?.status).toBe("emitida");

    const prov = result.find((r) => r.kind === "provision");
    expect(prov).toBeDefined();
    expect(prov?.reference).toBe("PROV-2026-01");
    expect(prov?.totalEur).toBe(500);
    expect(prov?.ivaEur).toBe(0);
    expect(prov?.status).toBe("cobrada");
  });

  it("genera un documento PDF 1.4 válido y descargable", () => {
    const buf = generateSimplePdfBuffer({
      title: "FACTURA FAC-2026-0042",
      subtitle: "Despacho Jurídico · Portal del Cliente",
      lines: [
        "Cliente: Elena Prieto",
        "## DETALLE DE CONCEPTOS",
        "- Redacción de demanda: 200,00 €",
        "TOTAL FACTURA: 302,50 €",
      ],
    });
    const text = buf.toString("utf8");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text.endsWith("%%EOF")).toBe(true);
    expect(text).toContain("FACTURA FAC-2026-0042");
    expect(text).toContain("EUR");
  });

  it("incluye las 4 preguntas preparadas exactas y el aviso del asistente IA", () => {
    expect(PORTAL_ASSISTANT_STARTERS).toEqual([
      "¿Cómo va mi asunto?",
      "¿Tengo alguna cita próxima?",
      "¿Tengo facturas o provisiones pendientes?",
      "Quiero dejarle un mensaje a mi abogado",
    ]);
    expect(PORTAL_ASSISTANT_DISCLAIMER).toBe(
      "La IA puede equivocarse: revisa plazos y datos antes de actuar"
    );
  });
});
