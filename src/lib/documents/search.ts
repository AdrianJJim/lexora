import { normalizeSearchText } from "@/lib/crm/constants";
import type { DocumentFolder } from "@/types/database";

export interface ParsedDocumentQuery {
  raw: string;
  /** Ramas OR: basta con que se cumpla una rama; dentro de cada rama deben aparecer todos sus términos/frases */
  orBranches: Array<{
    terms: string[];
    phrases: string[];
  }>;
  /** Términos excluidos con guion (-palabra) */
  excludedTerms: string[];
  /** Términos y frases positivas para resaltar en el fragmento */
  highlightTokens: string[];
}

/**
 * Genera variantes básicas de singular/plural en español para una palabra normalizada
 * (ej. "resoluciones" <-> "resolucion", "facturas" <-> "factura").
 */
export function spanishWordStemVariants(word: string): string[] {
  const clean = normalizeSearchText(word);
  if (clean.length < 3) return [clean];
  const variants = new Set<string>([clean]);

  if (clean.endsWith("ces") && clean.length >= 5) {
    variants.add(`${clean.slice(0, -3)}z`);
  } else if (clean.endsWith("es") && clean.length >= 5) {
    variants.add(clean.slice(0, -2));
    variants.add(clean.slice(0, -1));
  } else if (clean.endsWith("s") && clean.length >= 4) {
    variants.add(clean.slice(0, -1));
  } else {
    variants.add(`${clean}s`);
    variants.add(`${clean}es`);
  }

  return Array.from(variants);
}

/**
 * Parsea búsquedas con:
 *  - "frase exacta" entre comillas
 *  - OR entre dos palabras o bloques
 *  - -palabra para excluir
 */
export function parseAdvancedDocumentQuery(
  rawQuery: string
): ParsedDocumentQuery {
  const raw = rawQuery.trim();
  if (!raw) {
    return {
      raw: "",
      orBranches: [],
      excludedTerms: [],
      highlightTokens: [],
    };
  }

  const excludedTerms: string[] = [];
  const highlightSet = new Set<string>();

  // Separar primero por operador OR (respetando comillas)
  const rawBranches: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }
    if (
      !inQuotes &&
      /\s/.test(raw[i - 1] ?? "") &&
      raw.slice(i, i + 2) === "OR" &&
      /\s/.test(raw[i + 2] ?? "")
    ) {
      rawBranches.push(current.trim());
      current = "";
      i += 1;
      continue;
    }
    current += ch;
  }
  if (current.trim()) rawBranches.push(current.trim());

  const orBranches: Array<{ terms: string[]; phrases: string[] }> = [];

  for (const branchRaw of rawBranches) {
    const phrases: string[] = [];
    const terms: string[] = [];

    // Extraer "frases exactas" (y -"frases excluidas")
    const withoutPhrases = branchRaw.replace(
      /(-?)"([^"]+)"/g,
      (_match, minus: string, inner: string) => {
        const norm = normalizeSearchText(inner);
        if (norm) {
          if (minus === "-") {
            excludedTerms.push(norm);
          } else {
            phrases.push(norm);
            highlightSet.add(norm);
          }
        }
        return " ";
      }
    );

    const words = withoutPhrases.split(/\s+/).filter(Boolean);
    for (const w of words) {
      if (w.startsWith("-") && w.length > 1) {
        const ex = normalizeSearchText(w.slice(1));
        if (ex) excludedTerms.push(ex);
      } else {
        const norm = normalizeSearchText(w);
        if (norm) {
          terms.push(norm);
          highlightSet.add(norm);
        }
      }
    }

    if (phrases.length > 0 || terms.length > 0) {
      orBranches.push({ terms, phrases });
    }
  }

  return {
    raw,
    orBranches,
    excludedTerms,
    highlightTokens: Array.from(highlightSet).sort(
      (a, b) => b.length - a.length
    ),
  };
}

function haystackHasWord(normalizedHaystack: string, word: string): boolean {
  const variants = spanishWordStemVariants(word);
  return variants.some((v) => normalizedHaystack.includes(v));
}

export function matchesDocumentQuery(
  rawHaystack: string,
  parsed: ParsedDocumentQuery
): boolean {
  if (!parsed.raw) return true;
  const hay = normalizeSearchText(rawHaystack);

  // Cualquier término excluido descarta el documento
  for (const ex of parsed.excludedTerms) {
    if (ex.includes(" ")) {
      if (hay.includes(ex)) return false;
    } else if (haystackHasWord(hay, ex)) {
      return false;
    }
  }

  if (parsed.orBranches.length === 0) return true;

  // Debe coincidir al menos una rama OR
  return parsed.orBranches.some((branch) => {
    const allPhrasesOk = branch.phrases.every((p) => hay.includes(p));
    if (!allPhrasesOk) return false;
    return branch.terms.every((t) => haystackHasWord(hay, t));
  });
}

export interface SnippetSegment {
  text: string;
  highlight: boolean;
}

/**
 * Extrae un fragmento centrado alrededor de la primera coincidencia y devuelve
 * segmentos listos para resaltar sin HTML sin escapar.
 */
export function buildHighlightedSnippet(
  rawText: string,
  parsed: ParsedDocumentQuery,
  maxLength = 175
): SnippetSegment[] {
  const clean = rawText.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const normClean = normalizeSearchText(clean);
  let bestIdx = -1;

  for (const token of parsed.highlightTokens) {
    const variants = token.includes(" ")
      ? [token]
      : spanishWordStemVariants(token);
    for (const v of variants) {
      const idx = normClean.indexOf(v);
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
      }
    }
  }

  let sliceStart = 0;
  if (bestIdx !== -1) {
    sliceStart = Math.max(0, bestIdx - 48);
  }
  const sliceEnd = Math.min(clean.length, sliceStart + maxLength);
  const snippet = `${sliceStart > 0 ? "…" : ""}${clean.slice(
    sliceStart,
    sliceEnd
  )}${sliceEnd < clean.length ? "…" : ""}`;

  if (parsed.highlightTokens.length === 0) {
    return [{ text: snippet, highlight: false }];
  }

  // Encontrar intervalos de resaltado sobre copia normalizada de longitud equivalente
  // (en español NFD elimina marcas combinadas; construimos mapa de índices carácter a carácter)
  const charMap: number[] = [];
  let normSnippet = "";
  for (let i = 0; i < snippet.length; i++) {
    const normChar = snippet[i]
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    for (let k = 0; k < normChar.length; k++) {
      normSnippet += normChar[k];
      charMap.push(i);
    }
  }

  const mask = new Array<boolean>(snippet.length).fill(false);
  const searchTargets = new Set<string>();
  for (const tok of parsed.highlightTokens) {
    if (tok.includes(" ")) {
      searchTargets.add(tok);
    } else {
      for (const v of spanishWordStemVariants(tok)) {
        if (v.length >= 2) searchTargets.add(v);
      }
    }
  }

  for (const target of searchTargets) {
    let from = 0;
    while (from < normSnippet.length) {
      const idx = normSnippet.indexOf(target, from);
      if (idx === -1) break;
      const origStart = charMap[idx];
      const origEnd = charMap[Math.min(idx + target.length - 1, charMap.length - 1)];
      for (let p = origStart; p <= origEnd; p++) {
        mask[p] = true;
      }
      from = idx + Math.max(1, target.length);
    }
  }

  const segments: SnippetSegment[] = [];
  let segStart = 0;
  for (let i = 1; i <= snippet.length; i++) {
    if (i === snippet.length || mask[i] !== mask[segStart]) {
      segments.push({
        text: snippet.slice(segStart, i),
        highlight: mask[segStart],
      });
      segStart = i;
    }
  }

  return segments;
}

export const MAX_FOLDER_DEPTH = 8;

export function getFolderDepth(
  folderId: string | null | undefined,
  folders: Pick<DocumentFolder, "id" | "parent_id">[]
): number {
  if (!folderId) return 0;
  const byId = new Map(folders.map((f) => [f.id, f]));
  let depth = 0;
  let cursor: string | null | undefined = folderId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const node = byId.get(cursor);
    if (!node) break;
    depth++;
    cursor = node.parent_id;
  }
  return depth;
}

export function getFolderBreadcrumb(
  folderId: string | null | undefined,
  folders: DocumentFolder[]
): DocumentFolder[] {
  if (!folderId) return [];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: DocumentFolder[] = [];
  let cursor: string | null | undefined = folderId;
  const visited = new Set<string>();
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const node = byId.get(cursor);
    if (!node) break;
    chain.unshift(node);
    cursor = node.parent_id;
  }
  return chain;
}

export function getFolderPathString(
  folderId: string | null | undefined,
  folders: DocumentFolder[]
): string {
  const chain = getFolderBreadcrumb(folderId, folders);
  return chain.map((f) => f.name).join(" / ");
}

export function collectDescendantFolderIds(
  rootFolderId: string,
  folders: Pick<DocumentFolder, "id" | "parent_id">[]
): Set<string> {
  const result = new Set<string>([rootFolderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of folders) {
      if (f.parent_id && result.has(f.parent_id) && !result.has(f.id)) {
        result.add(f.id);
        changed = true;
      }
    }
  }
  return result;
}
