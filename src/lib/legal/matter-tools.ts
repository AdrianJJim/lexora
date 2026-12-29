import type {
  Client,
  Matter,
  MatterFinanceEntry,
  Profile,
} from "@/types/database";
import {
  formatCurrencyEur,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_FEE_TYPE_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";

export interface MatterEconomySummary {
  totalMinutes: number;
  totalHoursDecimal: number;
  budgetedHours: number | null;
  budgetProgressPercent: number | null;
  unbilledHoursAmount: number;
  unbilledExpensesAmount: number;
  unbilledTotalAmount: number;
  billedTotalAmount: number;
  retainersTotalAmount: number;
  pendingCount: number;
}

export const DEFAULT_HOURLY_RATE_EUR = 120;

export function resolveMatterDefaultHourlyRate(
  matter?: Pick<Matter, "fee_type" | "fee_amount"> | null
): number {
  if (
    matter?.fee_type === "horas" &&
    matter.fee_amount &&
    Number(matter.fee_amount) > 0
  ) {
    return Number(matter.fee_amount);
  }
  return DEFAULT_HOURLY_RATE_EUR;
}

export function computeEntryEffectiveAmount(
  entry: MatterFinanceEntry,
  fallbackHourlyRate = 0
): number {
  if (entry.entry_type === "tiempo") {
    if (entry.amount > 0) return Math.round(entry.amount * 100) / 100;
    const rate =
      entry.hourly_rate > 0 ? entry.hourly_rate : Math.max(0, fallbackHourlyRate);
    return Math.round(((entry.minutes / 60) * rate) * 100) / 100;
  }
  return Math.round(Math.max(0, Number(entry.amount || 0)) * 100) / 100;
}

export function summarizeMatterEconomy(
  entries: MatterFinanceEntry[],
  matter?: Pick<Matter, "budgeted_hours" | "fee_type" | "fee_amount"> | null,
  fallbackHourlyRate?: number
): MatterEconomySummary {
  const fallbackRate =
    typeof fallbackHourlyRate === "number" && Number.isFinite(fallbackHourlyRate)
      ? Math.max(0, fallbackHourlyRate)
      : resolveMatterDefaultHourlyRate(matter);

  let totalMinutes = 0;
  let unbilledHoursAmount = 0;
  let unbilledExpensesAmount = 0;
  let billedTotalAmount = 0;
  let retainersTotalAmount = 0;
  let pendingCount = 0;

  for (const entry of entries) {
    const amt = computeEntryEffectiveAmount(entry, fallbackRate);
    if (entry.entry_type === "provision") {
      retainersTotalAmount += amt;
      continue;
    }

    if (entry.entry_type === "tiempo") {
      totalMinutes += Math.max(0, Number(entry.minutes || 0));
    }

    if (entry.billed) {
      billedTotalAmount += amt;
    } else if (entry.billable) {
      pendingCount++;
      if (entry.entry_type === "tiempo") {
        unbilledHoursAmount += amt;
      } else if (entry.entry_type === "gasto") {
        unbilledExpensesAmount += amt;
      }
    }
  }

  const totalHoursDecimal = Math.round((totalMinutes / 60) * 100) / 100;
  const budgeted =
    matter?.budgeted_hours && matter.budgeted_hours > 0
      ? Number(matter.budgeted_hours)
      : null;
  const budgetProgressPercent = budgeted
    ? Math.min(999, Math.round((totalHoursDecimal / budgeted) * 100))
    : null;

  const round2 = (n: number) => Math.round(n * 100) / 100;

  return {
    totalMinutes,
    totalHoursDecimal,
    budgetedHours: budgeted,
    budgetProgressPercent,
    unbilledHoursAmount: round2(unbilledHoursAmount),
    unbilledExpensesAmount: round2(unbilledExpensesAmount),
    unbilledTotalAmount: round2(unbilledHoursAmount + unbilledExpensesAmount),
    billedTotalAmount: round2(billedTotalAmount),
    retainersTotalAmount: round2(retainersTotalAmount),
    pendingCount,
  };
}

export interface MatterCleanupCandidate {
  matterId: string;
  referenceNumber: string;
  title: string;
  clientName: string;
  status: Matter["status"];
  documentsCount: number;
  reason: string;
}

export interface MatterDuplicatePair {
  older: Matter & { client_name?: string; documents_count?: number };
  newer: Matter & { client_name?: string; documents_count?: number };
  matchReason: string;
}

const INTERNAL_KEYWORDS = [
  "prueba",
  "test",
  "demo",
  "gestion interna",
  "interno",
  "borrador",
  "plantilla",
  "ejemplo",
];

function significantTitleTokens(title: string): string[] {
  const stop = new Set([
    "de",
    "del",
    "la",
    "las",
    "el",
    "los",
    "en",
    "por",
    "con",
    "contra",
    "para",
    "sobre",
    "un",
    "una",
    "juicio",
    "procedimiento",
    "reclamacion",
    "expediente",
  ]);
  return normalizeSearchText(title)
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 4 && !stop.has(tok));
}

export function detectMatterCleanupAndDuplicates(
  matters: Array<
    Matter & {
      client_name?: string;
      documents_count?: number;
      activities_count?: number;
    }
  >,
  nowIso = new Date().toISOString()
): {
  cleanupSuggestions: MatterCleanupCandidate[];
  duplicatePairs: MatterDuplicatePair[];
} {
  const activeMatters = matters.filter((m) => !m.deleted_at);
  const cleanupSuggestions: MatterCleanupCandidate[] = [];
  const nowMs = new Date(nowIso).getTime();

  for (const m of activeMatters) {
    const normTitle = normalizeSearchText(m.title);
    const docsCount = m.documents_count ?? 0;
    const actsCount = m.activities_count ?? 0;
    const ageDays = Math.floor(
      (nowMs - new Date(m.updated_at || m.created_at).getTime()) /
        (1000 * 60 * 60 * 24)
    );

    const internalKeyword = INTERNAL_KEYWORDS.find((kw) =>
      normTitle.includes(kw)
    );

    if (internalKeyword) {
      cleanupSuggestions.push({
        matterId: m.id,
        referenceNumber: m.reference_number,
        title: m.title,
        clientName: m.client_name ?? "Cliente",
        status: m.status,
        documentsCount: docsCount,
        reason: `Posible gestión interna o ficha de prueba («${internalKeyword}»).`,
      });
      continue;
    }

    if (
      !m.case_number &&
      !m.court &&
      docsCount === 0 &&
      actsCount <= 1 &&
      (m.status === "cerrado" || m.status === "archivado" || ageDays >= 60)
    ) {
      cleanupSuggestions.push({
        matterId: m.id,
        referenceNumber: m.reference_number,
        title: m.title,
        clientName: m.client_name ?? "Cliente",
        status: m.status,
        documentsCount: docsCount,
        reason:
          m.status === "cerrado" || m.status === "archivado"
            ? "Asunto cerrado/archivado sin órgano judicial, autos ni documentos."
            : `Sin órgano judicial, autos ni documentos y sin actividad desde hace ${ageDays} días.`,
      });
    }
  }

  // Detectar parejas duplicadas compatibles (conserva por defecto la ficha más antigua)
  const duplicatePairs: MatterDuplicatePair[] = [];
  const sortedByAge = [...activeMatters].sort(
    (a, b) =>
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  for (let i = 0; i < sortedByAge.length; i++) {
    for (let j = i + 1; j < sortedByAge.length; j++) {
      const older = sortedByAge[i];
      const newer = sortedByAge[j];

      const dismissedA = older.dismissed_duplicate_ids ?? [];
      const dismissedB = newer.dismissed_duplicate_ids ?? [];
      if (dismissedA.includes(newer.id) || dismissedB.includes(older.id)) {
        continue;
      }

      let matchReason = "";

      const caseA = normalizeSearchText(older.case_number || "");
      const caseB = normalizeSearchText(newer.case_number || "");
      const nigA = normalizeSearchText(older.nig || "");
      const nigB = normalizeSearchText(newer.nig || "");

      if (nigA.length >= 8 && nigA === nigB) {
        matchReason = `Mismo NIG (${older.nig})`;
      } else if (
        caseA.length >= 3 &&
        caseA === caseB &&
        (older.client_id === newer.client_id ||
          normalizeSearchText(older.court) === normalizeSearchText(newer.court))
      ) {
        matchReason = `Mismo número de autos (${older.case_number})`;
      } else if (older.client_id === newer.client_id) {
        const titleA = normalizeSearchText(older.title);
        const titleB = normalizeSearchText(newer.title);
        if (titleA === titleB) {
          matchReason = "Mismo cliente y título idéntico";
        } else {
          const toksA = significantTitleTokens(older.title);
          const toksB = new Set(significantTitleTokens(newer.title));
          const shared = toksA.filter((t) => toksB.has(t));
          const sameOpposing =
            older.opposing_party &&
            newer.opposing_party &&
            normalizeSearchText(older.opposing_party) ===
              normalizeSearchText(newer.opposing_party);

          if (shared.length >= 2 && (sameOpposing || older.jurisdiction === newer.jurisdiction)) {
            matchReason = sameOpposing
              ? `Mismo cliente, misma parte contraria (${older.opposing_party}) y asunto coincidente`
              : `Mismo cliente y asunto muy similar (${shared.slice(0, 3).join(", ")})`;
          }
        }
      }

      if (matchReason) {
        duplicatePairs.push({ older, newer, matchReason });
      }
    }
  }

  return { cleanupSuggestions, duplicatePairs };
}

export type ProceduralTemplateId =
  | "personacion_impulso"
  | "aportacion_documental"
  | "suspension_vista"
  | "ejecucion_costas";

export interface ProceduralTemplateOption {
  id: ProceduralTemplateId;
  label: string;
  description: string;
}

export const PROCEDURAL_TEMPLATES: ProceduralTemplateOption[] = [
  {
    id: "personacion_impulso",
    label: "Escrito de personación / impulso procesal",
    description:
      "Comparecencia con procurador y letrado solicitando impulso o copia de lo actuado.",
  },
  {
    id: "aportacion_documental",
    label: "Escrito de aportación documental",
    description:
      "Aporta documentos nuevos o requeridos con encabezamiento completo de juzgado y autos.",
  },
  {
    id: "suspension_vista",
    label: "Solicitud de suspensión de vista o señalamiento",
    description:
      "Interesa suspensión por coincidencia de señalamientos o causa justificada (art. 188 LEC).",
  },
  {
    id: "ejecucion_costas",
    label: "Solicitud de tasación de costas / despacho de ejecución",
    description:
      "Escrito posterior a resolución interesando práctica de tasación de costas.",
  },
];

export interface TemplateContextData {
  matter: Matter;
  client: Client | null;
  profile?: Pick<Profile, "full_name" | "firm_name" | "bar_number"> | null;
}

function slot(value: string | number | null | undefined, placeholder: string): string {
  if (value === null || value === undefined) return `[COMPLETAR: ${placeholder}]`;
  const clean = String(value).trim();
  return clean.length > 0 ? clean : `[COMPLETAR: ${placeholder}]`;
}

export function generateProceduralTemplate(
  templateId: ProceduralTemplateId,
  ctx: TemplateContextData
): { title: string; content: string } {
  const { matter, client, profile } = ctx;
  const court = slot(matter.court, "Órgano judicial");
  const procedure = slot(matter.procedure_type, "Tipo de procedimiento");
  const autos = slot(matter.case_number, "Número de autos");
  const nig = slot(matter.nig, "NIG");
  const clientName = slot(client?.full_name, "Nombre del cliente");
  const clientTax = slot(client?.tax_id, "DNI/NIE/CIF del cliente");
  const procurator = slot(matter.procurator, "Nombre del Procurador/a");
  const opposing = slot(matter.opposing_party, "Parte contraria");
  const lawyerName = slot(profile?.full_name || matter.responsible_name, "Nombre del Letrado/a");
  const barNumber = slot(profile?.bar_number, "N.º de colegiado/a");
  const city = client?.city?.trim() || "[COMPLETAR: Localidad]";
  const todayFormatted = formatShortDate(new Date().toISOString());

  const header = `AL ${court.toUpperCase()}

Procedimiento: ${procedure}
Autos n.º: ${autos}
NIG: ${nig}

D./D.ª ${procurator}, Procurador/a de los Tribunales, en nombre y representación de ${clientName} (con NIF/CIF ${clientTax}), según consta debidamente acreditado —o se acredita mediante apoderamiento apud acta / poder general para pleitos [COMPLETAR: referencia de representación si procede]—, bajo la dirección letrada de D./D.ª ${lawyerName}, colegiado/a n.º ${barNumber}, en los autos arriba referenciados seguidos frente a ${opposing}, ante el Juzgado comparezco y como mejor proceda en Derecho, DIGO:`;

  const footer = `En ${city}, a ${todayFormatted}.

Fdo.: Letrado/a D./D.ª ${lawyerName} (Col. ${barNumber})
Fdo.: Procurador/a D./D.ª ${procurator}`;

  switch (templateId) {
    case "personacion_impulso":
      return {
        title: `Escrito de personación e impulso (${matter.reference_number})`,
        content: `${header}

PRIMERO.— Que por medio del presente escrito esta representación procesal se persona formalmente en las presentes actuaciones en defensa de los intereses de ${clientName} (${slot(matter.client_position, "posición procesal")}).

SEGUNDO.— Que interesando al derecho de mi mandante el impulso del procedimiento, solicitamos se nos tenga por personados y parte, entendiéndose con esta representación las sucesivas diligencias y notificaciones, así como [COMPLETAR: petición concreta de impulso o traslado de actuaciones].

Por lo expuesto,
SUPLICO AL JUZGADO que, teniendo por presentado este escrito con sus copias, se sirva admitirlo, tenga por personada y parte a esta representación en nombre de ${clientName} y acuerde conforme a lo solicitado.

Es Justicia que pido.
${footer}`,
      };

    case "aportacion_documental":
      return {
        title: `Escrito de aportación documental (${matter.reference_number})`,
        content: `${header}

PRIMERO.— Que dentro del trámite procesal oportuno (${slot(matter.procedural_phase, "fase procesal actual")}), esta parte viene a aportar la siguiente documentación relevante para el esclarecimiento de los hechos objeto de litis:

- Documento n.º 1: [COMPLETAR: descripción del documento aportado y fecha].
- Documento n.º 2: [COMPLETAR: descripción del segundo documento o eliminar si no procede].

SEGUNDO.— Que dichos documentos guardan relación directa con el objeto del procedimiento (${matter.title}) y resultan esenciales por cuanto [COMPLETAR: justificación procesal / art. 270 LEC o requerimiento cumplido].

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito junto con los documentos que se acompañan, se sirva admitirlos y acuerde su unión a los autos de su razón a los efectos legales oportunos, con traslado a las demás partes.

Es Justicia que pido.
${footer}`,
      };

    case "suspension_vista":
      return {
        title: `Solicitud de suspensión de señalamiento (${matter.reference_number})`,
        content: `${header}

PRIMERO.— Que en las presentes actuaciones se halla señalada vista / comparecencia para el próximo día [COMPLETAR: fecha y hora del señalamiento].

SEGUNDO.— Que al amparo de lo dispuesto en el artículo 188 de la Ley de Enjuiciamiento Civil, esta dirección letrada interesa la suspensión y nuevo señalamiento por concurrir causa legal justificada consistente en [COMPLETAR: coincidencia de señalamiento preferente / imposibilidad justificada], lo que se acredita mediante justificante adjunto como Documento Único.

TERCERO.— Que la presente solicitud se formula dentro del plazo legal tras tener conocimiento de la causa que la motiva, sin ánimo dilatorio alguno.

Por lo expuesto,
SUPLICO AL JUZGADO que, teniendo por presentado este escrito con el documento adjunto, se sirva admitirlo y acuerde la suspensión del acto señalado para el día [COMPLETAR: fecha], fijando nueva fecha para su celebración.

Es Justicia que pido.
${footer}`,
      };

    case "ejecucion_costas":
      return {
        title: `Solicitud de tasación de costas (${matter.reference_number})`,
        content: `${header}

PRIMERO.— Que habiendo recaído resolución firme en el presente procedimiento con expresa imposición de las costas procesales a la parte contraria (${opposing}), interesa al derecho de mi mandante la práctica de la correspondiente tasación de costas al amparo del artículo 242 LEC.

SEGUNDO.— Que a tal efecto se acompaña minuta detallada de honorarios profesionales de este Letrado por importe de [COMPLETAR: importe minuta + IVA], así como cuenta de derechos y suplidos de Procurador por importe de [COMPLETAR: importe procurador], conforme a los justificantes adjuntos.

Por lo expuesto,
SUPLICO AL JUZGADO que tenga por presentado este escrito con la minuta y justificantes acompañados, y acuerde que por el/la Letrado/a de la Administración de Justicia se practique la oportuna tasación de costas, dando vista de la misma a las partes por el plazo legal.

Es Justicia que pido.
${footer}`,
      };
  }
}

export function generateEngagementLetter(ctx: TemplateContextData): string {
  const { matter, client, profile } = ctx;
  const firmName = profile?.firm_name?.trim() || "Despacho Jurídico";
  const lawyerName =
    profile?.full_name?.trim() ||
    matter.responsible_name?.trim() ||
    "[COMPLETAR: Nombre del Letrado/a]";
  const barNumber = profile?.bar_number?.trim() || "[COMPLETAR: N.º colegiado/a]";
  const clientName = slot(client?.full_name, "Nombre o razón social del cliente");
  const clientTax = slot(client?.tax_id, "NIF / NIE / CIF del cliente");
  const clientAddress =
    [client?.address, client?.city].filter(Boolean).join(", ") ||
    "[COMPLETAR: Domicilio del cliente]";
  const clientContact =
    [client?.email, client?.phone].filter(Boolean).join(" · ") ||
    "[COMPLETAR: Correo / teléfono]";

  const feeType = matter.fee_type ?? "fijo";
  const feeLabel = MATTER_FEE_TYPE_LABELS[feeType] ?? "Cantidad fija";
  let feeClause = "";
  if (feeType === "cuota_litis") {
    feeClause = `Modalidad pactada: ${feeLabel}, fijada en el ${
      matter.fee_amount !== null && matter.fee_amount !== undefined
        ? `${matter.fee_amount} %`
        : "[COMPLETAR: porcentaje %]"
    } sobre el resultado económico efectivamente obtenido (IVA no incluido).`;
  } else if (feeType === "horas") {
    feeClause = `Modalidad pactada: ${feeLabel}, a razón de ${
      matter.fee_amount !== null && matter.fee_amount !== undefined
        ? `${formatCurrencyEur(matter.fee_amount)} / hora`
        : "[COMPLETAR: tarifa €/hora]"
    } (IVA no incluido)${
      matter.budgeted_hours
        ? `, con una estimación o tope presupuestado inicial de ${matter.budgeted_hours} horas.`
        : "."
    }`;
  } else {
    feeClause = `Modalidad pactada: ${feeLabel}, por un importe de ${
      matter.fee_amount !== null && matter.fee_amount !== undefined
        ? formatCurrencyEur(matter.fee_amount)
        : "[COMPLETAR: importe en €]"
    } (IVA del 21 % no incluido).`;
  }

  return `HOJA DE ENCARGO PROFESIONAL — EXPEDIENTE ${matter.reference_number}
====================================================================

En ${client?.city || "[COMPLETAR: Localidad]"}, a ${formatShortDate(
    matter.opened_at || new Date().toISOString()
  )}.

REUNIDOS

De una parte, EL DESPACHO PROFESIONAL:
${firmName}, representado por el/la Letrado/a D./D.ª ${lawyerName}, colegiado/a n.º ${barNumber}.

Y de otra parte, EL CLIENTE:
${clientName}, con NIF/NIE/CIF ${clientTax}, domicilio en ${clientAddress} y datos de contacto ${clientContact}.

EXPONEN Y PACTAN

1. OBJETO DEL ENCARGO
El Cliente encomienda al Despacho la dirección jurídica y defensa de sus intereses en el siguiente asunto:
- Expediente: ${matter.reference_number} — ${matter.title}
- Jurisdicción: ${JURISDICTION_LABELS[matter.jurisdiction]}
${matter.subject_area ? `- Materia: ${matter.subject_area}\n` : ""}${
    matter.procedure_type ? `- Procedimiento: ${matter.procedure_type}\n` : ""
  }${
    matter.claim_amount
      ? `- Cuantía orientativa del asunto: ${formatCurrencyEur(matter.claim_amount)}\n`
      : ""
  }- Alcance de la actuación: ${
    matter.description ||
    "Asesoramiento, redacción de escritos y dirección letrada en la instancia actual del procedimiento."
  }

2. HONORARIOS Y SUPLIDOS
${feeClause}
No quedan incluidos en los honorarios anteriores los aranceles de Procurador, tasas, peritajes, notarías, registros ni eventuales recursos ante instancias superiores salvo pacto expreso.

3. PROTECCIÓN DE DATOS Y SECRETO PROFESIONAL (RGPD)
Los datos personales facilitados serán tratados por ${firmName} con la única finalidad de ejecutar el presente encargo profesional, bajo estricto deber de secreto profesional conforme al Estatuto General de la Abogacía Española y al Reglamento (UE) 2016/679 (RGPD).

Y en prueba de conformidad, ambas partes firman la presente Hoja de Encargo Profesional.


______________________________          ______________________________
Por ${firmName}                         El Cliente: ${clientName}
Fdo.: ${lawyerName}                     NIF/CIF: ${clientTax}`;
}

/**
 * Descarga un texto jurídico como documento compatible con Microsoft Word (.doc HTML UTF-8)
 * con membrete limpio del despacho.
 */
export function downloadWordCompatibleDoc(
  filename: string,
  title: string,
  firmHeader: string,
  bodyText: string
): void {
  const escHtml = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const paragraphs = bodyText
    .split(/\r?\n/)
    .map((line) =>
      line.trim() === ""
        ? "<p style='margin:0 0 8pt 0;'>&nbsp;</p>"
        : `<p style='margin:0 0 6pt 0;line-height:1.45;font-family:Calibri,Arial,sans-serif;font-size:11pt;'>${escHtml(
            line
          )}</p>`
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40" lang="es">
<head>
<meta charset="utf-8" />
<title>${escHtml(title)}</title>
</head>
<body style="margin:2cm;">
  <div style="border-bottom:1px solid #8E5A35;padding-bottom:6pt;margin-bottom:16pt;font-family:Calibri,Arial,sans-serif;font-size:9.5pt;color:#555;">
    <strong>${escHtml(firmHeader)}</strong> · ${escHtml(title)}
  </div>
  ${paragraphs}
</body>
</html>`;

  const blob = new Blob(["\uFEFF", html], {
    type: "application/msword;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".doc") ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
