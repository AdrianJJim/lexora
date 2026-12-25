import type { ClientStatus, ContactType, MatterStatus } from "@/types/database";
import { normalizeSpanishTaxId } from "@/lib/validation/spanish-tax-id";

export type ConflictLevel = "ALTO" | "REVISAR" | "SIN_COINCIDENCIAS";

export interface ConflictClientMatch {
  id: string;
  full_name: string;
  tax_id: string;
  status: ClientStatus;
  city: string;
  match_reason: string;
  href: string;
}

export interface ConflictOpposingMatch {
  matter_id: string;
  reference_number: string;
  title: string;
  status: MatterStatus;
  role: "Parte contraria" | "Letrado contrario";
  matched_name: string;
  client_name: string;
  href: string;
}

export interface ConflictContactMatch {
  id: string;
  full_name: string;
  contact_type: ContactType;
  organization: string;
  tax_id: string;
  match_reason: string;
  href: string;
}

export interface ConflictCheckResult {
  level: ConflictLevel;
  query: string;
  taxIdQuery: string;
  asClient: ConflictClientMatch[];
  asOpposing: ConflictOpposingMatch[];
  inContacts: ConflictContactMatch[];
}

export interface ConflictSourceClient {
  id: string;
  full_name: string;
  tax_id: string;
  status: ClientStatus;
  city: string;
  deleted_at?: string | null;
}

export interface ConflictSourceMatter {
  id: string;
  client_id: string;
  reference_number: string;
  title: string;
  status: MatterStatus;
  opposing_party: string;
  opposing_counsel: string;
}

export interface ConflictSourceContact {
  id: string;
  full_name: string;
  contact_type: ContactType;
  organization: string;
  tax_id: string;
  deleted_at?: string | null;
}

const CORPORATE_SUFFIX_RE =
  /\b(s\.?\s*l\.?\s*u\.?|s\.?\s*l\.?\s*p\.?|s\.?\s*l\.?|s\.?\s*a\.?\s*u\.?|s\.?\s*a\.?|s\.?\s*c\.?\s*a\.?|s\.?\s*c\.?|s\.?\s*c\.?\s*p\.?|c\.?\s*b\.?|a\.?\s*i\.?\s*e\.?|sociedad\s+limitada|sociedad\s+anonima|d\.?|dna\.?|dña\.?|don|dona)\b/gi;

export function normalizeConflictName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(CORPORATE_SUFFIX_RE, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function namesMatchForConflict(a: string, b: string): boolean {
  const na = normalizeConflictName(a);
  const nb = normalizeConflictName(b);
  if (!na || !nb || na.length < 3 || nb.length < 3) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.includes(na)) return true;
  if (nb.length >= 4 && na.includes(nb)) return true;

  const tokensA = na.split(" ").filter((t) => t.length >= 3);
  const tokensB = nb.split(" ").filter((t) => t.length >= 3);
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const shared = tokensA.filter((t) => tokensB.includes(t));
    if (shared.length >= 2 && shared.length >= Math.min(tokensA.length, tokensB.length)) {
      return true;
    }
  }
  return false;
}

/**
 * Comprobación manual de conflicto de intereses con el formato de 3 columnas
 * de Despachator:
 *   1. Como cliente
 *   2. Como parte contraria (con el expediente donde figura)
 *   3. En contactos
 * Nivel superior:
 *   - ALTO: figura como parte contraria en algún expediente o en contactos de tipo contrario.
 *   - REVISAR: ya es o fue cliente o figura en contactos profesionales.
 *   - SIN_COINCIDENCIAS: ninguna coincidencia.
 */
export function checkConflictOfInterest(
  input: {
    query?: string;
    taxId?: string;
    excludeClientId?: string;
  },
  clients: ConflictSourceClient[],
  matters: ConflictSourceMatter[],
  contacts: ConflictSourceContact[]
): ConflictCheckResult {
  const rawQuery = (input.query ?? "").trim();
  const rawTax = normalizeSpanishTaxId(input.taxId ?? "");
  // Si el usuario metió un NIF directamente en el campo de búsqueda único, detectarlo también
  const inferredTax =
    !rawTax && /^[A-Z0-9]{8,10}$/i.test(rawQuery.replace(/[\s-]/g, "")) && /\d{5}/.test(rawQuery)
      ? normalizeSpanishTaxId(rawQuery)
      : rawTax;

  const clientNameMap = new Map(clients.map((c) => [c.id, c.full_name]));
  const asClient: ConflictClientMatch[] = [];
  const asOpposing: ConflictOpposingMatch[] = [];
  const inContacts: ConflictContactMatch[] = [];

  if (!rawQuery && !inferredTax) {
    return {
      level: "SIN_COINCIDENCIAS",
      query: rawQuery,
      taxIdQuery: inferredTax,
      asClient,
      asOpposing,
      inContacts,
    };
  }

  for (const c of clients) {
    if (c.deleted_at) continue;
    if (input.excludeClientId && c.id === input.excludeClientId) continue;

    const cTax = normalizeSpanishTaxId(c.tax_id || "");
    const taxMatch = Boolean(inferredTax && cTax && inferredTax === cTax);
    const nameMatch = Boolean(rawQuery && namesMatchForConflict(rawQuery, c.full_name));

    if (taxMatch || nameMatch) {
      asClient.push({
        id: c.id,
        full_name: c.full_name,
        tax_id: c.tax_id,
        status: c.status,
        city: c.city,
        match_reason: taxMatch ? "Coincidencia exacta de NIF/CIF" : "Coincidencia por nombre",
        href: `/app/clientes/${c.id}`,
      });
    }
  }

  for (const m of matters) {
    if (rawQuery && m.opposing_party && namesMatchForConflict(rawQuery, m.opposing_party)) {
      asOpposing.push({
        matter_id: m.id,
        reference_number: m.reference_number,
        title: m.title,
        status: m.status,
        role: "Parte contraria",
        matched_name: m.opposing_party,
        client_name: clientNameMap.get(m.client_id) ?? "Cliente del despacho",
        href: `/app/expedientes/${m.id}`,
      });
    } else if (
      rawQuery &&
      m.opposing_counsel &&
      namesMatchForConflict(rawQuery, m.opposing_counsel)
    ) {
      asOpposing.push({
        matter_id: m.id,
        reference_number: m.reference_number,
        title: m.title,
        status: m.status,
        role: "Letrado contrario",
        matched_name: m.opposing_counsel,
        client_name: clientNameMap.get(m.client_id) ?? "Cliente del despacho",
        href: `/app/expedientes/${m.id}`,
      });
    }
  }

  for (const ct of contacts) {
    if (ct.deleted_at) continue;
    const ctTax = normalizeSpanishTaxId(ct.tax_id || "");
    const taxMatch = Boolean(inferredTax && ctTax && inferredTax === ctTax);
    const nameMatch = Boolean(
      rawQuery &&
        (namesMatchForConflict(rawQuery, ct.full_name) ||
          (ct.organization && namesMatchForConflict(rawQuery, ct.organization)))
    );

    if (taxMatch || nameMatch) {
      inContacts.push({
        id: ct.id,
        full_name: ct.full_name,
        contact_type: ct.contact_type,
        organization: ct.organization,
        tax_id: ct.tax_id,
        match_reason: taxMatch ? "Coincidencia de NIF/CIF" : "Coincidencia por nombre/entidad",
        href: `/app/contactos?q=${encodeURIComponent(ct.full_name)}`,
      });
    }
  }

  const hasHighRiskContact = inContacts.some(
    (c) =>
      c.contact_type === "parte_contraria" ||
      c.contact_type === "abogado_contrario"
  );

  let level: ConflictLevel = "SIN_COINCIDENCIAS";
  if (asOpposing.length > 0 || hasHighRiskContact) {
    level = "ALTO";
  } else if (asClient.length > 0 || inContacts.length > 0) {
    level = "REVISAR";
  }

  return {
    level,
    query: rawQuery,
    taxIdQuery: inferredTax,
    asClient,
    asOpposing,
    inContacts,
  };
}
