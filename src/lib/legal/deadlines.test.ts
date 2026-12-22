import { describe, expect, it } from "vitest";
import {
  calculateProceduralDeadline,
  daysUntilDate,
} from "./deadlines";

describe("LEC procedural deadline calculator", () => {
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
    expect(res.skippedDays.map((d) => d.date)).toEqual([
      "2026-05-09",
      "2026-05-10",
    ]);
  });

  it("moves grace day to Monday when due date falls on Friday", () => {
    // Notificado lunes 2026-05-11, 4 días hábiles -> mar 12, mié 13, jue 14, vie 15 -> gracia lun 18
    const res = calculateProceduralDeadline({
      notificationDate: "2026-05-11",
      amount: 4,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2026-05-15");
    expect(res.graceDate).toBe("2026-05-18");
  });

  it("skips the entire month of August for standard civil proceedings (art. 130.2 LEC)", () => {
    // Notificado jueves 2026-07-30, 3 días hábiles -> vie 31 jul (1), todo agosto saltado, mar 1 sep (2), mié 2 sep (3)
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
    // Notificado jueves 2026-07-30, 3 días hábiles urgentes -> vie 31 jul (1), lun 3 ago (2), mar 4 ago (3)
    const res = calculateProceduralDeadline({
      notificationDate: "2026-07-30",
      amount: 3,
      unit: "habiles",
      urgentAugustEnabled: true,
    });
    expect(res.dueDate).toBe("2026-08-04");
    expect(res.graceDate).toBe("2026-08-05");
  });

  it("skips Christmas non-working period Dec 24 to Jan 6 inclusive (art. 130.2 LEC)", () => {
    // Notificado martes 2026-12-22, 2 días hábiles -> mié 23 dic (1), 24 dic–6 ene saltados, jue 7 ene 2027 (2)
    const res = calculateProceduralDeadline({
      notificationDate: "2026-12-22",
      amount: 2,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2027-01-07");
    expect(res.graceDate).toBe("2027-01-08");
    expect(res.skippedDays.some((d) => d.date === "2026-12-24")).toBe(true);
    expect(res.skippedDays.some((d) => d.date === "2027-01-06")).toBe(true);
  });

  it("extends grace day past Christmas when due date is Dec 23", () => {
    // Notificado martes 2026-12-22, 1 día hábil -> vence 2026-12-23, día de gracia pasa al primer hábil tras Reyes: 2027-01-07
    const res = calculateProceduralDeadline({
      notificationDate: "2026-12-22",
      amount: 1,
      unit: "habiles",
    });
    expect(res.dueDate).toBe("2026-12-23");
    expect(res.graceDate).toBe("2027-01-07");
  });

  it("respects custom local holidays", () => {
    // Notificado lunes 2026-05-04, 2 días hábiles con festivo local el 2026-05-05 -> mié 6 (1), jue 7 (2)
    const res = calculateProceduralDeadline({
      notificationDate: "2026-05-04",
      amount: 2,
      unit: "habiles",
      localHolidays: ["2026-05-05"],
    });
    expect(res.dueDate).toBe("2026-05-07");
    expect(res.skippedDays.map((d) => d.date)).toContain("2026-05-05");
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

  it("calculates day deltas cleanly for overdue and upcoming badges", () => {
    expect(daysUntilDate("2026-12-20", "2026-12-22")).toBe(-2);
    expect(daysUntilDate("2026-12-22", "2026-12-22")).toBe(0);
    expect(daysUntilDate("2026-12-27", "2026-12-22")).toBe(5);
  });
});
