import { describe, expect, it } from "vitest";
import { buildDeadlinesCalendarIcs } from "@/lib/legal/ics";

describe("exportación iCalendar (.ics) de plazos y días de gracia", () => {
  it("genera VCALENDAR válido con evento de vencimiento y día de gracia hasta las 15:00 h", () => {
    const ics = buildDeadlinesCalendarIcs([
      {
        id: "dl-test-1",
        title: "Contestación a la demanda; juicio ordinario, art. 404",
        item_type: "plazo",
        priority: "alta",
        due_date: "2026-05-14",
        grace_date: "2026-05-15",
        calculation_basis: "20 días hábiles art. 404 LEC",
        matter_ref: "2026/0014",
        matter_title: "Reclamación ficticia, S.L.",
        notes: "Presentación LexNET; revisión previa",
      },
    ]);

    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("UID:lexora-due-dl-test-1@lexora.app");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260514");
    expect(ics).toContain("TRIGGER:-P3D");
    expect(ics).toContain("TRIGGER:-P1D");
    expect(ics).toContain("UID:lexora-grace-dl-test-1@lexora.app");
    expect(ics).toContain("DTSTART:20260515T090000");
    expect(ics).toContain("DTEND:20260515T150000");
    expect(ics).toContain("TRIGGER:-PT2H");
    expect(ics).toContain("BEGIN:VALARM");
    // Caracteres especiales escapados conforme a RFC 5545
    expect(ics).toContain("\\;");
    expect(ics).toContain("\\,");
  });

  it("no genera evento de gracia cuando grace_date es null", () => {
    const ics = buildDeadlinesCalendarIcs([
      {
        id: "dl-task-1",
        title: "Llamar al procurador",
        item_type: "tarea",
        priority: "media",
        due_date: "2026-06-02",
        grace_date: null,
        calculation_basis: "",
        matter_ref: "2026/0015",
        matter_title: "Procedimiento ejemplo",
        notes: "",
      },
    ]);

    expect(ics).toContain("UID:lexora-due-dl-task-1@lexora.app");
    expect(ics).not.toContain("UID:lexora-grace-dl-task-1@lexora.app");
  });
});
