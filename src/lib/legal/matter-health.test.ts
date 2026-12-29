import { describe, expect, it } from "vitest";
import { workingDaysUntilDate } from "./deadlines";
import {
  buildDocumentRequestNotes,
  evaluateMatterHealth,
  evaluatePortfolioHealth,
  type HealthActivityInput,
  type HealthDeadlineInput,
  type HealthMatterInput,
  type HealthSignatureRequestInput,
} from "./matter-health";

const FIRM_A = "00000000-0000-0000-0000-00000000000a";
const FIRM_B = "00000000-0000-0000-0000-00000000000b";

function makeMatter(
  overrides: Partial<HealthMatterInput> = {}
): HealthMatterInput {
  return {
    id: "m-1",
    user_id: FIRM_A,
    client_id: "c-1",
    reference_number: "2026/0001",
    title: "Reclamación de cantidad",
    jurisdiction: "civil",
    status: "en_tramite",
    engagement_status: "firmada",
    opened_at: "2026-04-20",
    created_at: "2026-04-20T10:00:00Z",
    updated_at: "2026-05-04T10:00:00Z",
    deleted_at: null,
    custom_fields: {},
    ...overrides,
  };
}

function makeDeadline(
  overrides: Partial<HealthDeadlineInput> = {}
): HealthDeadlineInput {
  return {
    id: "d-1",
    user_id: FIRM_A,
    matter_id: "m-1",
    title: "Contestación a la demanda",
    item_type: "plazo",
    due_date: "2026-05-25",
    grace_date: "2026-05-26",
    jurisdiction: "civil",
    priority: "alta",
    status: "pendiente",
    completed_at: null,
    notes: "",
    deleted_at: null,
    ...overrides,
  };
}

function makeActivity(
  overrides: Partial<HealthActivityInput> = {}
): HealthActivityInput {
  return {
    id: "a-1",
    user_id: FIRM_A,
    matter_id: "m-1",
    activity_type: "actuacion",
    title: "Revisión de autos",
    occurred_at: "2026-05-01T10:00:00Z",
    created_at: "2026-05-01T10:00:00Z",
    ...overrides,
  };
}

describe("Salud de los expedientes — motor determinista", () => {
  // Referencia fija sin festivos en esa semana: lunes 2026-05-04
  const TODAY = "2026-05-04";

  it("1. Un expediente sin incidencias aparece en verde", () => {
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      clientName: "Construcciones Iberia S.L.",
      deadlines: [
        // Plazo lejano (> 7 días hábiles: 2026-05-25 está a 15 días hábiles)
        makeDeadline({ due_date: "2026-05-25" }),
        // Tarea futura no vencida
        makeDeadline({
          id: "t-future",
          item_type: "tarea",
          title: "Preparar nota de prueba",
          due_date: "2026-05-05", // aunque venza mañana, es tarea interna y NO plazo procesal
          priority: "media",
        }),
      ],
      activities: [makeActivity({ occurred_at: "2026-05-02T09:00:00Z" })],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis).not.toBeNull();
    expect(diagnosis!.status).toBe("green");
    expect(diagnosis!.isActive).toBe(true);
    expect(diagnosis!.issues).toHaveLength(0);
    expect(diagnosis!.summary).toContain("Expediente en orden");
  });

  it("2. Un expediente con un plazo dentro de 7 días hábiles aparece en amarillo", () => {
    // Lunes 2026-05-04 -> 7 días hábiles después = miércoles 2026-05-13
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-13" })],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis!.status).toBe("yellow");
    expect(diagnosis!.issues).toHaveLength(1);
    expect(diagnosis!.issues[0].kind).toBe("upcoming_deadline");
    expect(diagnosis!.issues[0].workingDaysRemaining).toBe(7);

    // 8 días hábiles (jueves 2026-05-14) ya queda en verde
    const greenDiagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-14" })],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });
    expect(greenDiagnosis!.status).toBe("green");
  });

  it("3. Un expediente con un plazo dentro de 2 días hábiles aparece en rojo", () => {
    // Lunes 2026-05-04 -> 2 días hábiles después = miércoles 2026-05-06
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-06" })],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis!.status).toBe("red");
    expect(diagnosis!.issues[0].kind).toBe("urgent_deadline");
    expect(diagnosis!.issues[0].workingDaysRemaining).toBe(2);
  });

  it("4. Un expediente con un plazo vencido aparece en rojo", () => {
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-04-30" })],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis!.status).toBe("red");
    expect(diagnosis!.issues[0].kind).toBe("overdue_deadline");
    expect(diagnosis!.issues[0].workingDaysRemaining).toBeLessThan(0);
  });

  it("5. Una tarea interna no crítica vencida genera una alerta amarilla", () => {
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [
        makeDeadline({
          id: "t-1",
          item_type: "tarea",
          title: "Ordenar anexos del contrato",
          due_date: "2026-05-02",
          priority: "media",
        }),
      ],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis!.status).toBe("yellow");
    expect(diagnosis!.issues[0].kind).toBe("overdue_task");
    expect(diagnosis!.issues[0].severity).toBe("yellow");
  });

  it("6. Una tarea crítica vencida genera una alerta roja", () => {
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [
        makeDeadline({
          id: "t-crit",
          item_type: "tarea",
          title: "Verificar apoderamiento apud acta",
          due_date: "2026-05-02",
          priority: "urgente",
        }),
      ],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diagnosis!.status).toBe("red");
    expect(diagnosis!.issues[0].kind).toBe("overdue_critical_task");
    expect(diagnosis!.issues[0].severity).toBe("red");
  });

  it("7. Un expediente sin actividad durante más de 30 días genera alerta amarilla salvo excepción", () => {
    // Última actividad hace 34 días (2026-03-31 vs 2026-05-04)
    const staleDiagnosis = evaluateMatterHealth({
      matter: makeMatter({
        status: "en_tramite",
        updated_at: "2026-05-04T12:00:00Z", // abrir la ficha NO resetea la inactividad
      }),
      deadlines: [],
      activities: [makeActivity({ occurred_at: "2026-03-31T10:00:00Z" })],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(staleDiagnosis!.status).toBe("yellow");
    expect(staleDiagnosis!.lastActivity.daysAgo).toBe(34);
    expect(staleDiagnosis!.issues[0].kind).toBe("inactivity");

    // Excepción aplicable: expediente suspendido
    const suspendedDiagnosis = evaluateMatterHealth({
      matter: makeMatter({ status: "suspendido" }),
      deadlines: [],
      activities: [makeActivity({ occurred_at: "2026-03-01T10:00:00Z" })],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(suspendedDiagnosis!.status).toBe("green");
    expect(suspendedDiagnosis!.inactivityExceptionReason).toBeTruthy();

    // Excepción explícita por opción configurable
    const exemptDiagnosis = evaluateMatterHealth({
      matter: makeMatter({ id: "m-exempt", status: "en_tramite" }),
      deadlines: [],
      activities: [
        makeActivity({
          matter_id: "m-exempt",
          occurred_at: "2026-03-01T10:00:00Z",
        }),
      ],
      options: {
        ownerUserId: FIRM_A,
        todayIso: TODAY,
        inactivityExemptMatterIds: ["m-exempt"],
      },
    });
    expect(exemptDiagnosis!.status).toBe("green");
  });

  it("8. Una actuación reciente actualiza la fecha de última actividad y despeja la alerta", () => {
    const activities: HealthActivityInput[] = [
      makeActivity({ id: "a-old", occurred_at: "2026-03-20T10:00:00Z" }),
    ];

    const before = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [],
      activities,
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });
    expect(before!.status).toBe("yellow");
    expect(before!.lastActivity.dateIso).toBe("2026-03-20");

    // Se registra una actuación reciente
    const after = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [],
      activities: [
        ...activities,
        makeActivity({
          id: "a-new",
          title: "Llamada con procurador",
          occurred_at: "2026-05-03T16:30:00Z",
        }),
      ],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(after!.status).toBe("green");
    expect(after!.lastActivity.dateIso).toBe("2026-05-03");
    expect(after!.lastActivity.daysAgo).toBe(1);
    expect(after!.lastActivity.description).toBe("Llamada con procurador");
  });

  it("9. Los expedientes cerrados o archivados no aparecen como activos en los indicadores", () => {
    const portfolio = evaluatePortfolioHealth({
      ownerUserId: FIRM_A,
      matters: [
        makeMatter({ id: "m-active", status: "en_tramite" }),
        makeMatter({
          id: "m-closed",
          reference_number: "2026/0002",
          status: "cerrado",
        }),
        makeMatter({
          id: "m-archived",
          reference_number: "2026/0003",
          status: "archivado",
        }),
      ],
      clientsById: { "c-1": "Cliente Demo" },
      deadlines: [
        // Incluso si el cerrado tuviera un plazo pasado, no debe contaminar activos
        makeDeadline({
          id: "d-closed",
          matter_id: "m-closed",
          due_date: "2026-04-10",
        }),
      ],
      activities: [
        makeActivity({ matter_id: "m-active", occurred_at: "2026-05-03T10:00:00Z" }),
      ],
      options: { todayIso: TODAY },
    });

    expect(portfolio.activeTotal).toBe(1);
    expect(portfolio.greenCount).toBe(1);
    expect(portfolio.redCount).toBe(0);
    expect(portfolio.yellowCount).toBe(0);
    expect(portfolio.neutralCount).toBe(2);
    expect(portfolio.healthyPercentage).toBe(100);
    expect(portfolio.activeItems.map((i) => i.matterId)).toEqual(["m-active"]);

    const closedItem = portfolio.items.find((i) => i.matterId === "m-closed");
    expect(closedItem?.status).toBe("neutral");
    expect(closedItem?.isActive).toBe(false);
  });

  it("10. Un expediente de otro despacho nunca puede aparecer en el diagnóstico", () => {
    const foreignMatter = makeMatter({
      id: "m-foreign",
      user_id: FIRM_B,
      reference_number: "2026/9999",
      title: "Asunto confidencial de otro despacho",
    });

    // Evaluación individual con ownerUserId de FIRM_A -> null
    const single = evaluateMatterHealth({
      matter: foreignMatter,
      deadlines: [makeDeadline({ user_id: FIRM_B, matter_id: "m-foreign", due_date: "2026-05-01" })],
      activities: [],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });
    expect(single).toBeNull();

    // Evaluación de cartera de FIRM_A -> ignora expedientes y plazos de FIRM_B
    const portfolio = evaluatePortfolioHealth({
      ownerUserId: FIRM_A,
      matters: [makeMatter({ id: "m-own" }), foreignMatter],
      clientsById: { "c-1": "Cliente Propio" },
      deadlines: [
        // Plazo ajeno intentando apuntar al matter_id propio -> también descartado
        makeDeadline({
          id: "d-cross-tenant",
          user_id: FIRM_B,
          matter_id: "m-own",
          due_date: "2026-04-01",
        }),
      ],
      activities: [
        makeActivity({ matter_id: "m-own", occurred_at: "2026-05-03T10:00:00Z" }),
      ],
      options: { todayIso: TODAY },
    });

    expect(portfolio.items.map((i) => i.matterId)).toEqual(["m-own"]);
    expect(portfolio.activeTotal).toBe(1);
    expect(portfolio.redCount).toBe(0);
    expect(portfolio.greenCount).toBe(1);
  });

  it("11. Resolver una incidencia actualiza correctamente el estado a verde", () => {
    const pendingDeadline = makeDeadline({
      id: "d-urg",
      due_date: "2026-05-05",
      status: "pendiente",
    });
    const pendingDocTask = makeDeadline({
      id: "t-doc",
      item_type: "tarea",
      title: "Documentación pendiente: Contrato firmado",
      due_date: "2026-05-08",
      priority: "urgente",
      notes: buildDocumentRequestNotes("Para vista", {
        criticalForUrgentAction: true,
      }),
      status: "pendiente",
    });

    const before = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [pendingDeadline, pendingDocTask],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });
    expect(before!.status).toBe("red");
    expect(before!.issues).toHaveLength(2);

    // Cumplimos el plazo y recibimos la documentación
    const after = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [
        { ...pendingDeadline, status: "completado", completed_at: "2026-05-04T12:00:00Z" },
        { ...pendingDocTask, status: "completado", completed_at: "2026-05-04T12:05:00Z" },
      ],
      activities: [makeActivity()],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(after!.status).toBe("green");
    expect(after!.issues).toHaveLength(0);
  });

  it("12. Calcula días hábiles respetando fines de semana, festivos nacionales, autonómicos, locales y Navidad", () => {
    // a) Fines de semana + festivo nacional (1 de mayo viernes 2026)
    // Jueves 2026-04-30 -> martes 2026-05-05:
    // Vie 1 may (festivo nacional), Sáb 2, Dom 3 -> saltados; Lun 4 (1), Mar 5 (2) => 2 días hábiles (ROJO)
    expect(
      workingDaysUntilDate("2026-05-05", "2026-04-30", { jurisdiction: "civil" })
    ).toBe(2);

    const redHoliday = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-05" })],
      activities: [makeActivity({ occurred_at: "2026-04-28T10:00:00Z" })],
      options: { ownerUserId: FIRM_A, todayIso: "2026-04-30" },
    });
    expect(redHoliday!.status).toBe("red");

    // b) Festivo local del despacho (San Isidro: 2026-05-15 viernes)
    // Miércoles 2026-05-13 -> lunes 2026-05-18:
    // Sin San Isidro serían 3 días hábiles (jue 14, vie 15, lun 18 -> AMARILLO)
    // Con San Isidro son 2 días hábiles (jue 14, lun 18 -> ROJO)
    const firmHolidays = [
      {
        id: "fh-1",
        holiday_date: "2026-05-15",
        name: "San Isidro",
        scope: "local" as const,
      },
    ];
    expect(
      workingDaysUntilDate("2026-05-18", "2026-05-13", { jurisdiction: "civil" })
    ).toBe(3);
    expect(
      workingDaysUntilDate("2026-05-18", "2026-05-13", {
        jurisdiction: "civil",
        firmHolidays,
      })
    ).toBe(2);

    const withLocalHoliday = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-18" })],
      activities: [makeActivity({ occurred_at: "2026-05-12T10:00:00Z" })],
      options: {
        ownerUserId: FIRM_A,
        todayIso: "2026-05-13",
        firmHolidays,
      },
    });
    expect(withLocalHoliday!.status).toBe("red");

    // c) Festivo autonómico (Diada de Cataluña: viernes 2026-09-11)
    // Jueves 2026-09-10 -> martes 2026-09-15:
    // En Cataluña: vie 11 (Diada), sáb 12, dom 13 saltados -> lun 14 (1), mar 15 (2) => 2 días hábiles (ROJO)
    // En Madrid (sin festivo el 11): vie 11 (1), lun 14 (2), mar 15 (3) => 3 días hábiles (AMARILLO)
    expect(
      workingDaysUntilDate("2026-09-15", "2026-09-10", {
        jurisdiction: "civil",
        autonomousCommunity: "cataluna",
      })
    ).toBe(2);
    expect(
      workingDaysUntilDate("2026-09-15", "2026-09-10", {
        jurisdiction: "civil",
        autonomousCommunity: "madrid",
      })
    ).toBe(3);

    // d) Periodo navideño judicial (24 dic – 6 ene, art. 130.2 LEC)
    // Lunes 2026-12-28 -> jueves 2027-01-07: en civil es 1 día hábil; en vía administrativa (LPAC) hay varios días hábiles
    expect(
      workingDaysUntilDate("2027-01-07", "2026-12-28", { jurisdiction: "civil" })
    ).toBe(1);
    expect(
      workingDaysUntilDate("2027-01-07", "2026-12-28", {
        jurisdiction: "administrativa",
      })
    ).toBeGreaterThan(4);
  });

  it("13. Documentación solicitada / firma pendiente genera amarillo y respeta umbrales configurables", () => {
    const pendingSig: HealthSignatureRequestInput = {
      id: "sr-1",
      user_id: FIRM_A,
      matter_id: "m-1",
      title: "Contrato de arrendamiento firmado",
      doc_type: "contrato",
      status: "pendiente",
      created_at: "2026-05-01T10:00:00Z",
    };

    const diag = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [],
      activities: [makeActivity({ occurred_at: "2026-03-30T10:00:00Z" })],
      signatureRequests: [pendingSig],
      options: { ownerUserId: FIRM_A, todayIso: TODAY },
    });

    expect(diag!.status).toBe("yellow");
    expect(diag!.issues.map((i) => i.kind)).toContain("pending_document");
    expect(diag!.issues.map((i) => i.kind)).toContain("inactivity");
    expect(diag!.summary).toContain("sin actividad");
    expect(diag!.summary).toContain("documentación pendiente");

    // Umbrales configurables (ej. ampliar urgente a 5 días hábiles e inactividad a 45 días)
    const customDiag = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [makeDeadline({ due_date: "2026-05-11" })], // 5 días hábiles desde 2026-05-04
      activities: [makeActivity({ occurred_at: "2026-03-30T10:00:00Z" })], // 35 días
      options: {
        ownerUserId: FIRM_A,
        todayIso: TODAY,
        thresholds: {
          urgentDeadlineWorkingDays: 5,
          warningDeadlineWorkingDays: 10,
          inactivityDays: 45,
        },
      },
    });
    expect(customDiag!.status).toBe("red");
    expect(customDiag!.issues.some((i) => i.kind === "inactivity")).toBe(false);
    expect(customDiag!.thresholdsUsed.urgentDeadlineWorkingDays).toBe(5);
  });

  it("14. Ordena la cartera por gravedad (rojo > amarillo > verde) y proximidad de vencimiento", () => {
    const portfolio = evaluatePortfolioHealth({
      ownerUserId: FIRM_A,
      matters: [
        makeMatter({ id: "m-green", reference_number: "2026/0010", title: "Verde" }),
        makeMatter({ id: "m-yellow-late", reference_number: "2026/0011", title: "Amarillo lejano" }),
        makeMatter({ id: "m-red-soon", reference_number: "2026/0012", title: "Rojo inminente" }),
        makeMatter({ id: "m-red-overdue", reference_number: "2026/0013", title: "Rojo vencido" }),
        makeMatter({ id: "m-yellow-near", reference_number: "2026/0014", title: "Amarillo próximo" }),
      ],
      clientsById: { "c-1": "Cliente Test" },
      deadlines: [
        makeDeadline({ id: "d-1", matter_id: "m-red-overdue", due_date: "2026-05-01" }),
        makeDeadline({ id: "d-2", matter_id: "m-red-soon", due_date: "2026-05-05" }),
        makeDeadline({ id: "d-3", matter_id: "m-yellow-near", due_date: "2026-05-08" }),
        makeDeadline({ id: "d-4", matter_id: "m-yellow-late", due_date: "2026-05-13" }),
      ],
      activities: [
        makeActivity({ id: "a-g", matter_id: "m-green", occurred_at: "2026-05-03T10:00:00Z" }),
        makeActivity({ id: "a-yl", matter_id: "m-yellow-late", occurred_at: "2026-05-03T10:00:00Z" }),
        makeActivity({ id: "a-rs", matter_id: "m-red-soon", occurred_at: "2026-05-03T10:00:00Z" }),
        makeActivity({ id: "a-ro", matter_id: "m-red-overdue", occurred_at: "2026-05-03T10:00:00Z" }),
        makeActivity({ id: "a-yn", matter_id: "m-yellow-near", occurred_at: "2026-05-03T10:00:00Z" }),
      ],
      options: { todayIso: TODAY },
    });

    expect(portfolio.activeTotal).toBe(5);
    expect(portfolio.redCount).toBe(2);
    expect(portfolio.yellowCount).toBe(2);
    expect(portfolio.greenCount).toBe(1);
    expect(portfolio.healthyPercentage).toBe(20);
    expect(portfolio.activeItems.map((i) => i.matterId)).toEqual([
      "m-red-overdue",
      "m-red-soon",
      "m-yellow-near",
      "m-yellow-late",
      "m-green",
    ]);
  });

  it("15. No etiqueta como 'vence hoy' un plazo futuro con 0 días hábiles durante periodo inhábil navideño", () => {
    const diagnosis = evaluateMatterHealth({
      matter: makeMatter(),
      deadlines: [
        makeDeadline({
          due_date: "2027-01-01",
          grace_date: "2027-01-07",
        }),
      ],
      activities: [makeActivity({ occurred_at: "2026-12-28T10:00:00Z" })],
      options: { ownerUserId: FIRM_A, todayIso: "2026-12-29" },
    });

    expect(diagnosis!.status).toBe("red");
    expect(diagnosis!.issues[0].kind).toBe("urgent_deadline");
    expect(diagnosis!.issues[0].workingDaysRemaining).toBe(0);
    expect(diagnosis!.issues[0].detail).not.toContain("vence hoy");
    expect(diagnosis!.issues[0].detail).toContain(
      "vence en 3 días naturales (sin días hábiles previos)"
    );
    expect(diagnosis!.summary).not.toContain("vence hoy");
  });
});
