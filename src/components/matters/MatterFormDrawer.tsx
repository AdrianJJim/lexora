"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { ConflictAlertCard } from "@/components/legal/ConflictAlertCard";
import type { ConflictMatch } from "@/lib/legal/conflicts";
import { createMatterAction, updateMatterAction } from "@/app/actions/matters";
import { matterSchema } from "@/lib/validation/crm";
import { JURISDICTION_LABELS, MATTER_STATUS_LABELS } from "@/lib/crm/constants";
import type { Jurisdiction, Matter, MatterStatus } from "@/types/database";
import type { SimpleClientOption } from "@/components/documents/DocumentUploadModal";

interface MatterFormDrawerProps {
  open: boolean;
  matter?: Matter | null;
  clients: SimpleClientOption[];
  defaultClientId?: string;
  onClose: () => void;
  onSaved?: (matterId?: string) => void;
}

export function MatterFormDrawer({
  open,
  matter,
  clients,
  defaultClientId = "",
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
  const [status, setStatus] = useState<MatterStatus>("abierto");
  const [court, setCourt] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [nig, setNig] = useState("");
  const [opposingParty, setOpposingParty] = useState("");
  const [opposingCounsel, setOpposingCounsel] = useState("");
  const [procurator, setProcurator] = useState("");
  const [proceduralPhase, setProceduralPhase] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictMatch[]>([]);
  const [checkingConflicts, setCheckingConflicts] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConflicts([]);
    if (matter) {
      setClientId(matter.client_id);
      setNewClientName("");
      setNewClientTaxId("");
      setReferenceNumber(matter.reference_number);
      setTitle(matter.title);
      setJurisdiction(matter.jurisdiction);
      setStatus(matter.status);
      setCourt(matter.court);
      setCaseNumber(matter.case_number);
      setNig(matter.nig);
      setOpposingParty(matter.opposing_party);
      setOpposingCounsel(matter.opposing_counsel);
      setProcurator(matter.procurator);
      setProceduralPhase(matter.procedural_phase);
      setDescription(matter.description);
    } else {
      setClientId(defaultClientId || clients[0]?.id || "");
      setNewClientName("");
      setNewClientTaxId("");
      setReferenceNumber("");
      setTitle("");
      setJurisdiction("civil");
      setStatus("abierto");
      setCourt("");
      setCaseNumber("");
      setNig("");
      setOpposingParty("");
      setOpposingCounsel("");
      setProcurator("");
      setProceduralPhase("");
      setDescription("");
    }
  }, [open, matter, defaultClientId, clients]);

  useEffect(() => {
    if (!open) return;
    const checkNewClient = !isEditing && clientId === "";
    const hasQuery =
      opposingParty.trim().length >= 4 ||
      opposingCounsel.trim().length >= 4 ||
      (checkNewClient &&
        (newClientName.trim().length >= 4 || newClientTaxId.trim().length >= 5));

    if (!hasQuery) {
      setConflicts([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingConflicts(true);
      try {
        const res = await fetch("/api/conflicts/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            candidateName: checkNewClient ? newClientName : undefined,
            candidateTaxId: checkNewClient ? newClientTaxId : undefined,
            opposingParty,
            opposingCounsel,
            excludeMatterId: matter?.id,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          conflicts?: ConflictMatch[];
        };
        if (data.ok && Array.isArray(data.conflicts)) {
          setConflicts(data.conflicts);
        }
      } catch {
        // ignore abort/network glitches while typing
      } finally {
        setCheckingConflicts(false);
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    open,
    isEditing,
    clientId,
    newClientName,
    newClientTaxId,
    opposingParty,
    opposingCounsel,
    matter?.id,
  ]);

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
      status,
      court,
      caseNumber,
      nig,
      opposingParty,
      opposingCounsel,
      procurator,
      proceduralPhase,
      description,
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

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar expediente" : "Abrir expediente"}
      description="Si dejas el número en blanco se asignará una referencia automática correlativa."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <ConflictAlertCard
          conflicts={conflicts}
          checking={checkingConflicts}
        />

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
            placeholder="Título del asunto"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        {/* Selección de cliente o alta rápida */}
        <div className="space-y-1.5">
          <label
            htmlFor="matter-client"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Cliente *
          </label>
          <select
            id="matter-client"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            {!isEditing && (
              <option value="">— Cliente nuevo (crear al guardar) —</option>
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
                Nombre del nuevo cliente *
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

        <div className="grid gap-4 sm:grid-cols-2">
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
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="matter-ref"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Referencia{" "}
            <span className="text-[var(--dd-text-muted)]">
              (opcional, automática si se deja vacía)
            </span>
          </label>
          <input
            id="matter-ref"
            type="text"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            placeholder="Referencia automática"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="border-t border-[var(--dd-border-subtle)] pt-4 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Datos del procedimiento
          </p>

          <div className="space-y-1.5">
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
              placeholder="Órgano judicial o juzgado"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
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
                placeholder="Número de autos"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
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
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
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
                placeholder="Fase procesal"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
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
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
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
            disabled={loading}
            aria-busy={loading}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Guardando...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>{isEditing ? "Guardar cambios" : "Abrir expediente"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
