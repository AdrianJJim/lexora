"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  Download,
  FileSignature,
  GitBranch,
  Loader2,
  Lock,
  MessageSquareLock,
  Plus,
  Printer,
  Scale,
  Shield,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import type {
  Client,
  Contact,
  Deadline,
  EngagementStatus,
  Matter,
  MatterAccessLevel,
  MatterCustomFieldDefinition,
  MatterFinanceEntry,
  MatterInstance,
  MatterInstanceStage,
  MatterParty,
  MatterPartyRole,
  MatterTeamNote,
  Profile,
} from "@/types/database";
import {
  ENGAGEMENT_STATUS_LABELS,
  formatCurrencyEur,
  formatDateTime,
  formatMinutesAsHours,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_FEE_TYPE_LABELS,
  MATTER_INSTANCE_STAGE_LABELS,
  MATTER_PARTY_ROLE_LABELS,
  normalizeSearchText,
} from "@/lib/crm/constants";
import {
  downloadWordCompatibleDoc,
  generateEngagementLetter,
  summarizeMatterEconomy,
} from "@/lib/legal/matter-tools";
import { daysUntilDate } from "@/lib/legal/deadlines";
import { buildLetterheadPrintHtml } from "@/lib/templates/letterhead-html";
import { printHtmlDocument } from "@/lib/templates/print-html";
import { Badge } from "@/components/ui/StatusBadge";
import {
  addMatterPartyAction,
  addMatterTeamNoteAction,
  advanceMatterInstanceAction,
  deleteMatterTeamNoteAction,
  removeMatterPartyAction,
  updateMatterAccessAction,
  updateMatterEngagementStatusAction,
} from "@/app/actions/matters";
import type { SimpleClientOption } from "@/components/documents/DocumentUploadModal";
import { RequestSignatureModal } from "@/components/portal/RequestSignatureModal";

interface MatterSummaryTabProps {
  matter: Matter;
  client: Client | null;
  clients: SimpleClientOption[];
  contacts: Contact[];
  profile: Pick<Profile, "full_name" | "firm_name" | "bar_number"> | null;
  parties: MatterParty[];
  instances: MatterInstance[];
  deadlines: Deadline[];
  financeEntries: MatterFinanceEntry[];
  teamNotes: MatterTeamNote[];
  customFieldDefs: MatterCustomFieldDefinition[];
  onEditMatter: () => void;
  onGoToTab: (
    tab:
      | "resumen"
      | "memoria"
      | "plazos"
      | "actuaciones"
      | "documentos"
      | "facturacion"
      | "mensajes"
  ) => void;
}

export function MatterSummaryTab({
  matter,
  client,
  clients,
  contacts,
  profile,
  parties,
  instances,
  deadlines,
  financeEntries,
  teamNotes,
  customFieldDefs,
  onEditMatter,
  onGoToTab,
}: MatterSummaryTabProps) {
  const router = useRouter();
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Añadir parte / cliente adicional
  const [addPartyOpen, setAddPartyOpen] = useState(false);
  const [partyRole, setPartyRole] =
    useState<MatterPartyRole>("parte_contraria");
  const [partyName, setPartyName] = useState("");
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    null
  );
  const [additionalClientId, setAdditionalClientId] = useState("");
  const [partyExtRef, setPartyExtRef] = useState("");
  const [partyNotes, setPartyNotes] = useState("");
  const [partyBusy, setPartyBusy] = useState(false);

  // Pasar a otra instancia
  const [advanceOpen, setAdvanceOpen] = useState(false);
  const [prevOutcome, setPrevOutcome] = useState("");
  const [prevCosts, setPrevCosts] = useState("");
  const [prevFinal, setPrevFinal] = useState(false);
  const [newStage, setNewStage] = useState<MatterInstanceStage>("apelacion");
  const [newCourt, setNewCourt] = useState("");
  const [newCaseNum, setNewCaseNum] = useState("");
  const [newInstNotes, setNewInstNotes] = useState("");
  const [advanceBusy, setAdvanceBusy] = useState(false);

  // Hoja de encargo
  const [engagementBusy, setEngagementBusy] = useState(false);
  const [engagementModalOpen, setEngagementModalOpen] = useState(false);
  const [engagementDraft, setEngagementDraft] = useState("");
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);

  // Conversación del equipo
  const [teamNoteBody, setTeamNoteBody] = useState("");
  const [teamNoteBusy, setTeamNoteBusy] = useState(false);

  // Quién puede verlo
  const [accessLevel, setAccessLevel] = useState<MatterAccessLevel>(
    matter.access_level ?? "despacho"
  );
  const [authorizedMembers, setAuthorizedMembers] = useState<string[]>(
    matter.authorized_members ?? []
  );
  const [newMemberName, setNewMemberName] = useState("");
  const [accessBusy, setAccessBusy] = useState(false);
  const [showAccessLogs, setShowAccessLogs] = useState(false);

  const economy = useMemo(
    () => summarizeMatterEconomy(financeEntries, matter),
    [financeEntries, matter]
  );

  const upcomingDeadlines = useMemo(
    () => deadlines.filter((d) => d.status === "pendiente").slice(0, 4),
    [deadlines]
  );

  const contactSuggestions = useMemo(() => {
    const q = normalizeSearchText(partyName);
    if (!q || partyRole === "cliente_adicional") return [];
    return contacts
      .filter((c) =>
        normalizeSearchText(`${c.full_name} ${c.organization}`).includes(q)
      )
      .slice(0, 6);
  }, [contacts, partyName, partyRole]);

  const currentInstance = instances.find((i) => i.is_current) ?? null;
  const archivedInstances = instances.filter((i) => !i.is_current);

  const feeSummary = (() => {
    const type = matter.fee_type ?? "fijo";
    const label = MATTER_FEE_TYPE_LABELS[type] ?? "Cantidad fija";
    if (matter.fee_amount === null || matter.fee_amount === undefined) {
      return label;
    }
    if (type === "cuota_litis") return `${label} (${matter.fee_amount} %)`;
    if (type === "horas")
      return `${label} (${formatCurrencyEur(matter.fee_amount)}/h)`;
    return `${label} (${formatCurrencyEur(matter.fee_amount)})`;
  })();

  async function handleAddParty(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedbackError(null);
    setPartyBusy(true);
    try {
      const res = await addMatterPartyAction({
        matterId: matter.id,
        role: partyRole,
        fullName: partyName,
        contactId: selectedContactId,
        additionalClientId:
          partyRole === "cliente_adicional" ? additionalClientId : null,
        externalReference: partyExtRef,
        notes: partyNotes,
      });
      if (!res.ok) {
        setFeedbackError(res.error ?? "No se pudo añadir la parte.");
        return;
      }
      setPartyName("");
      setSelectedContactId(null);
      setAdditionalClientId("");
      setPartyExtRef("");
      setPartyNotes("");
      setAddPartyOpen(false);
      router.refresh();
    } finally {
      setPartyBusy(false);
    }
  }

  async function handleRemoveParty(partyId: string) {
    setFeedbackError(null);
    const res = await removeMatterPartyAction(partyId, matter.id);
    if (!res.ok) {
      setFeedbackError(res.error ?? "No se pudo quitar la parte.");
      return;
    }
    router.refresh();
  }

  async function handleAdvanceInstance(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFeedbackError(null);
    setAdvanceBusy(true);
    try {
      const res = await advanceMatterInstanceAction({
        matterId: matter.id,
        previousOutcome: prevOutcome,
        previousCostsRuling: prevCosts,
        previousIsFinal: prevFinal,
        newStageType: newStage,
        newCourt,
        newCaseNumber: newCaseNum,
        notes: newInstNotes,
      });
      if (!res.ok) {
        setFeedbackError(res.error ?? "No se pudo pasar a otra instancia.");
        return;
      }
      setAdvanceOpen(false);
      setPrevOutcome("");
      setPrevCosts("");
      setPrevFinal(false);
      setNewCourt("");
      setNewCaseNum("");
      setNewInstNotes("");
      router.refresh();
    } finally {
      setAdvanceBusy(false);
    }
  }

  async function handleEngagementStatusChange(next: EngagementStatus) {
    setEngagementBusy(true);
    setFeedbackError(null);
    try {
      const res = await updateMatterEngagementStatusAction(matter.id, next);
      if (!res.ok) {
        setFeedbackError(res.error ?? "No se pudo actualizar el estado.");
        return;
      }
      router.refresh();
    } finally {
      setEngagementBusy(false);
    }
  }

  function openEngagementLetter() {
    setEngagementDraft(
      generateEngagementLetter({ matter, client, profile })
    );
    setEngagementModalOpen(true);
  }

  async function handleAddTeamNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!teamNoteBody.trim()) return;
    setTeamNoteBusy(true);
    setFeedbackError(null);
    try {
      const res = await addMatterTeamNoteAction(matter.id, teamNoteBody);
      if (!res.ok) {
        setFeedbackError(res.error ?? "No se pudo enviar el mensaje interno.");
        return;
      }
      setTeamNoteBody("");
      router.refresh();
    } finally {
      setTeamNoteBusy(false);
    }
  }

  async function handleSaveAccess(
    nextLevel: MatterAccessLevel,
    nextMembers: string[]
  ) {
    setAccessBusy(true);
    setFeedbackError(null);
    try {
      const res = await updateMatterAccessAction(
        matter.id,
        nextLevel,
        nextMembers
      );
      if (!res.ok) {
        setFeedbackError(res.error ?? "No se pudo guardar el control de acceso.");
        return;
      }
      setAccessLevel(nextLevel);
      setAuthorizedMembers(nextMembers);
      router.refresh();
    } finally {
      setAccessBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {feedbackError && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {feedbackError}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Columna principal (8 cols) */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* 1. Datos del asunto */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Datos del asunto
              </h2>
              <button
                type="button"
                onClick={onEditMatter}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Editar datos y tope de horas
              </button>
            </div>

            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Jurisdicción
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                  {JURISDICTION_LABELS[matter.jurisdiction]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">Materia</dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                  {matter.subject_area || "No indicada"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Procedimiento
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                  {matter.procedure_type || "No indicado"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Posición del cliente
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                  {matter.client_position || "Sin especificar"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">NIG</dt>
                <dd className="mt-0.5 font-mono text-xs text-[var(--dd-text-primary)] tabular-nums">
                  {matter.nig || "No indicado"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">Cuantía</dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
                  {formatCurrencyEur(matter.claim_amount)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Fecha de apertura
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
                  {formatShortDate(matter.opened_at || matter.created_at)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Honorarios pactados
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
                  {feeSummary}
                  {matter.budgeted_hours
                    ? ` · Tope ${matter.budgeted_hours} h`
                    : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--dd-text-muted)]">
                  Hoja de encargo
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                  {ENGAGEMENT_STATUS_LABELS[
                    matter.engagement_status ?? "pendiente"
                  ]}
                </dd>
              </div>
            </dl>

            {/* Campos propios del despacho */}
            {customFieldDefs.length > 0 && (
              <div className="border-t border-[var(--dd-border-subtle)] pt-4">
                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)] mb-3">
                  Campos propios del despacho
                </p>
                <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
                  {customFieldDefs.map((field) => {
                    const val = matter.custom_fields?.[field.field_key];
                    const display =
                      val === null || val === undefined || val === ""
                        ? "—"
                        : typeof val === "boolean"
                        ? val
                          ? "Sí"
                          : "No"
                        : String(val);
                    return (
                      <div key={field.id}>
                        <dt className="text-xs text-[var(--dd-text-muted)]">
                          {field.label}
                        </dt>
                        <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                          {display}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}

            <div className="border-t border-[var(--dd-border-subtle)] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Descripción y antecedentes
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--dd-text-secondary)]">
                {matter.description ||
                  "No hay antecedentes redactados todavía. Pulsa «Editar» para añadir un resumen del encargo."}
              </p>
            </div>
          </section>

          {/* 2. Partes e intervinientes */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--dd-primary)]" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Partes
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAddPartyOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>{addPartyOpen ? "Cerrar" : "Añadir parte"}</span>
              </button>
            </div>

            {/* Formulario Añadir parte / Otro cliente */}
            {addPartyOpen && (
              <form
                onSubmit={handleAddParty}
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 space-y-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="party-role"
                      className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                    >
                      Papel en el expediente
                    </label>
                    <select
                      id="party-role"
                      value={partyRole}
                      onChange={(e) => {
                        setPartyRole(e.target.value as MatterPartyRole);
                        setSelectedContactId(null);
                      }}
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    >
                      <option value="parte_contraria">Parte contraria</option>
                      <option value="abogado_contrario">Letrado contrario</option>
                      <option value="procurador">Procurador/a</option>
                      <option value="perito">Perito</option>
                      <option value="notario">Notaría</option>
                      <option value="juzgado">Órgano judicial</option>
                      <option value="otro">Otro interviniente</option>
                      <option value="cliente_adicional">
                        Otro cliente en el mismo asunto
                      </option>
                    </select>
                  </div>

                  {partyRole === "cliente_adicional" ? (
                    <div className="space-y-1">
                      <label
                        htmlFor="party-add-client"
                        className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                      >
                        Cliente existente *
                      </label>
                      <select
                        id="party-add-client"
                        required
                        value={additionalClientId}
                        onChange={(e) => setAdditionalClientId(e.target.value)}
                        className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                      >
                        <option value="">Selecciona un cliente...</option>
                        {clients
                          .filter((c) => c.id !== matter.client_id)
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.full_name}
                            </option>
                          ))}
                      </select>
                      <p className="text-[11px] text-[var(--dd-text-muted)]">
                        Un cliente adicional se muestra en esta ficha, pero no
                        ve el asunto en su portal.
                      </p>
                    </div>
                  ) : (
                    <div className="relative space-y-1">
                      <label
                        htmlFor="party-name"
                        className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                      >
                        Nombre (busca en Contactos o crea ficha nueva) *
                      </label>
                      <input
                        id="party-name"
                        type="text"
                        required
                        value={partyName}
                        onChange={(e) => {
                          setPartyName(e.target.value);
                          setSelectedContactId(null);
                        }}
                        placeholder="Escribe para buscar en Contactos..."
                        className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                      />
                      {contactSuggestions.length > 0 && !selectedContactId && (
                        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-lg divide-y divide-[var(--dd-border-subtle)]">
                          {contactSuggestions.map((ct) => (
                            <li key={ct.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  setPartyName(ct.full_name);
                                  setSelectedContactId(ct.id);
                                }}
                                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[var(--dd-surface-hover)]"
                              >
                                <span className="font-semibold text-[var(--dd-text-primary)]">
                                  {ct.full_name}
                                </span>
                                <span className="text-[var(--dd-text-muted)]">
                                  {ct.organization || ct.city || "En Contactos"}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="party-ref"
                      className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                    >
                      Referencia (ej. n.º siniestro / póliza)
                    </label>
                    <input
                      id="party-ref"
                      type="text"
                      value={partyExtRef}
                      onChange={(e) => setPartyExtRef(e.target.value)}
                      placeholder="Opcional"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="party-notes"
                      className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                    >
                      Notas
                    </label>
                    <input
                      id="party-notes"
                      type="text"
                      value={partyNotes}
                      onChange={(e) => setPartyNotes(e.target.value)}
                      placeholder="Observaciones sobre su intervención"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddPartyOpen(false)}
                    className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-1.5 text-xs font-medium text-[var(--dd-text-secondary)]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={
                      partyBusy ||
                      (partyRole === "cliente_adicional"
                        ? !additionalClientId
                        : !partyName.trim())
                    }
                    aria-busy={partyBusy}
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)]"
                  >
                    {partyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Añadir parte</span>
                  </button>
                </div>
              </form>
            )}

            {/* Lista de partes */}
            <ul className="divide-y divide-[var(--dd-border-subtle)] rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]">
              {/* Cliente titular */}
              {client && (
                <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="primary">Cliente titular</Badge>
                      <Link
                        href={`/app/clientes/${client.id}`}
                        className="font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] hover:underline"
                      >
                        {client.full_name}
                      </Link>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--dd-text-muted)]">
                      {[client.tax_id, client.phone, client.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </li>
              )}

              {/* Partes registradas en matter_parties */}
              {parties.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-wrap items-start justify-between gap-2 px-4 py-3 text-sm"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          p.role === "cliente_adicional"
                            ? "info"
                            : p.role === "parte_contraria"
                            ? "warning"
                            : "neutral"
                        }
                      >
                        {MATTER_PARTY_ROLE_LABELS[p.role] ?? p.role}
                      </Badge>
                      {p.additional_client_id ? (
                        <Link
                          href={`/app/clientes/${p.additional_client_id}`}
                          className="font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] hover:underline"
                        >
                          {p.full_name}
                        </Link>
                      ) : p.contact_id ? (
                        <Link
                          href="/app/contactos"
                          className="font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] hover:underline"
                          title="Enlazado con Contactos"
                        >
                          {p.full_name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-[var(--dd-text-primary)]">
                          {p.full_name}
                        </span>
                      )}
                      {p.external_reference && (
                        <span className="font-mono text-[11px] text-[var(--dd-text-muted)]">
                          Ref. {p.external_reference}
                        </span>
                      )}
                    </div>
                    {p.notes && (
                      <p className="text-xs text-[var(--dd-text-secondary)]">
                        {p.notes}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveParty(p.id)}
                    className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] px-2.5 py-1 text-xs font-medium text-[var(--dd-text-muted)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                  >
                    Quitar
                  </button>
                </li>
              ))}

              {/* Fallback si el expediente tiene datos heredados aún sin filas en matter_parties */}
              {parties.length === 0 &&
                (matter.opposing_party ||
                  matter.opposing_counsel ||
                  matter.procurator) && (
                  <>
                    {matter.opposing_party && (
                      <li className="flex items-center gap-2 px-4 py-2.5 text-sm">
                        <Badge tone="warning">Parte contraria</Badge>
                        <span className="font-medium text-[var(--dd-text-primary)]">
                          {matter.opposing_party}
                        </span>
                      </li>
                    )}
                    {matter.opposing_counsel && (
                      <li className="flex items-center gap-2 px-4 py-2.5 text-sm">
                        <Badge tone="neutral">Letrado contrario</Badge>
                        <span className="font-medium text-[var(--dd-text-primary)]">
                          {matter.opposing_counsel}
                        </span>
                      </li>
                    )}
                    {matter.procurator && (
                      <li className="flex items-center gap-2 px-4 py-2.5 text-sm">
                        <Badge tone="neutral">Procurador/a</Badge>
                        <span className="font-medium text-[var(--dd-text-primary)]">
                          {matter.procurator}
                        </span>
                      </li>
                    )}
                  </>
                )}
            </ul>
          </section>

          {/* 3. Instancias */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[var(--dd-primary)]" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Instancias
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAdvanceOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)]"
              >
                <Scale className="h-3.5 w-3.5" />
                <span>
                  {advanceOpen ? "Cerrar" : "Pasar a otra instancia"}
                </span>
              </button>
            </div>

            {advanceOpen && (
              <form
                onSubmit={handleAdvanceInstance}
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface-raised)] p-4 space-y-4"
              >
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                    1. Cierre de la instancia que termina
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={prevOutcome}
                      onChange={(e) => setPrevOutcome(e.target.value)}
                      placeholder="Resultado (ej. Estimada en parte, Desestimada)"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={prevCosts}
                      onChange={(e) => setPrevCosts(e.target.value)}
                      placeholder="Costas (ej. Sin imposición / Condena al contrario)"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={prevFinal}
                      onChange={(e) => setPrevFinal(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--dd-primary)]"
                    />
                    <span>La resolución de la instancia que termina es firme</span>
                  </label>
                </div>

                <div className="border-t border-[var(--dd-border-subtle)] pt-3 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                    2. Nueva instancia en curso
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <select
                      value={newStage}
                      onChange={(e) =>
                        setNewStage(e.target.value as MatterInstanceStage)
                      }
                      aria-label="Tipo de nueva instancia"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    >
                      {Object.entries(MATTER_INSTANCE_STAGE_LABELS).map(
                        ([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        )
                      )}
                    </select>
                    <input
                      type="text"
                      required
                      value={newCourt}
                      onChange={(e) => setNewCourt(e.target.value)}
                      placeholder="Nuevo órgano judicial *"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none sm:col-span-2"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={newCaseNum}
                      onChange={(e) => setNewCaseNum(e.target.value)}
                      placeholder="Nuevos autos o rollo (ej. Rollo 148/2026)"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={newInstNotes}
                      onChange={(e) => setNewInstNotes(e.target.value)}
                      placeholder="Notas opcionales"
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-[var(--dd-text-muted)]">
                    La instancia anterior quedará archivada y sus autos seguirán
                    encontrando este expediente.
                  </p>
                  <button
                    type="submit"
                    disabled={advanceBusy || !newCourt.trim()}
                    aria-busy={advanceBusy}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px] sm:min-h-0"
                  >
                    {advanceBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>Confirmar cambio</span>
                  </button>
                </div>
              </form>
            )}

            {/* Instancia en curso */}
            <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 p-4 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge tone="primary">En curso</Badge>
                  <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    {currentInstance
                      ? MATTER_INSTANCE_STAGE_LABELS[currentInstance.stage_type]
                      : matter.jurisdiction === "extrajudicial"
                      ? "Fase extrajudicial"
                      : "Primera instancia"}
                  </span>
                </div>
                <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                  Desde{" "}
                  {formatShortDate(
                    currentInstance?.started_at ||
                      matter.opened_at ||
                      matter.created_at
                  )}
                </span>
              </div>
              <p className="text-sm text-[var(--dd-text-secondary)]">
                {currentInstance?.court || matter.court || "Órgano sin indicar"}
                {(currentInstance?.case_number || matter.case_number) && (
                  <>
                    {" "}
                    <span className="ml-1 font-mono text-xs text-[var(--dd-text-primary)] tabular-nums">
                      · Autos{" "}
                      {currentInstance?.case_number || matter.case_number}
                    </span>
                  </>
                )}
              </p>
            </div>

            {/* Instancias archivadas */}
            {archivedInstances.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                  Instancias anteriores archivadas ({archivedInstances.length})
                </p>
                <ul className="space-y-2">
                  {archivedInstances.map((inst) => (
                    <li
                      key={inst.id}
                      className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge tone="neutral">Archivada</Badge>
                          <span className="font-semibold text-[var(--dd-text-primary)]">
                            {MATTER_INSTANCE_STAGE_LABELS[inst.stage_type]}
                          </span>
                          {inst.is_final && (
                            <Badge tone="success">Firme</Badge>
                          )}
                        </div>
                        <span className="text-[var(--dd-text-muted)] tabular-nums">
                          {formatShortDate(inst.started_at)}
                          {inst.ended_at
                            ? ` → ${formatShortDate(inst.ended_at)}`
                            : ""}
                        </span>
                      </div>
                      <p className="text-[var(--dd-text-secondary)]">
                        {inst.court || "—"}
                        {inst.case_number ? ` · Autos ${inst.case_number}` : ""}
                      </p>
                      {(inst.outcome || inst.costs_ruling) && (
                        <p className="text-[var(--dd-text-muted)]">
                          {inst.outcome ? `Resultado: ${inst.outcome}` : ""}
                          {inst.outcome && inst.costs_ruling ? " · " : ""}
                          {inst.costs_ruling
                            ? `Costas: ${inst.costs_ruling}`
                            : ""}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 4. Conversación del equipo (100 % interna) */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquareLock className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
                <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                  Conversación del equipo
                </h2>
              </div>
              <Badge tone="neutral">Solo interna · no visible al cliente</Badge>
            </div>

            {teamNotes.length === 0 ? (
              <p className="text-xs text-[var(--dd-text-muted)]">
                Aún no hay comentarios internos del equipo en este asunto.
              </p>
            ) : (
              <ul className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                {teamNotes.map((note) => (
                  <li
                    key={note.id}
                    className="flex items-start justify-between gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
                        {note.author_name || "Despacho"}{" "}
                        <span className="font-normal text-[var(--dd-text-muted)] tabular-nums">
                          · {formatDateTime(note.created_at)}
                        </span>
                      </p>
                      <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)]">
                        {note.body}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteMatterTeamNoteAction(note.id, matter.id);
                        router.refresh();
                      }}
                      aria-label="Borrar comentario del equipo"
                      className="shrink-0 rounded p-1 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form
              onSubmit={handleAddTeamNote}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={teamNoteBody}
                onChange={(e) => setTeamNoteBody(e.target.value)}
                placeholder="Escribe una nota interna para el equipo del despacho..."
                className="min-w-0 flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[42px]"
              />
              <button
                type="submit"
                disabled={teamNoteBusy || !teamNoteBody.trim()}
                aria-busy={teamNoteBusy}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-xs font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
              >
                {teamNoteBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Publicar</span>
              </button>
            </form>
          </section>
        </div>

        {/* Columna lateral (4 cols): Próximos plazos, Economía, Hoja de encargo, Quién puede verlo */}
        <div className="min-w-0 space-y-5 lg:col-span-4">
          {/* Próximos plazos */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[var(--dd-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Próximos plazos
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onGoToTab("plazos")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <span>Ver todos</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-[var(--dd-text-muted)]">
                Sin plazos ni tareas pendientes en este asunto.
              </p>
            ) : (
              <ul className="space-y-2">
                {upcomingDeadlines.map((dl) => {
                  const delta = daysUntilDate(dl.due_date);
                  return (
                    <li
                      key={dl.id}
                      className="flex items-start justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--dd-text-primary)] truncate">
                          {dl.title}
                        </p>
                        <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                          Vence {formatShortDate(dl.due_date)}
                        </p>
                      </div>
                      {delta < 0 ? (
                        <Badge tone="danger">Vencido</Badge>
                      ) : delta === 0 ? (
                        <Badge tone="danger">Hoy</Badge>
                      ) : delta <= 7 ? (
                        <Badge tone="warning">En {delta} d</Badge>
                      ) : (
                        <Badge tone="neutral">{delta} d</Badge>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Economía */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[var(--dd-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Economía
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onGoToTab("facturacion")}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <span>Horas y facturación</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                <p className="text-[var(--dd-text-muted)]">Horas</p>
                <p className="mt-1 text-sm font-semibold text-[var(--dd-text-primary)] tabular-nums">
                  {formatMinutesAsHours(economy.totalMinutes)}
                </p>
                {economy.budgetedHours && (
                  <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                    de {economy.budgetedHours} h ({economy.budgetProgressPercent}%)
                  </p>
                )}
              </div>
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                <p className="text-[var(--dd-text-muted)]">Sin facturar</p>
                <p className="mt-1 text-sm font-semibold text-[var(--dd-warning)] tabular-nums">
                  {formatCurrencyEur(economy.unbilledTotalAmount)}
                </p>
                <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                  {economy.pendingCount} partida(s)
                </p>
              </div>
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                <p className="text-[var(--dd-text-muted)]">Facturado</p>
                <p className="mt-1 text-sm font-semibold text-[var(--dd-success)] tabular-nums">
                  {formatCurrencyEur(economy.billedTotalAmount)}
                </p>
              </div>
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                <p className="text-[var(--dd-text-muted)]">Provisiones</p>
                <p className="mt-1 text-sm font-semibold text-[var(--dd-text-primary)] tabular-nums">
                  {formatCurrencyEur(economy.retainersTotalAmount)}
                </p>
              </div>
            </div>
          </section>

          {/* Hoja de encargo */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSignature className="h-4 w-4 text-[var(--dd-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Hoja de encargo
                </h3>
              </div>
              <select
                value={matter.engagement_status ?? "pendiente"}
                disabled={engagementBusy}
                onChange={(e) =>
                  handleEngagementStatusChange(
                    e.target.value as EngagementStatus
                  )
                }
                aria-label="Estado de la hoja de encargo"
                className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-1 text-xs font-medium text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                {Object.entries(ENGAGEMENT_STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Genera la hoja de encargo profesional con los datos del cliente y
              los honorarios pactados ({feeSummary}).
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={openEngagementLetter}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
              >
                <FileSignature className="h-3.5 w-3.5" />
                <span>Generar hoja de encargo</span>
              </button>
              {client && (
                <button
                  type="button"
                  onClick={() => {
                    const draft = generateEngagementLetter({
                      matter,
                      client,
                      profile,
                    });
                    setEngagementDraft(draft);
                    setSignatureModalOpen(true);
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  <span>Pedir firma al cliente</span>
                </button>
              )}
            </div>
          </section>

          {/* Quién puede verlo */}
          <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[var(--dd-primary)]" />
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Quién puede verlo
                </h3>
              </div>
              <Badge tone={accessLevel === "reservado" ? "warning" : "neutral"}>
                {accessLevel === "reservado" ? "Reservado" : "Todo el despacho"}
              </Badge>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={accessBusy}
                onClick={() => handleSaveAccess("despacho", authorizedMembers)}
                className={`flex-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  accessLevel === "despacho"
                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)]"
                }`}
              >
                Todo el despacho
              </button>
              <button
                type="button"
                disabled={accessBusy}
                onClick={() => handleSaveAccess("reservado", authorizedMembers)}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  accessLevel === "reservado"
                    ? "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] text-[var(--dd-warning)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)]"
                }`}
              >
                <Lock className="h-3 w-3" />
                <span>Reservado</span>
              </button>
            </div>

            {accessLevel === "reservado" && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] text-[var(--dd-text-muted)]">
                  Los socios y el responsable ({matter.responsible_name || "titular"})
                  lo ven siempre. Sigue contando en los totales del despacho.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:gap-1.5">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="Añadir persona autorizada..."
                    className="min-w-0 flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[38px]"
                  />
                  <button
                    type="button"
                    disabled={accessBusy || !newMemberName.trim()}
                    onClick={() => {
                      const next = [...authorizedMembers, newMemberName.trim()];
                      setNewMemberName("");
                      void handleSaveAccess("reservado", next);
                    }}
                    className="rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] min-h-[38px]"
                  >
                    Añadir
                  </button>
                </div>
                {authorizedMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {authorizedMembers.map((member) => (
                      <span
                        key={member}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-0.5 text-xs text-[var(--dd-text-primary)]"
                      >
                        <span>{member}</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveAccess(
                              "reservado",
                              authorizedMembers.filter((m) => m !== member)
                            )
                          }
                          aria-label={`Quitar a ${member}`}
                          className="text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[var(--dd-border-subtle)] pt-2.5">
              <button
                type="button"
                onClick={() => setShowAccessLogs((prev) => !prev)}
                className="text-xs font-medium text-[var(--dd-primary)] hover:underline"
              >
                {showAccessLogs
                  ? "Ocultar registro de aperturas"
                  : `Ver quién lo ha abierto (${(matter.access_log ?? []).length})`}
              </button>
              {showAccessLogs && (
                <ul className="mt-2 space-y-1 text-[11px] text-[var(--dd-text-muted)]">
                  {(matter.access_log ?? []).length === 0 ? (
                    <li>Sin aperturas registradas aún.</li>
                  ) : (
                    (matter.access_log ?? []).slice(0, 8).map((entry, idx) => (
                      <li
                        key={`${entry.opened_at}-${idx}`}
                        className="flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span className="truncate text-[var(--dd-text-secondary)]">
                          {entry.actor}
                        </span>
                        <span>{formatDateTime(entry.opened_at)}</span>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Modal Hoja de encargo */}
      {engagementModalOpen && (
        <div
          className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="engagement-modal-title"
        >
          <div
            className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
            onClick={() => setEngagementModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 max-h-[90dvh] w-full max-w-[740px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 shadow-[var(--dd-shadow-modal)] space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-3">
              <div>
                <h2
                  id="engagement-modal-title"
                  className="text-base font-semibold text-[var(--dd-text-primary)]"
                >
                  Hoja de encargo profesional · {matter.reference_number}
                </h2>
                <p className="text-xs text-[var(--dd-text-secondary)]">
                  Revisa o ajusta cualquier cláusula antes de descargarla en Word
                  o imprimirla en PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEngagementModalOpen(false)}
                aria-label="Cerrar"
                className="rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <textarea
              rows={18}
              value={engagementDraft}
              onChange={(e) => setEngagementDraft(e.target.value)}
              aria-label="Texto de la hoja de encargo"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 font-mono text-xs leading-relaxed text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dd-border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => {
                  void handleEngagementStatusChange("enviada");
                }}
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                Marcar como «Enviada al cliente»
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const html = buildLetterheadPrintHtml({
                      title: `Hoja de encargo ${matter.reference_number}`,
                      bodyText: engagementDraft,
                      firmProfile: profile ?? null,
                    });
                    void printHtmlDocument(html, {
                      documentTitle: `Hoja de encargo ${matter.reference_number}`,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadWordCompatibleDoc(
                      `hoja-encargo-${matter.reference_number.replace("/", "-")}`,
                      `Hoja de encargo ${matter.reference_number}`,
                      profile?.firm_name || "Despacho Jurídico",
                      engagementDraft
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar Word (.doc)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {client && (
        <RequestSignatureModal
          open={signatureModalOpen}
          clientId={client.id}
          clientName={client.full_name}
          clientPhone={client.phone}
          matterId={matter.id}
          defaultDocType="hoja_encargo"
          defaultTitle={`Hoja de encargo · ${matter.reference_number} (${matter.title})`}
          defaultContent={engagementDraft}
          defaultAmountEur={matter.fee_amount ?? null}
          onClose={() => setSignatureModalOpen(false)}
        />
      )}
    </div>
  );
}
