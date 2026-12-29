import { describe, expect, it } from "vitest";
import {
  computeEntryEffectiveAmount,
  DEFAULT_HOURLY_RATE_EUR,
  detectMatterCleanupAndDuplicates,
  generateEngagementLetter,
  generateProceduralTemplate,
  summarizeMatterEconomy,
} from "@/lib/legal/matter-tools";
import { buildMattersExcelCsv } from "@/lib/crm/csv";
import {
  matterActivitySchema,
  matterAdvanceInstanceSchema,
  matterFinanceEntrySchema,
  matterPartySchema,
  matterSchema,
} from "@/lib/validation/crm";
import type {
  Client,
  Matter,
  MatterCustomFieldDefinition,
  MatterFinanceEntry,
} from "@/types/database";

const BASE_MATTER: Matter = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "u1",
  client_id: "c1",
  reference_number: "2026/0011",
  title: "Desahucio y reclamación de rentas local C/ Betis",
  jurisdiction: "civil",
  status: "en_tramite",
  court: "Juzgado de Primera Instancia nº 6 de Sevilla",
  case_number: "412/2026",
  nig: "4109142120260004120",
  opposing_party: "Hostelería Sol del Sur S.L.",
  opposing_counsel: "Roberto Castillo Vega",
  procurator: "Carmen Ortiz Luna",
  procedural_phase: "Admisión a trámite",
  description: "Impago de seis mensualidades de arrendamiento.",
  subject_area: "Arrendamientos urbanos",
  procedure_type: "Juicio verbal de desahucio",
  client_position: "Demandante / Actor",
  claim_amount: 14850,
  opened_at: "2026-02-01",
  fee_type: "horas",
  fee_amount: 120,
  budgeted_hours: 10,
  engagement_status: "firmada",
  responsible_name: "Pedro Martínez",
  custom_fields: { riesgo_procesal: "Bajo" },
  created_at: "2026-02-01T10:00:00.000Z",
  updated_at: "2026-03-01T10:00:00.000Z",
};

const BASE_CLIENT: Client = {
  id: "c1",
  user_id: "u1",
  full_name: "Alba Serrano Domínguez",
  client_type: "individual",
  tax_id: "12345678Z",
  email: "alba@example.com",
  phone: "612 345 678",
  address: "C/ Betis 14",
  city: "Sevilla",
  status: "active",
  rgpd_consent: true,
  notes: "",
  created_at: "2026-01-10T10:00:00.000Z",
  updated_at: "2026-01-10T10:00:00.000Z",
};

describe("Matter economy summary", () => {
  it("computes total hours, budget percentage, unbilled, billed and retainers", () => {
    const entries: MatterFinanceEntry[] = [
      {
        id: "e1",
        user_id: "u1",
        matter_id: BASE_MATTER.id,
        activity_id: null,
        entry_type: "tiempo",
        concept: "Demanda",
        entry_date: "2026-02-10",
        minutes: 150, // 2.5 h * 120 = 300 €
        hourly_rate: 120,
        amount: 300,
        billable: true,
        billed: false,
        invoice_ref: "",
        created_at: "2026-02-10T10:00:00.000Z",
      },
      {
        id: "e2",
        user_id: "u1",
        matter_id: BASE_MATTER.id,
        activity_id: null,
        entry_type: "gasto",
        concept: "Burofax",
        entry_date: "2026-02-11",
        minutes: 0,
        hourly_rate: 0,
        amount: 35.5,
        billable: true,
        billed: false,
        invoice_ref: "",
        created_at: "2026-02-11T10:00:00.000Z",
      },
      {
        id: "e3",
        user_id: "u1",
        matter_id: BASE_MATTER.id,
        activity_id: null,
        entry_type: "tiempo",
        concept: "Consulta inicial",
        entry_date: "2026-02-01",
        minutes: 60,
        hourly_rate: 120,
        amount: 120,
        billable: true,
        billed: true,
        invoice_ref: "BORR-2026-0001",
        created_at: "2026-02-01T10:00:00.000Z",
      },
      {
        id: "e4",
        user_id: "u1",
        matter_id: BASE_MATTER.id,
        activity_id: null,
        entry_type: "provision",
        concept: "Provisión inicial",
        entry_date: "2026-02-02",
        minutes: 0,
        hourly_rate: 0,
        amount: 900,
        billable: false,
        billed: true,
        invoice_ref: "PROV-2026",
        created_at: "2026-02-02T10:00:00.000Z",
      },
    ];

    const summary = summarizeMatterEconomy(entries, BASE_MATTER);
    expect(summary.totalMinutes).toBe(210);
    expect(summary.totalHoursDecimal).toBe(3.5);
    expect(summary.budgetProgressPercent).toBe(35);
    expect(summary.unbilledHoursAmount).toBe(300);
    expect(summary.unbilledExpensesAmount).toBe(35.5);
    expect(summary.unbilledTotalAmount).toBe(335.5);
    expect(summary.billedTotalAmount).toBe(120);
    expect(summary.retainersTotalAmount).toBe(900);
    expect(summary.pendingCount).toBe(2);
  });

  it("keeps KPI totals aligned with row amounts for fixed-fee matters with activity time entries", () => {
    const fixedFeeMatter: Matter = {
      ...BASE_MATTER,
      fee_type: "fijo",
      fee_amount: 1800,
    };
    const activityTimeEntry: MatterFinanceEntry = {
      id: "e-act-1",
      user_id: "u1",
      matter_id: fixedFeeMatter.id,
      activity_id: "act-1",
      entry_type: "tiempo",
      concept: "Presentación de demanda por LexNET",
      entry_date: "2026-12-29",
      minutes: 90,
      hourly_rate: 0,
      amount: 0,
      billable: true,
      billed: false,
      invoice_ref: "",
      created_at: "2026-12-29T12:00:00.000Z",
    };

    const defaultSummary = summarizeMatterEconomy([activityTimeEntry], fixedFeeMatter);
    const defaultRowAmount = computeEntryEffectiveAmount(
      activityTimeEntry,
      DEFAULT_HOURLY_RATE_EUR
    );
    expect(defaultRowAmount).toBe(180);
    expect(defaultSummary.unbilledTotalAmount).toBe(defaultRowAmount);
    expect(defaultSummary.pendingCount).toBe(1);

    const customRateSummary = summarizeMatterEconomy(
      [activityTimeEntry],
      fixedFeeMatter,
      150
    );
    expect(customRateSummary.unbilledTotalAmount).toBe(225);

    const zeroRateSummary = summarizeMatterEconomy(
      [activityTimeEntry],
      fixedFeeMatter,
      0
    );
    expect(zeroRateSummary.unbilledTotalAmount).toBe(0);
  });
});

describe("Matter cleanup & duplicate detection", () => {
  it("flags internal test matters and detects duplicates keeping older first", () => {
    const testMatter: Matter & {
      client_name: string;
      documents_count: number;
      activities_count: number;
    } = {
      ...BASE_MATTER,
      id: "22222222-2222-4222-8222-222222222222",
      reference_number: "2026/0099",
      title: "Expediente de prueba interna",
      court: "",
      case_number: "",
      nig: "",
      client_name: "Alba",
      documents_count: 0,
      activities_count: 1,
    };

    const dupNewer: Matter & {
      client_name: string;
      documents_count: number;
      activities_count: number;
    } = {
      ...BASE_MATTER,
      id: "33333333-3333-4333-8333-333333333333",
      reference_number: "2026/0044",
      created_at: "2026-03-10T10:00:00.000Z",
      client_name: "Alba",
      documents_count: 1,
      activities_count: 2,
    };

    const res = detectMatterCleanupAndDuplicates([
      { ...BASE_MATTER, client_name: "Alba", documents_count: 2, activities_count: 4 },
      testMatter,
      dupNewer,
    ]);

    expect(res.cleanupSuggestions).toHaveLength(1);
    expect(res.cleanupSuggestions[0].referenceNumber).toBe("2026/0099");

    expect(res.duplicatePairs).toHaveLength(1);
    expect(res.duplicatePairs[0].older.id).toBe(BASE_MATTER.id);
    expect(res.duplicatePairs[0].newer.id).toBe(dupNewer.id);

    // Respetar «Son distintos» (dismissed_duplicate_ids)
    const dismissed = detectMatterCleanupAndDuplicates([
      {
        ...BASE_MATTER,
        dismissed_duplicate_ids: [dupNewer.id],
        client_name: "Alba",
        documents_count: 2,
        activities_count: 4,
      },
      dupNewer,
    ]);
    expect(dismissed.duplicatePairs).toHaveLength(0);
  });
});

describe("Procedural templates, engagement letter & Excel export", () => {
  it("fills matter data and marks missing values with [COMPLETAR]", () => {
    const partialMatter: Matter = {
      ...BASE_MATTER,
      nig: "",
      procurator: "",
    };
    const tpl = generateProceduralTemplate("aportacion_documental", {
      matter: partialMatter,
      client: BASE_CLIENT,
      profile: {
        full_name: "Pedro Martínez",
        firm_name: "Martínez & Asociados",
        bar_number: "ICASEV-4510",
      },
    });

    expect(tpl.content).toContain("JUZGADO DE PRIMERA INSTANCIA Nº 6 DE SEVILLA");
    expect(tpl.content).toContain("Alba Serrano Domínguez");
    expect(tpl.content).toContain("[COMPLETAR: NIG]");
    expect(tpl.content).toContain("[COMPLETAR: Nombre del Procurador/a]");
  });

  it("generates an engagement letter reflecting agreed fee terms", () => {
    const letter = generateEngagementLetter({
      matter: BASE_MATTER,
      client: BASE_CLIENT,
      profile: {
        full_name: "Pedro Martínez",
        firm_name: "Martínez & Asociados",
        bar_number: "ICASEV-4510",
      },
    });
    expect(letter).toContain("HOJA DE ENCARGO PROFESIONAL — EXPEDIENTE 2026/0011");
    expect(letter).toContain("Por horas");
    expect(letter).toContain("10 horas");
  });

  it("exports matters to Excel CSV with UTF-8 BOM and custom field columns", () => {
    const customDefs: MatterCustomFieldDefinition[] = [
      {
        id: "cf1",
        user_id: "u1",
        field_key: "riesgo_procesal",
        label: "Riesgo procesal",
        field_type: "select",
        options: ["Bajo", "Medio", "Alto"],
        position: 1,
        created_at: "2026-01-01T00:00:00.000Z",
      },
    ];
    const csv = buildMattersExcelCsv(
      [{ ...BASE_MATTER, client_name: BASE_CLIENT.full_name }],
      customDefs
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Referencia;Asunto;Cliente");
    expect(csv).toContain("Riesgo procesal");
    expect(csv).toContain("2026/0011");
    expect(csv).toContain("Bajo");
  });
});

describe("Extended matter Zod validation schemas", () => {
  it("accepts extended matter fields, 9 activity types with minutes, parties, instances and finance entries", () => {
    expect(
      matterSchema.safeParse({
        clientId: "11111111-1111-4111-8111-111111111111",
        title: "Reclamación de cantidad",
        subjectArea: "Obligaciones y contratos",
        procedureType: "Juicio ordinario",
        clientPosition: "Demandante",
        claimAmount: "15200.50",
        openedAt: "2025-11-15",
        feeType: "cuota_litis",
        feeAmount: "15",
        budgetedHours: "25",
        engagementStatus: "enviada",
        responsibleName: "Pedro Martínez",
      }).success
    ).toBe(true);

    expect(
      matterActivitySchema.safeParse({
        matterId: BASE_MATTER.id,
        activityType: "vista",
        title: "Celebración de audiencia previa",
        durationMinutes: 45,
        visibleToClient: true,
      }).success
    ).toBe(true);

    expect(
      matterPartySchema.safeParse({
        matterId: BASE_MATTER.id,
        role: "procurador",
        fullName: "Marta Solís",
        externalReference: "SIN-901",
      }).success
    ).toBe(true);

    expect(
      matterPartySchema.safeParse({
        matterId: BASE_MATTER.id,
        role: "cliente_adicional",
        additionalClientId: "22222222-2222-4222-8222-222222222222",
      }).success
    ).toBe(true);

    expect(
      matterAdvanceInstanceSchema.safeParse({
        matterId: BASE_MATTER.id,
        previousOutcome: "Estimada en parte",
        previousCostsRuling: "Sin costas",
        previousIsFinal: false,
        newStageType: "apelacion",
        newCourt: "Audiencia Provincial de Sevilla",
        newCaseNumber: "Rollo 214/2026",
      }).success
    ).toBe(true);

    expect(
      matterFinanceEntrySchema.safeParse({
        matterId: BASE_MATTER.id,
        entryType: "tiempo",
        concept: "Llamada con cliente",
        minutes: 15,
        hourlyRate: 120,
      }).success
    ).toBe(true);
  });
});
