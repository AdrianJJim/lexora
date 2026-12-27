import { describe, expect, it } from "vitest";
import {
  calculateLexnetNotificationDate,
  calculateProceduralDeadline,
  daysUntilDate,
} from "./deadlines";
import { getGoodFridayIso, getHolidaysForYear } from "./holidays";
import {
  PROCEDURAL_DEADLINES_CATALOG,
  searchProceduralCatalog,
} from "./procedural-catalog";

describe("Procedural deadline calculator (LEC, LPAC, LexNET, CCAA & firm holidays)", () => {
  it("computes working days skipping weekends and computes next working day grace period (art. 135.5 LEC)", () => {
    // Notificado lunes 2026-05-04, 5 días hábiles -> mar 5, mié 6, jue 7, vie 8, lun 11 -> vence 2026-05-11, gracia 2026-05-12
    const res = calculateProceduralDeadline({
      notificationDate: "2026-05-04",
      amount: 5,
      unit: "habiles",
    });
    expect(res.startDate).toBe("2026-05-05");
    expect(res.dueDate).toBe("2026-05-11");
    expect(res.graceDate).toBe("2026-05-12");
    expect(res.hasGracePeriod).toBe(true);
    expect(res.skippedDays.map((d) => d.date)).toEqual([
      "2026-05-09",
      "2026-05-10",
    ]);
    expect(res.skippedWeekendsCount).toBe(2);
    expect(res.skippedHolidaysCount).toBe(0);
  });

  it("moves grace day to Monday when due date falls on Friday", () => {
    const res = calculateProceduralDeadline({
      notificationDate: "2026-05-11",
      amount: 4,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2026-05-15");
    expect(res.graceDate).toBe("2026-05-18");
  });

  it("skips the entire month of August for standard civil proceedings (art. 130.2 LEC)", () => {
    const res = calculateProceduralDeadline({
      notificationDate: "2026-07-30",
      amount: 3,
      unit: "habiles",
      urgentAugustEnabled: false,
    });
    expect(res.dueDate).toBe("2026-09-02");
    expect(res.graceDate).toBe("2026-09-03");
    expect(res.skippedDays.some((d) => d.date === "2026-08-03")).toBe(true);
  });

  it("counts August working days when marked urgent (art. 131.3 LEC), still skipping weekends and Aug 15", () => {
    const res = calculateProceduralDeadline({
      notificationDate: "2026-07-30",
      amount: 3,
      unit: "habiles",
      urgentAugustEnabled: true,
    });
    expect(res.dueDate).toBe("2026-08-04");
    expect(res.graceDate).toBe("2026-08-05");
  });

  it("skips Christmas non-working period Dec 24 to Jan 6 inclusive in judicial orders (art. 130.2 LEC)", () => {
    const res = calculateProceduralDeadline({
      notificationDate: "2026-12-22",
      amount: 2,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2027-01-07");
    expect(res.graceDate).toBe("2027-01-08");
    expect(res.usesProvisionalYear).toBe(true);
    expect(res.skippedDays.some((d) => d.date === "2026-12-24")).toBe(true);
    expect(res.skippedDays.some((d) => d.date === "2027-01-06")).toBe(true);
  });

  it("extends grace day past Christmas when due date is Dec 23", () => {
    const res = calculateProceduralDeadline({
      notificationDate: "2026-12-22",
      amount: 1,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2026-12-23");
    expect(res.graceDate).toBe("2027-01-07");
  });

  it("applies LPAC art. 30 for administrative jurisdiction: August & Dec 24 are working and NO grace day", () => {
    // Vía administrativa: agosto es hábil y no hay día de gracia
    const augRes = calculateProceduralDeadline({
      notificationDate: "2026-07-30",
      amount: 3,
      unit: "habiles",
      jurisdiction: "administrativa",
    });
    expect(augRes.dueDate).toBe("2026-08-04");
    expect(augRes.graceDate).toBeNull();
    expect(augRes.hasGracePeriod).toBe(false);

    // En Navidad administrativa: 24 dic ES hábil, 25 dic festivo nacional, 26-27 fin de semana, 28 dic hábil
    const xmasRes = calculateProceduralDeadline({
      notificationDate: "2026-12-23",
      amount: 2,
      unit: "habiles",
      jurisdiction: "administrativa",
    });
    expect(xmasRes.dueDate).toBe("2026-12-28");
    expect(xmasRes.graceDate).toBeNull();
  });

  it("computes LexNET via procurator before and after 15:00 h (art. 151.2 LEC)", () => {
    // Martes 2026-05-05 antes de las 15:00 -> recibido mar 5 -> practicado mié 6
    const before15 = calculateLexnetNotificationDate({
      putAtDisposalDate: "2026-05-05",
      sentAfter15h: false,
      viaProcurator: true,
    });
    expect(before15.effectiveReceiptDate).toBe("2026-05-05");
    expect(before15.notificationDate).toBe("2026-05-06");

    // Martes 2026-05-05 después de las 15:00 -> recibido mié 6 -> practicado jue 7 -> plazo 5 días hábiles empieza vie 8 -> vence jue 14
    const after15Deadline = calculateProceduralDeadline({
      notificationDate: "2026-05-05",
      amount: 5,
      unit: "habiles",
      lexnet: {
        putAtDisposalDate: "2026-05-05",
        sentAfter15h: true,
        viaProcurator: true,
      },
    });
    expect(after15Deadline.lexnetResult?.effectiveReceiptDate).toBe("2026-05-06");
    expect(after15Deadline.notificationDate).toBe("2026-05-07");
    expect(after15Deadline.startDate).toBe("2026-05-08");
    expect(after15Deadline.dueDate).toBe("2026-05-14");
    expect(after15Deadline.graceDate).toBe("2026-05-15");
  });

  it("computes LexNET direct reception with and without access (art. 162.2 LEC)", () => {
    // Puesta a disposición lun 2026-05-04 antes 15:00, sin acceso -> 3 días hábiles: mar 5, mié 6, jue 7 -> practicada jue 7
    const noAccess = calculateLexnetNotificationDate({
      putAtDisposalDate: "2026-05-04",
      sentAfter15h: false,
      viaProcurator: false,
    });
    expect(noAccess.notificationDate).toBe("2026-05-07");

    // Acceso el martes 2026-05-05 (dentro de los 3 días) -> practicada el 2026-05-05
    const withAccess = calculateLexnetNotificationDate({
      putAtDisposalDate: "2026-05-04",
      sentAfter15h: false,
      accessedDate: "2026-05-05",
      viaProcurator: false,
    });
    expect(withAccess.notificationDate).toBe("2026-05-05");
  });

  it("applies Autonomous Community holidays and firm custom holidays", () => {
    // Comunidad de Madrid: 2026-04-02 (Jueves Santo) y 2026-07-25 / 2026-05-02; probemos Cataluña 2026-09-11 (viernes Diada)
    const catRes = calculateProceduralDeadline({
      notificationDate: "2026-09-10",
      amount: 1,
      unit: "habiles",
      autonomousCommunity: "cataluna",
    });
    expect(catRes.dueDate).toBe("2026-09-14"); // salta vie 11 (Diada), sáb 12, dom 13
    expect(catRes.skippedHolidaysCount).toBe(1);

    // Festivo local guardado del despacho (San Isidro 2026-05-15 en Madrid)
    const firmRes = calculateProceduralDeadline({
      notificationDate: "2026-05-14",
      amount: 1,
      unit: "habiles",
      firmHolidays: [
        {
          id: "fh-1",
          holiday_date: "2026-05-15",
          name: "San Isidro",
          scope: "local",
        },
      ],
    });
    expect(firmRes.dueDate).toBe("2026-05-18");
    expect(firmRes.skippedDays[0]?.reason).toContain("San Isidro");
  });

  it("computes Good Friday accurately across years and marks future years as provisional BOE", () => {
    expect(getGoodFridayIso(2025)).toBe("2025-04-18");
    expect(getGoodFridayIso(2026)).toBe("2026-04-03");
    expect(getGoodFridayIso(2027)).toBe("2027-03-26");
    expect(getGoodFridayIso(2028)).toBe("2028-04-14");

    const holidays2026 = getHolidaysForYear(2026, "madrid");
    expect(holidays2026.every((h) => !h.provisional)).toBe(true);
    const holidays2027 = getHolidaysForYear(2027, "madrid");
    expect(holidays2027.every((h) => h.provisional)).toBe(true);
  });

  it("computes months date-to-date and clamps end-of-month (art. 133.3–133.4 LEC)", () => {
    // 2027-01-31 + 1 mes -> 2027-02-28 (domingo!) -> se prorroga al lunes 2027-03-01
    const res = calculateProceduralDeadline({
      notificationDate: "2027-01-31",
      amount: 1,
      unit: "meses",
    });
    expect(res.dueDate).toBe("2027-03-01");
    expect(res.graceDate).toBe("2027-03-02");
  });

  it("exposes 94 unique procedural deadlines with BOE citations and searches accurately", () => {
    expect(PROCEDURAL_DEADLINES_CATALOG.length).toBe(94);
    const ids = new Set(PROCEDURAL_DEADLINES_CATALOG.map((e) => e.id));
    expect(ids.size).toBe(94);
    expect(
      PROCEDURAL_DEADLINES_CATALOG.every(
        (e) => e.article.length > 0 && e.boeCitation.includes("BOE-")
      )
    ).toBe(true);

    const appeals = searchProceduralCatalog("recurrir apelación");
    expect(appeals.length).toBeGreaterThan(0);
    expect(appeals.some((e) => e.id === "civ-10" && e.amount === 20)).toBe(true);

    const despido = searchProceduralCatalog("despido", "social");
    expect(despido[0]?.id).toBe("soc-61");
    expect(despido[0]?.urgentAugust).toBe(true);
  });

  it("calculates day deltas cleanly for overdue and upcoming badges", () => {
    expect(daysUntilDate("2026-12-20", "2026-12-22")).toBe(-2);
    expect(daysUntilDate("2026-12-22", "2026-12-22")).toBe(0);
    expect(daysUntilDate("2026-12-27", "2026-12-22")).toBe(5);
  });
});
