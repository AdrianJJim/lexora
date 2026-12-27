"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Loader2, Save, Trash2 } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import { CONTACT_TYPE_LABELS } from "@/lib/crm/constants";
import { contactSchema } from "@/lib/validation/crm";
import {
  createContactAction,
  trashContactAction,
  updateContactAction,
} from "@/app/actions/contacts";
import type { Contact, ContactType } from "@/types/database";

interface ContactFormDrawerProps {
  open: boolean;
  contact?: Contact | null;
  onClose: () => void;
  onSaved?: () => void;
}

const CONTACT_TYPES = Object.keys(CONTACT_TYPE_LABELS) as ContactType[];

export function ContactFormDrawer({
  open,
  contact,
  onClose,
  onSaved,
}: ContactFormDrawerProps) {
  const isEditing = Boolean(contact);
  const [contactType, setContactType] = useState<ContactType>("procurador");
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [barNumber, setBarNumber] = useState("");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (contact) {
      setContactType(contact.contact_type);
      setFullName(contact.full_name);
      setOrganization(contact.organization);
      setBarNumber(contact.bar_number);
      setTaxId(contact.tax_id);
      setEmail(contact.email);
      setPhone(contact.phone);
      setCity(contact.city);
      setNotes(contact.notes);
    } else {
      setContactType("procurador");
      setFullName("");
      setOrganization("");
      setBarNumber("");
      setTaxId("");
      setEmail("");
      setPhone("");
      setCity("");
      setNotes("");
    }
  }, [open, contact]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const parsed = contactSchema.safeParse({
      contactType,
      fullName,
      organization,
      barNumber,
      taxId,
      email,
      phone,
      city,
      notes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa los campos.");
      return;
    }

    setLoading(true);
    try {
      const res = contact
        ? await updateContactAction(contact.id, parsed.data)
        : await createContactAction(parsed.data);

      if (!res.ok) {
        setError(res.error ?? "No se pudo guardar el contacto.");
        return;
      }
      onSaved?.();
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleTrash() {
    if (!contact) return;
    setTrashing(true);
    setError(null);
    try {
      const res = await trashContactAction(contact.id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar a la papelera.");
        return;
      }
      onSaved?.();
      onClose();
    } finally {
      setTrashing(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar contacto" : "Nuevo contacto"}
      description="Guarda a procuradores, peritos, abogados contrarios, partes contrarias, juzgados y notarías. Solo el nombre es obligatorio."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="ct-type"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Tipo *
            </label>
            <select
              id="ct-type"
              value={contactType}
              onChange={(e) => setContactType(e.target.value as ContactType)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {CONTACT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CONTACT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ct-bar"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              N.º de colegiado
            </label>
            <input
              id="ct-bar"
              type="text"
              value={barNumber}
              onChange={(e) => setBarNumber(e.target.value)}
              placeholder="Ej.: ICPSE-1142"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="ct-name"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Nombre *
          </label>
          <input
            id="ct-name"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nombre completo o denominación"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="ct-org"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Despacho, empresa u órgano
          </label>
          <input
            id="ct-org"
            type="text"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            placeholder="Despacho profesional, gabinete, juzgado..."
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="ct-tax"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              NIF / CIF (opcional)
            </label>
            <input
              id="ct-tax"
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="NIF / CIF"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ct-phone"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Teléfono
            </label>
            <input
              id="ct-phone"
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
              htmlFor="ct-email"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Correo electrónico
            </label>
            <input
              id="ct-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo electrónico"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="ct-city"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Ciudad
            </label>
            <input
              id="ct-city"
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
            htmlFor="ct-notes"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Notas
          </label>
          <textarea
            id="ct-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Partido judicial, especialidad, observaciones..."
            className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          {isEditing ? (
            <button
              type="button"
              disabled={loading || trashing}
              onClick={handleTrash}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-danger)] min-h-[38px]"
            >
              {trashing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              <span>Enviar a papelera (30 días)</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !fullName.trim()}
              aria-busy={loading}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{isEditing ? "Guardar cambios" : "Guardar contacto"}</span>
            </button>
          </div>
        </div>
      </form>
    </SlideOver>
  );
}
