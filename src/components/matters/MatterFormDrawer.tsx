"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { createMatterAction, updateMatterAction } from "@/app/actions/matters";
import { matterSchema } from "@/lib/validation/crm";
import {
  CLIENT_POSITION_SUGGESTIONS,
  ENGAGEMENT_STATUS_LABELS,
  JURISDICTION_LABELS,
  MATTER_FEE_TYPE_LABELS,
  MATTER_STATUS_LABELS,
} from "@/lib/crm/constants";
import type {
  EngagementStatus,
  Jurisdiction,
  Matter,
  MatterCustomFieldDefinition,
  MatterFeeType,
  MatterStatus,
} from "@/types/database";
import type { SimpleClientOption } from "@/components/documents/DocumentUploadModal";

interface MatterFormDrawerProps {
  open: boolean;
  matter?: Matter | null;
  clients: SimpleClientOption[];
  defaultClientId?: string;
  defaultResponsibleName?: string;
  customFieldDefs?: MatterCustomFieldDefinition[];
  onClose: () => void;
  onSaved?: (matterId?: string) => void;
}

export function MatterFormDrawer({
  open,
  matter,
  clients,
  defaultClientId = "",
  defaultResponsibleName = "",
  customFieldDefs = [],
  onClose,
  onSaved,
}: MatterFormDrawerProps) {
  const isEditing = Boolean(matter);

  const [clientId, setClientId] = useState(defaultClientId);
  const [newClientName, setNewClientName] = useState("");
  const [newClientTaxId, setNewClientTaxId] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [title, setTitle] = useState("");
  const [jurisdiction, setJurisdiction] = useState<Jurisdiction>("civil");
  const [subjectArea, setSubjectArea] = useState("");
  const [status, setStatus] = useState<MatterStatus>("abierto");
  const [court, setCourt] = useState("");
  const [procedureType, setProcedureType] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [nig, setNig] = useState("");
  const [clientPosition, setClientPosition] = useState("");
  const [claimAmount, setClaimAmount] = useState("");
  const [openedAt, setOpenedAt] = useState("");
  const [opposingParty, setOpposingParty] = useState("");
  const [opposingCounsel, setOpposingCounsel] = useState("");
  const [procurator, setProcurator] = useState("");
  const [proceduralPhase, setProceduralPhase] = useState("");
  const [feeType, setFeeType] = useState<MatterFeeType>("fijo");
  const [feeAmount, setFeeAmount] = useState("");
  const [budgetedHours, setBudgetedHours] = useState("");
  const [engagementStatus, setEngagementStatus] =
    useState<EngagementStatus>("pendiente");
  const [responsibleName, setResponsibleName] = useState(defaultResponsibleName);
  const [description, setDescription] = useState("");
  const [customValues, setCustomValues] = useState<
    Record<string, string | number | boolean | null>
  >({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (error) {
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [error]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const todayIso = new Date().toISOString().slice(0, 10);
    if (matter) {
      setClientId(matter.client_id);
      setNewClientName("");
      setNewClientTaxId("");
      setReferenceNumber(matter.reference_number);
      setTitle(matter.title);
      setJurisdiction(matter.jurisdiction);
      setSubjectArea(matter.subject_area ?? "");
      setStatus(matter.status);
      setCourt(matter.court);
      setProcedureType(matter.procedure_type ?? "");
      setCaseNumber(matter.case_number);
      setNig(matter.nig);
      setClientPosition(matter.client_position ?? "");
      setClaimAmount(
        matter.claim_amount !== null && matter.claim_amount !== undefined
          ? String(matter.claim_amount)
          : ""
      );
      setOpenedAt(
        matter.opened_at
          ? matter.opened_at.slice(0, 10)
          : matter.created_at.slice(0, 10)
      );
      setOpposingParty(matter.opposing_party);
      setOpposingCounsel(matter.opposing_counsel);
      setProcurator(matter.procurator);
      setProceduralPhase(matter.procedural_phase);
      setFeeType(matter.fee_type ?? "fijo");
      setFeeAmount(
        matter.fee_amount !== null && matter.fee_amount !== undefined
          ? String(matter.fee_amount)
          : ""
      );
      setBudgetedHours(
        matter.budgeted_hours !== null && matter.budgeted_hours !== undefined
          ? String(matter.budgeted_hours)
          : ""
      );
      setEngagementStatus(matter.engagement_status ?? "pendiente");
      setResponsibleName(matter.responsible_name || defaultResponsibleName);
      setDescription(matter.description);
      setCustomValues(matter.custom_fields ?? {});
    } else {
      setClientId(defaultClientId || clients[0]?.id || "");
      setNewClientName("");
      setNewClientTaxId("");
      setReferenceNumber("");
      setTitle("");
      setJurisdiction("civil");
      setSubjectArea("");
      setStatus("abierto");
      setCourt("");
      setProcedureType("");
      setCaseNumber("");
      setNig("");
      setClientPosition("");
      setClaimAmount("");
      setOpenedAt(todayIso);
      setOpposingParty("");
      setOpposingCounsel("");
      setProcurator("");
      setProceduralPhase("");
      setFeeType("fijo");
      setFeeAmount("");
      setBudgetedHours("");
      setEngagementStatus("pendiente");
      setResponsibleName(defaultResponsibleName);
      setDescription("");
      setCustomValues({});
    }
  }, [open, matter, defaultClientId, defaultResponsibleName, clients]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      clientId,
      newClientName,
      newClientTaxId,
      referenceNumber,
      title,
      jurisdiction,
      subjectArea,
      status,
      court,
      procedureType,
      caseNumber,
      nig,
      clientPosition,
      claimAmount: claimAmount === "" ? null : claimAmount,
      openedAt,
      opposingParty,
      opposingCounsel,
      procurator,
      proceduralPhase,
      feeType,
      feeAmount: feeAmount === "" ? null : feeAmount,
      budgetedHours: budgetedHours === "" ? null : budgetedHours,
      engagementStatus,
      responsibleName,
      description,
      customFields: customValues,
    };

    const parsed = matterSchema.safeParse(payload);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del expediente."
      );
      return;
    }

    setLoading(true);
    try {
      const result = matter
        ? await updateMatterAction(matter.id, parsed.data)
        : await createMatterAction(parsed.data);

      if (!result.ok) {
        setError(result.error ?? "No se pudo guardar el expediente.");
        return;
      }

      onSaved?.(result.data?.id ?? matter?.id);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  const feeAmountLabel =
    feeType === "cuota_litis"
      ? "Porcentaje pactado (%)"
      : feeType === "horas"
      ? "Tarifa por hora (€/h)"
      : "Importe pactado (€)";

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar expediente" : "Abrir expediente"}
      description="Si dejas el número en blanco se asignará una referencia automática correlativa. Puedes completar el resto más tarde desde la ficha."
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        {error && (
          <div
            ref={errorRef}
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {/* 1. Asunto */}
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="matter-title"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Título del asunto *
            </label>
            <input
              id="matter-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej.: Reclamación de rentas y desahucio local C/ Betis"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="matter-jurisdiction"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Jurisdicción *
              </label>
              <select
                id="matter-jurisdiction"
                value={jurisdiction}
                onChange={(e) => setJurisdiction(e.target.value as Jurisdiction)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                {Object.entries(JURISDICTION_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-subject"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Materia
              </label>
              <input
                id="matter-subject"
                type="text"
                value={subjectArea}
                onChange={(e) => setSubjectArea(e.target.value)}
                placeholder="Ej.: Arrendamientos, Despido, Familia..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="matter-status"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Estado
              </label>
              <select
                id="matter-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as MatterStatus)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                {Object.entries(MATTER_STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-ref"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Referencia{" "}
                <span className="text-xs text-[var(--dd-text-muted)]">
                  (auto)
                </span>
              </label>
              <input
                id="matter-ref"
                type="text"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="Automática (ej. 2026/0016)"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="matter-description"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Descripción y antecedentes
            </label>
            <textarea
              id="matter-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Resumen del encargo y hechos relevantes"
              className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* 2. Cliente */}
        <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3.5">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Cliente
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="matter-client"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Cliente existente *
            </label>
            <select
              id="matter-client"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {!isEditing && (
                <option value="">— Ninguno: es un cliente nuevo —</option>
              )}
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </div>

          {!isEditing && clientId === "" && (
            <div className="space-y-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="matter-new-client"
                  className="block text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
                >
                  O nombre del cliente nuevo *
                </label>
                <input
                  id="matter-new-client"
                  type="text"
                  required
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Nombre completo o razón social"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="matter-new-client-taxid"
                  className="block text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
                >
                  DNI / CIF / NIE del nuevo cliente *
                </label>
                <input
                  id="matter-new-client-taxid"
                  type="text"
                  required
                  value={newClientTaxId}
                  onChange={(e) => setNewClientTaxId(e.target.value)}
                  placeholder="DNI / CIF / NIE"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* 3. Procedimiento */}
        <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3.5">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Datos del procedimiento
          </p>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="matter-court"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Órgano judicial
              </label>
              <input
                id="matter-court"
                type="text"
                value={court}
                onChange={(e) => setCourt(e.target.value)}
                placeholder="Juzgado, Tribunal u órgano administrativo"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-procedure-type"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Tipo de procedimiento
              </label>
              <input
                id="matter-procedure-type"
                type="text"
                value={procedureType}
                onChange={(e) => setProcedureType(e.target.value)}
                placeholder="Ej.: Juicio ordinario, Verbal, Monitorio..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-client-position"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Posición del cliente
              </label>
              <input
                id="matter-client-position"
                type="text"
                list="client-position-suggestions"
                value={clientPosition}
                onChange={(e) => setClientPosition(e.target.value)}
                placeholder="Ej.: Demandante / Actor"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <datalist id="client-position-suggestions">
                {CLIENT_POSITION_SUGGESTIONS.map((pos) => (
                  <option key={pos} value={pos} />
                ))}
              </datalist>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-case"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Número de autos
              </label>
              <input
                id="matter-case"
                type="text"
                value={caseNumber}
                onChange={(e) => setCaseNumber(e.target.value)}
                placeholder="Ej.: 412/2026"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-nig"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                NIG
              </label>
              <input
                id="matter-nig"
                type="text"
                value={nig}
                onChange={(e) => setNig(e.target.value)}
                placeholder="NIG"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-phase"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Fase procesal
              </label>
              <input
                id="matter-phase"
                type="text"
                value={proceduralPhase}
                onChange={(e) => setProceduralPhase(e.target.value)}
                placeholder="Ej.: Contestación, Audiencia previa..."
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-claim"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Cuantía (€)
              </label>
              <input
                id="matter-claim"
                type="number"
                step="0.01"
                min="0"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-opened"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Fecha de apertura
              </label>
              <input
                id="matter-opened"
                type="date"
                value={openedAt}
                onChange={(e) => setOpenedAt(e.target.value)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-opposing"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Parte contraria
              </label>
              <input
                id="matter-opposing"
                type="text"
                value={opposingParty}
                onChange={(e) => setOpposingParty(e.target.value)}
                placeholder="Parte contraria"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-counsel"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Letrado contrario
              </label>
              <input
                id="matter-counsel"
                type="text"
                value={opposingCounsel}
                onChange={(e) => setOpposingCounsel(e.target.value)}
                placeholder="Letrado contrario"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-procurator"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Procurador
              </label>
              <input
                id="matter-procurator"
                type="text"
                value={procurator}
                onChange={(e) => setProcurator(e.target.value)}
                placeholder="Procurador"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 4. Honorarios y responsable */}
        <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3.5">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Honorarios, hoja de encargo y responsable
          </p>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="matter-fee-type"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Modalidad de honorarios
              </label>
              <select
                id="matter-fee-type"
                value={feeType}
                onChange={(e) => setFeeType(e.target.value as MatterFeeType)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                {Object.entries(MATTER_FEE_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-fee-amount"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                {feeAmountLabel}
              </label>
              <input
                id="matter-fee-amount"
                type="number"
                step="0.01"
                min="0"
                value={feeAmount}
                onChange={(e) => setFeeAmount(e.target.value)}
                placeholder={feeType === "cuota_litis" ? "15" : "1500,00"}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-budget-hours"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Tope de horas presupuestadas
              </label>
              <input
                id="matter-budget-hours"
                type="number"
                step="0.5"
                min="0"
                value={budgetedHours}
                onChange={(e) => setBudgetedHours(e.target.value)}
                placeholder="Ej.: 20"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="matter-engagement"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Hoja de encargo
              </label>
              <select
                id="matter-engagement"
                value={engagementStatus}
                onChange={(e) =>
                  setEngagementStatus(e.target.value as EngagementStatus)
                }
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              >
                {Object.entries(ENGAGEMENT_STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="matter-responsible"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Responsable del expediente
              </label>
              <input
                id="matter-responsible"
                type="text"
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                placeholder="Abogado/a responsable"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 5. Campos propios del despacho */}
        {customFieldDefs.length > 0 && (
          <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-3.5">
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
              Campos propios del despacho
            </p>
            <div className="grid gap-3.5 sm:grid-cols-2">
              {customFieldDefs.map((field) => {
                const rawVal = customValues[field.field_key];
                return (
                  <div key={field.id} className="space-y-1.5">
                    <label
                      htmlFor={`mcf-val-${field.field_key}`}
                      className="block text-sm font-medium text-[var(--dd-text-primary)]"
                    >
                      {field.label}
                    </label>
                    {field.field_type === "boolean" ? (
                      <label className="inline-flex items-center gap-2 text-sm text-[var(--dd-text-secondary)] cursor-pointer pt-1">
                        <input
                          id={`mcf-val-${field.field_key}`}
                          type="checkbox"
                          checked={Boolean(rawVal)}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [field.field_key]: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded accent-[var(--dd-primary)]"
                        />
                        <span>Sí</span>
                      </label>
                    ) : field.field_type === "select" ? (
                      <select
                        id={`mcf-val-${field.field_key}`}
                        value={String(rawVal ?? "")}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.field_key]: e.target.value || null,
                          }))
                        }
                        className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                      >
                        <option value="">— Sin seleccionar —</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`mcf-val-${field.field_key}`}
                        type={
                          field.field_type === "number"
                            ? "number"
                            : field.field_type === "date"
                            ? "date"
                            : "text"
                        }
                        value={String(rawVal ?? "")}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.field_key]:
                              field.field_type === "number"
                                ? e.target.value === ""
                                  ? null
                                  : Number(e.target.value)
                                : e.target.value,
                          }))
                        }
                        className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={
              loading ||
              !title.trim() ||
              (!clientId && (!newClientName.trim() || !newClientTaxId.trim()))
            }
            aria-busy={loading}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isEditing ? "Guardar cambios" : "Abrir expediente"}
                </span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
