"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { ConflictAlertCard } from "@/components/legal/ConflictAlertCard";
import type { ConflictMatch } from "@/lib/legal/conflicts";
import {
  createClientAction,
  updateClientAction,
} from "@/app/actions/clients";
import { clientSchema } from "@/lib/validation/crm";
import type { Client, ClientStatus, ClientType } from "@/types/database";

interface ClientFormDrawerProps {
  open: boolean;
  client?: Client | null;
  onClose: () => void;
  onSaved?: (clientId?: string) => void;
}

export function ClientFormDrawer({
  open,
  client,
  onClose,
  onSaved,
}: ClientFormDrawerProps) {
  const isEditing = Boolean(client);

  const [fullName, setFullName] = useState("");
  const [clientType, setClientType] = useState<ClientType>("individual");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<ClientStatus>("active");
  const [rgpdConsent, setRgpdConsent] = useState(false);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<ConflictMatch[]>([]);
  const [checkingConflicts, setCheckingConflicts] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConflicts([]);
    if (client) {
      setFullName(client.full_name);
      setClientType(client.client_type);
      setTaxId(client.tax_id);
      setEmail(client.email);
      setPhone(client.phone);
      setCity(client.city);
      setAddress(client.address);
      setStatus(client.status);
      setRgpdConsent(client.rgpd_consent);
      setNotes(client.notes);
    } else {
      setFullName("");
      setClientType("individual");
      setTaxId("");
      setEmail("");
      setPhone("");
      setCity("");
      setAddress("");
      setStatus("active");
      setRgpdConsent(false);
      setNotes("");
    }
  }, [open, client]);

  useEffect(() => {
    if (!open) return;
    const hasQuery =
      fullName.trim().length >= 4 ||
      taxId.trim().length >= 5 ||
      email.trim().length >= 5 ||
      phone.trim().length >= 6;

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
            candidateName: fullName,
            candidateTaxId: taxId,
            candidateEmail: email,
            candidatePhone: phone,
            excludeClientId: client?.id,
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
  }, [open, fullName, taxId, email, phone, client?.id]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      fullName,
      clientType,
      taxId,
      email,
      phone,
      city,
      address,
      status,
      rgpdConsent,
      notes,
    };

    const parsed = clientSchema.safeParse(payload);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del formulario."
      );
      return;
    }

    setLoading(true);
    try {
      const result = client
        ? await updateClientAction(client.id, parsed.data)
        : await createClientAction(parsed.data);

      if (!result.ok) {
        setError(result.error ?? "No se pudo guardar el cliente.");
        return;
      }

      onSaved?.(result.data?.id ?? client?.id);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar ficha de cliente" : "Nuevo cliente"}
      description="Nombre o razón social y DNI / CIF / NIE son obligatorios. Se verifica su formato oficial y que no esté duplicado."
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
            htmlFor="client-fullname"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Nombre o razón social *
          </label>
          <input
            id="client-fullname"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nombre completo o razón social"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="client-type"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Tipo
            </label>
            <select
              id="client-type"
              value={clientType}
              onChange={(e) => setClientType(e.target.value as ClientType)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              <option value="individual">Particular</option>
              <option value="company">Empresa</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="client-status"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Estado
            </label>
            <select
              id="client-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ClientStatus)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              <option value="active">Activo</option>
              <option value="potential">Potencial</option>
              <option value="inactive">Inactivo</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="client-taxid"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              DNI / CIF / NIE *
            </label>
            <input
              id="client-taxid"
              type="text"
              required
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="DNI / CIF / NIE"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="client-phone"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Teléfono
            </label>
            <input
              id="client-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Teléfono"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="client-email"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Correo electrónico
            </label>
            <input
              id="client-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo electrónico"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="client-city"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Ciudad
            </label>
            <input
              id="client-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Ciudad"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="client-address"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Dirección postal
          </label>
          <input
            id="client-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Dirección"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <label
          htmlFor="client-rgpd"
          className="flex items-center gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-secondary)] cursor-pointer select-none"
        >
          <input
            id="client-rgpd"
            type="checkbox"
            checked={rgpdConsent}
            onChange={(e) => setRgpdConsent(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
          />
          <span>Consentimiento RGPD firmado / registrado</span>
        </label>

        <div className="space-y-1.5">
          <label
            htmlFor="client-notes"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Notas internas
          </label>
          <textarea
            id="client-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Observaciones relevantes del cliente"
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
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
                <span>{isEditing ? "Guardar cambios" : "Crear cliente"}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
