import { normalizePhone, normalizeSearchText } from "@/lib/crm/constants";
import { normalizeSpanishTaxId } from "@/lib/validation/spanish-tax-id";
import type { MatterStatus } from "@/types/database";

export type ConflictSeverity = "high" | "medium" | "info";

export interface ConflictMatch {
  id: string;
  severity: ConflictSeverity;
  kind:
    | "client_is_opposing_party"
    | "client_is_opposing_counsel"
    | "opposing_is_client"
    | "opposing_counsel_is_client"
    | "duplicate_client_contact"
    | "repeat_opposing_party";
  title: string;
  detail: string;
  href: string;
  referenceLabel?: string;
}

export interface ConflictClientRow {
  id: string;
  full_name: string;
  tax_id: string;
  email: string;
  phone: string;
  status: string;
}

export interface ConflictMatterRow {
  id: string;
  client_id: string;
  reference_number: string;
  title: string;
  status: MatterStatus;
  opposing_party: string;
  opposing_counsel: string;
}

export interface ConflictCheckInput {
  candidateName?: string;
  candidateTaxId?: string;
  candidateEmail?: string;
  candidatePhone?: string;
  opposingParty?: string;
  opposingCounsel?: string;
  excludeClientId?: string;
  excludeMatterId?: string;
}

const CORPORATE_SUFFIX_REGEX =
  /\b(s\.?l\.?u\.?|s\.?l\.?|s\.?a\.?u\.?|s\.?a\.?|s\.?coop\.?|c\.?b\.?|sociedad limitada|sociedad anonima|abogados|asociados)\b/gi;

const STOP_WORDS = new Set([
  "de",
  "del",
  "la",
  "las",
  "los",
  "el",
  "y",
  "en",
  "don",
  "dona",
  "sr",
  "sra",
]);

export function normalizeLegalEntityName(raw: string): string {
  return normalizeSearchText(raw)
    .replace(CORPORATE_SUFFIX_REGEX, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(raw: string): string[] {
  return normalizeLegalEntityName(raw)
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

export function namesLikelyMatch(a: string, b: string): boolean {
  const normA = normalizeLegalEntityName(a);
  const normB = normalizeLegalEntityName(b);
  if (!normA || !normB) return false;
  if (normA.length < 4 || normB.length < 4) return false;

  if (normA === normB) return true;
  if (normA.length >= 6 && normB.includes(normA)) return true;
  if (normB.length >= 6 && normA.includes(normB)) return true;

  const tokensA = significantTokens(a);
  const tokensB = significantTokens(b);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const setB = new Set(tokensB);
    const shared = tokensA.filter((t) => setB.has(t));
    if (shared.length >= Math.min(2, Math.min(tokensA.length, tokensB.length))) {
      return true;
    }
  }

  return false;
}

export function findConflicts(
  input: ConflictCheckInput,
  clients: ConflictClientRow[],
  matters: ConflictMatterRow[]
): ConflictMatch[] {
  const matches: ConflictMatch[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: ConflictMatch) => {
    if (seenKeys.has(item.id)) return;
    seenKeys.add(item.id);
    matches.push(item);
  };

  const clientMap = new Map(clients.map((c) => [c.id, c]));

  const candName = (input.candidateName ?? "").trim();
  const candTaxId = normalizeSpanishTaxId(input.candidateTaxId ?? "");
  const candEmail = (input.candidateEmail ?? "").trim().toLowerCase();
  const candPhone = normalizePhone(input.candidatePhone ?? "");
  const oppParty = (input.opposingParty ?? "").trim();
  const oppCounsel = (input.opposingCounsel ?? "").trim();

  // 1. Comprobar nombre del candidato/cliente contra partes contrarias y letrados contrarios
  if (candName.length >= 4) {
    for (const matter of matters) {
      if (input.excludeMatterId && matter.id === input.excludeMatterId) continue;
      const matterClientName = clientMap.get(matter.client_id)?.full_name ?? "un cliente";

      if (
        matter.opposing_party &&
        namesLikelyMatch(candName, matter.opposing_party)
      ) {
        pushUnique({
          id: `c-opp-${matter.id}`,
          severity: "high",
          kind: "client_is_opposing_party",
          title: `Posible conflicto de intereses con exp. ${matter.reference_number}`,
          detail: `"${matter.opposing_party}" figura como parte contraria frente a ${matterClientName} en "${matter.title}".`,
          href: `/app/expedientes/${matter.id}`,
          referenceLabel: matter.reference_number,
        });
      }

      if (
        matter.opposing_counsel &&
        namesLikelyMatch(candName, matter.opposing_counsel)
      ) {
        pushUnique({
          id: `c-cou-${matter.id}`,
          severity: "high",
          kind: "client_is_opposing_counsel",
          title: `Coincidencia con letrado contrario (${matter.reference_number})`,
          detail: `"${matter.opposing_counsel}" consta como letrado contrario en "${matter.title}".`,
          href: `/app/expedientes/${matter.id}`,
          referenceLabel: matter.reference_number,
        });
      }
    }
  }

  // 2. Comprobar candidato (nombre, NIF, email, teléfono) contra clientes existentes
  for (const client of clients) {
    if (input.excludeClientId && client.id === input.excludeClientId) continue;

    const sameTax =
      candTaxId.length >= 5 &&
      normalizeSpanishTaxId(client.tax_id) === candTaxId;
    const sameEmail =
      candEmail.length >= 5 &&
      client.email.trim().toLowerCase() === candEmail;
    const samePhone =
      candPhone.length >= 6 &&
      normalizePhone(client.phone).includes(candPhone);
    const sameName =
      candName.length >= 4 && namesLikelyMatch(candName, client.full_name);

    if (sameTax || sameEmail || samePhone || sameName) {
      const reasons: string[] = [];
      if (sameTax) reasons.push(`DNI/CIF ${client.tax_id}`);
      if (sameEmail) reasons.push(`correo ${client.email}`);
      if (samePhone) reasons.push(`teléfono ${client.phone}`);
      if (sameName) reasons.push("nombre similar");

      pushUnique({
        id: `dup-c-${client.id}`,
        severity: sameTax || sameEmail ? "high" : "medium",
        kind: "duplicate_client_contact",
        title: `Coincide con el cliente existente ${client.full_name}`,
        detail: `Coincidencia por ${reasons.join(", ")}. Revisa su ficha antes de duplicar datos.`,
        href: `/app/clientes/${client.id}`,
      });
    }

    // 3. Comprobar Parte Contraria del nuevo expediente contra clientes del despacho
    if (oppParty.length >= 4 && namesLikelyMatch(oppParty, client.full_name)) {
      pushUnique({
        id: `opp-c-${client.id}`,
        severity: "high",
        kind: "opposing_is_client",
        title: `Conflicto: "${oppParty}" ya es cliente del despacho`,
        detail: `La parte contraria coincide con la ficha de ${client.full_name} (${client.tax_id || "sin NIF"}). Revisa el art. 13.4 del Código Deontológico.`,
        href: `/app/clientes/${client.id}`,
      });
    }

    if (
      oppCounsel.length >= 4 &&
      namesLikelyMatch(oppCounsel, client.full_name)
    ) {
      pushUnique({
        id: `cou-c-${client.id}`,
        severity: "high",
        kind: "opposing_counsel_is_client",
        title: `Alerta: letrado contrario coincide con cliente ${client.full_name}`,
        detail: `"${oppCounsel}" coincide con una ficha activa del despacho.`,
        href: `/app/clientes/${client.id}`,
      });
    }
  }

  // 4. Comprobar si la misma Parte Contraria ya aparece en otro expediente (informativo)
  if (oppParty.length >= 4) {
    for (const matter of matters) {
      if (input.excludeMatterId && matter.id === input.excludeMatterId) continue;
      if (
        matter.opposing_party &&
        namesLikelyMatch(oppParty, matter.opposing_party)
      ) {
        const otherClient =
          clientMap.get(matter.client_id)?.full_name ?? "otro cliente";
        pushUnique({
          id: `rep-opp-${matter.id}`,
          severity: "info",
          kind: "repeat_opposing_party",
          title: `Misma parte contraria en exp. ${matter.reference_number}`,
          detail: `"${matter.opposing_party}" también es parte contraria en "${matter.title}" (cliente: ${otherClient}).`,
          href: `/app/expedientes/${matter.id}`,
          referenceLabel: matter.reference_number,
        });
      }
    }
  }

  // Ordenar: high -> medium -> info
  const order: Record<ConflictSeverity, number> = { high: 0, medium: 1, info: 2 };
  return matches.sort((a, b) => order[a.severity] - order[b.severity]);
}
