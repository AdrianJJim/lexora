import type { Deadline } from "@/types/database";

export interface IcsDeadlineItem extends Pick<
  Deadline,
  | "id"
  | "title"
  | "item_type"
  | "due_date"
  | "grace_date"
  | "priority"
  | "notes"
  | "calculation_basis"
> {
  matter_ref?: string;
  matter_title?: string;
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function compactDate(iso: string): string {
  return iso.replace(/-/g, "").slice(0, 8);
}

function addOneDayCompact(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

function formatUtcStamp(date: Date = new Date()): string {
  return date.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
}

function foldIcsLine(line: string): string {
  if (line.length <= 74) return line;
  const parts: string[] = [];
  let cursor = 0;
  while (cursor < line.length) {
    const chunkLen = cursor === 0 ? 74 : 73;
    const slice = line.slice(cursor, cursor + chunkLen);
    parts.push(cursor === 0 ? slice : ` ${slice}`);
    cursor += chunkLen;
  }
  return parts.join("\r\n");
}

export function buildDeadlinesCalendarIcs(
  items: IcsDeadlineItem[],
  calendarName = "Lexora - Plazos y Citas"
): string {
  const stamp = formatUtcStamp();
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lexora CRM//Plazos LEC//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const item of items) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.due_date)) continue;

    const matterLabel = item.matter_ref
      ? `[${item.matter_ref}${item.matter_title ? ` · ${item.matter_title}` : ""}] `
      : "";
    const kindPrefix = item.item_type === "plazo" ? "PLAZO" : "TAREA";
    const summary = `${kindPrefix}: ${matterLabel}${item.title}`;

    const descParts = [
      item.matter_ref ? `Expediente: ${item.matter_ref}` : null,
      `Prioridad: ${item.priority}`,
      item.calculation_basis ? `Cómputo: ${item.calculation_basis}` : null,
      item.notes ? `Notas: ${item.notes}` : null,
    ].filter(Boolean);

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:lexora-due-${item.id}@lexora.app`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${compactDate(item.due_date)}`);
    lines.push(`DTEND;VALUE=DATE:${addOneDayCompact(item.due_date)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    }
    lines.push("BEGIN:VALARM");
    lines.push("TRIGGER:-P3D");
    lines.push("ACTION:DISPLAY");
    lines.push(`DESCRIPTION:${escapeIcsText(`En 3 días vence: ${item.title}`)}`);
    lines.push("END:VALARM");
    lines.push("BEGIN:VALARM");
    lines.push("TRIGGER:-P1D");
    lines.push("ACTION:DISPLAY");
    lines.push(`DESCRIPTION:${escapeIcsText(`Mañana vence: ${item.title}`)}`);
    lines.push("END:VALARM");
    lines.push("END:VEVENT");

    // Incluir evento específico del día de gracia hasta las 15:00 h (art. 135.5 LEC)
    if (
      item.grace_date &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.grace_date)
    ) {
      const gDate = compactDate(item.grace_date);
      lines.push("BEGIN:VEVENT");
      lines.push(`UID:lexora-grace-${item.id}@lexora.app`);
      lines.push(`DTSTAMP:${stamp}`);
      lines.push(`DTSTART:${gDate}T090000`);
      lines.push(`DTEND:${gDate}T150000`);
      lines.push(
        `SUMMARY:${escapeIcsText(`DÍA DE GRACIA (15:00h): ${matterLabel}${item.title}`)}`
      );
      lines.push(
        `DESCRIPTION:${escapeIcsText("Presentación admisible hasta las 15:00 h conforme al art. 135.5 LEC.")}`
      );
      lines.push("BEGIN:VALARM");
      lines.push("TRIGGER:-PT2H");
      lines.push("ACTION:DISPLAY");
      lines.push(
        `DESCRIPTION:${escapeIcsText(`Fin del día de gracia a las 15:00: ${item.title}`)}`
      );
      lines.push("END:VALARM");
      lines.push("END:VEVENT");
    }
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function downloadIcsContent(filename: string, content: string): void {
  const blob = new Blob([content], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}
