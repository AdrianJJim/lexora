import { describe, expect, it } from "vitest";
import {
  buildHighlightedSnippet,
  collectDescendantFolderIds,
  getFolderBreadcrumb,
  getFolderDepth,
  getFolderPathString,
  matchesDocumentQuery,
  parseAdvancedDocumentQuery,
} from "@/lib/documents/search";
import { buildZipArchive } from "@/lib/documents/zip";
import {
  computeSha256Hex,
  extractEmlText,
} from "@/lib/documents/extract-text";
import type { DocumentFolder } from "@/types/database";

describe("Advanced document text search & highlighting", () => {
  it("supports quoted exact phrases, OR operator, exclusions (-word), accents and Spanish plurals", () => {
    const sample =
      "Resolución judicial sobre despido disciplinario por bajo rendimiento laboral. Se aportan facturas impagadas y contrato.";

    const phraseQuery = parseAdvancedDocumentQuery('"rendimiento laboral"');
    expect(matchesDocumentQuery(sample, phraseQuery)).toBe(true);
    expect(
      matchesDocumentQuery(
        "rendimiento en el ámbito laboral",
        phraseQuery
      )
    ).toBe(false);

    const orQuery = parseAdvancedDocumentQuery("hipoteca OR despido");
    expect(matchesDocumentQuery(sample, orQuery)).toBe(true);

    const excludeQuery = parseAdvancedDocumentQuery("despido -contrato");
    expect(matchesDocumentQuery(sample, excludeQuery)).toBe(false);

    const accentPluralQuery = parseAdvancedDocumentQuery("resolucion factura");
    expect(matchesDocumentQuery(sample, accentPluralQuery)).toBe(true);
  });

  it("builds a centered snippet with highlighted matching segments", () => {
    const text =
      "En Sevilla a 10 de febrero. Se analiza la carta de despido por disminución voluntaria del rendimiento continuado en la empresa.";
    const parsed = parseAdvancedDocumentQuery("rendimiento");
    const segments = buildHighlightedSnippet(text, parsed, 90);

    expect(segments.some((s) => s.highlight)).toBe(true);
    const highlighted = segments
      .filter((s) => s.highlight)
      .map((s) => s.text.toLowerCase())
      .join("");
    expect(highlighted).toContain("rendimiento");
  });
});

describe("Hierarchical document folders", () => {
  const folders: DocumentFolder[] = [
    {
      id: "f1",
      user_id: "u1",
      matter_id: "m1",
      parent_id: null,
      name: "02. Escritos",
      position: 0,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    {
      id: "f2",
      user_id: "u1",
      matter_id: "m1",
      parent_id: "f1",
      name: "Demanda",
      position: 1,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    {
      id: "f3",
      user_id: "u1",
      matter_id: "m1",
      parent_id: "f2",
      name: "Anexos",
      position: 2,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ];

  it("computes depth, breadcrumbs, full path and descendant IDs", () => {
    expect(getFolderDepth("f3", folders)).toBe(3);
    expect(getFolderBreadcrumb("f3", folders).map((f) => f.id)).toEqual([
      "f1",
      "f2",
      "f3",
    ]);
    expect(getFolderPathString("f3", folders)).toBe(
      "02. Escritos / Demanda / Anexos"
    );
    expect(Array.from(collectDescendantFolderIds("f1", folders))).toEqual([
      "f1",
      "f2",
      "f3",
    ]);
  });
});

describe("ZIP archive builder & EML/SHA-256 utilities", () => {
  it("builds a valid PKZIP buffer preserving UTF-8 folder paths and deduplicating names", () => {
    const zip = buildZipArchive([
      {
        path: "02. Escritos/Resolución.txt",
        data: Buffer.from("Contenido de prueba repetido ".repeat(20), "utf-8"),
      },
      {
        path: "02. Escritos/Resolución.txt",
        data: Buffer.from("Segunda versión del archivo", "utf-8"),
      },
    ]);

    // Local File Header magic PK\x03\x04
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    // End of Central Directory signature PK\x05\x06 at tail
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    // 2 entries recorded in EOCD
    expect(zip.readUInt16LE(zip.length - 12)).toBe(2);
    expect(zip.toString("utf-8")).toContain("Resolución (2).txt");
  });

  it("extracts readable text from .eml emails and computes deterministic SHA-256", () => {
    const eml = Buffer.from(
      "From: letrado@example.com\r\nTo: cliente@example.com\r\nSubject: Requerimiento previo\r\nDate: Mon, 12 Jan 2026 10:00:00 +0100\r\n\r\nBuenos días,\r\nAdjuntamos borrador del contrato.",
      "utf-8"
    );
    const extracted = extractEmlText(eml);
    expect(extracted).toContain("Asunto: Requerimiento previo");
    expect(extracted).toContain("De: letrado@example.com");
    expect(extracted).toContain("Adjuntamos borrador del contrato.");

    const hashA = computeSha256Hex(eml);
    const hashB = computeSha256Hex(eml);
    expect(hashA).toHaveLength(64);
    expect(hashA).toBe(hashB);
  });
});
