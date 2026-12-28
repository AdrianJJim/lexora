import { buildZipArchive, type ZipEntryInput } from "@/lib/documents/zip";
import {
  buildDocxFromText,
  readZipEntries,
} from "@/lib/templates/docx";
import type { Profile } from "@/types/database";

export interface DocxCorrectionPatch {
  issueId: string;
  originalExcerpt: string;
  replacementText: string;
}

export interface DocxPatchResult {
  buffer: Buffer;
  mode: "ooxml_preserved" | "generated_from_text";
  appliedCount: number;
  skippedIssueIds: string[];
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function isWordXmlPart(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower === "word/document.xml" ||
    /^word\/header\d*\.xml$/.test(lower) ||
    /^word\/footer\d*\.xml$/.test(lower)
  );
}

/**
 * Aplica un reemplazo de texto literal dentro de un párrafo OOXML (<w:p>)
 * incluso cuando Word dividió el fragmento en varios nodos <w:r><w:t>,
 * preservando estilos, negritas, tablas, cabeceras y pies de página.
 */
function replaceExcerptInParagraphXml(
  paragraphXml: string,
  originalExcerpt: string,
  replacementText: string
): { xml: string; replaced: boolean } {
  if (!originalExcerpt.trim()) return { xml: paragraphXml, replaced: false };

  interface TNode {
    matchStart: number;
    matchEnd: number;
    openTag: string;
    plainText: string;
    plainStart: number;
    plainEnd: number;
  }

  const nodes: TNode[] = [];
  const tRegex = /(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g;
  let m: RegExpExecArray | null;
  let combined = "";

  while ((m = tRegex.exec(paragraphXml)) !== null) {
    const plain = decodeXmlEntities(m[2] ?? "");
    const plainStart = combined.length;
    combined += plain;
    nodes.push({
      matchStart: m.index,
      matchEnd: m.index + m[0].length,
      openTag: m[1],
      plainText: plain,
      plainStart,
      plainEnd: combined.length,
    });
  }

  if (nodes.length === 0) return { xml: paragraphXml, replaced: false };

  const needle = originalExcerpt.trim();
  const matchIdx = combined.indexOf(needle);
  if (matchIdx === -1) {
    return { xml: paragraphXml, replaced: false };
  }

  const matchEnd = matchIdx + needle.length;
  const updatedTexts = nodes.map((n) => n.plainText);
  let firstNodeIdx = -1;
  let lastNodeIdx = -1;

  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].plainEnd > matchIdx && nodes[i].plainStart < matchEnd) {
      if (firstNodeIdx === -1) firstNodeIdx = i;
      lastNodeIdx = i;
    }
  }

  if (firstNodeIdx === -1 || lastNodeIdx === -1) {
    return { xml: paragraphXml, replaced: false };
  }

  if (firstNodeIdx === lastNodeIdx) {
    const localStart = matchIdx - nodes[firstNodeIdx].plainStart;
    const localEnd = matchEnd - nodes[firstNodeIdx].plainStart;
    const cur = updatedTexts[firstNodeIdx];
    updatedTexts[firstNodeIdx] =
      cur.slice(0, localStart) + replacementText + cur.slice(localEnd);
  } else {
    const firstLocalStart = matchIdx - nodes[firstNodeIdx].plainStart;
    const lastLocalEnd = matchEnd - nodes[lastNodeIdx].plainStart;
    updatedTexts[firstNodeIdx] =
      updatedTexts[firstNodeIdx].slice(0, firstLocalStart) + replacementText;
    for (let i = firstNodeIdx + 1; i < lastNodeIdx; i++) {
      updatedTexts[i] = "";
    }
    updatedTexts[lastNodeIdx] = updatedTexts[lastNodeIdx].slice(lastLocalEnd);
  }

  let result = "";
  let prevOffset = 0;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const newText = updatedTexts[i];
    let openTag = node.openTag;
    if (
      (newText.startsWith(" ") || newText.endsWith(" ")) &&
      !openTag.includes("xml:space")
    ) {
      openTag = '<w:t xml:space="preserve">';
    }
    const encoded = newText.includes("\n")
      ? newText
          .split(/\r?\n/)
          .map((line) => escapeXml(line))
          .join('</w:t><w:br/><w:t xml:space="preserve">')
      : escapeXml(newText);

    result +=
      paragraphXml.slice(prevOffset, node.matchStart) +
      openTag +
      encoded +
      "</w:t>";
    prevOffset = node.matchEnd;
  }
  result += paragraphXml.slice(prevOffset);
  return { xml: result, replaced: true };
}

/**
 * Genera una COPIA revisada de un archivo .docx aplicando únicamente las
 * correcciones aprobadas por el abogado. Nunca muta el Buffer original.
 */
export function patchDocxCopyWithCorrections(
  originalDocxBuffer: Buffer,
  patches: DocxCorrectionPatch[]
): DocxPatchResult {
  // Clonar defensivamente para garantizar inmutabilidad del buffer original
  const safeCopy = Buffer.from(originalDocxBuffer);
  const entries = readZipEntries(safeCopy);

  const appliedIds = new Set<string>();

  const updatedEntries: ZipEntryInput[] = entries.map((entry) => {
    if (!isWordXmlPart(entry.path)) {
      return { path: entry.path, data: Buffer.from(entry.data) };
    }

    let xml = entry.data.toString("utf-8");

    for (const patch of patches) {
      if (appliedIds.has(patch.issueId)) continue;
      let patchApplied = false;
      xml = xml.replace(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g, (pXml) => {
        if (patchApplied) return pXml;
        const res = replaceExcerptInParagraphXml(
          pXml,
          patch.originalExcerpt,
          patch.replacementText
        );
        if (res.replaced) {
          patchApplied = true;
          return res.xml;
        }
        return pXml;
      });
      if (patchApplied) {
        appliedIds.add(patch.issueId);
      }
    }

    return { path: entry.path, data: Buffer.from(xml, "utf-8") };
  });

  const skippedIssueIds = patches
    .filter((p) => !appliedIds.has(p.issueId))
    .map((p) => p.issueId);

  return {
    buffer: buildZipArchive(updatedEntries),
    mode: "ooxml_preserved",
    appliedCount: appliedIds.size,
    skippedIssueIds,
  };
}

/**
 * Para documentos cuyo original es PDF (o cuando no es posible parchear OOXML
 * directamente), genera una copia revisada en formato .docx aplicando los cambios
 * aceptados sobre el texto extraído y respetando el membrete del despacho.
 */
export async function buildRevisedDocxFromText(params: {
  title: string;
  originalText: string;
  patches: DocxCorrectionPatch[];
  firmProfile?: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
}): Promise<DocxPatchResult> {
  let revisedText = params.originalText;
  let appliedCount = 0;
  const skippedIssueIds: string[] = [];

  for (const patch of params.patches) {
    const needle = patch.originalExcerpt.trim();
    if (needle && revisedText.includes(needle)) {
      revisedText = revisedText.replace(needle, patch.replacementText);
      appliedCount++;
    } else {
      skippedIssueIds.push(patch.issueId);
    }
  }

  const buffer = await buildDocxFromText({
    title: params.title,
    bodyText: revisedText,
    firmProfile: params.firmProfile,
  });

  return {
    buffer,
    mode: "generated_from_text",
    appliedCount,
    skippedIssueIds,
  };
}
