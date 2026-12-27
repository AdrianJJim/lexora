"use client";

import { useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertCircle, Loader2, Plus, Save, Tag, Trash2, X } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import {
  createClientAction,
  trashClientAction,
  updateClientAction,
} from "@/app/actions/clients";
import { REFERRAL_SOURCE_SUGGESTIONS } from "@/lib/crm/constants";
import { clientSchema } from "@/lib/validation/crm";
import type {
  Client,
  ClientCustomFieldDefinition,
  ClientStatus,
  ClientType,
} from "@/types/database";

interface ClientFormDrawerProps {
  open: boolean;
  client?: Client | null;
  defaultStatus?: ClientStatus;
  customFieldDefs?: ClientCustomFieldDefinition[];
  onClose: () => void;
  onSaved?: (clientId?: string) => void;
  onTrashed?: () => void;
}

export function ClientFormDrawer({
  open,
  client,
  defaultStatus = "active",
  customFieldDefs = [],
  onClose,
  onSaved,
  onTrashed,
}: ClientFormDrawerProps) {
  const isEditing = Boolean(client);

  const [fullName, setFullName] = useState("");
  const [clientType, setClientType] = useState<ClientType>("individual");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [status, setStatus] = useState<ClientStatus>(defaultStatus);
  const [rgpdConsent, setRgpdConsent] = useState(false);
  const [referralSource, setReferralSource] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [customValues, setCustomValues] = useState<
    Record<string, string | number | boolean | null>
  >({});
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTagDraft("");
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
      setReferralSource(client.referral_source ?? "");
      setTags(client.tags ?? []);
      setCustomValues(client.custom_fields ?? {});
      setNotes(client.notes);
    } else {
      setFullName("");
      setClientType("individual");
      setTaxId("");
      setEmail("");
      setPhone("");
      setCity("");
      setAddress("");
      setStatus(defaultStatus);
      setRgpdConsent(false);
      setReferralSource("");
      setTags([]);
      setCustomValues({});
      setNotes("");
    }
  }, [open, client, defaultStatus]);

  function addTagFromDraft() {
    const clean = tagDraft.trim().slice(0, 40);
    if (!clean) return;
    if (!tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean]);
    }
    setTagDraft("");
  }

  function handleTagKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTagFromDraft();
    }
  }

  function removeTag(tag: string) {
    setTags((prev) => prev.filter((t) => t !== tag));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const finalTags =
      tagDraft.trim() &&
      !tags.some((t) => t.toLowerCase() === tagDraft.trim().toLowerCase())
        ? [...tags, tagDraft.trim().slice(0, 40)]
        : tags;

    const payload = {
      fullName,
      clientType,
      taxId,
      email,
      phone,
      address,
      city,
      status,
      rgpdConsent,
      referralSource,
      tags: finalTags,
      customFields: customValues,
      notes,
    };

    const parsed = clientSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa los campos.");
      return;
    }

    setLoading(true);
    try {
      const result = client
        ? await updateClientAction(client.id, parsed.data)
        : await createClientAction(parsed.data);

      if (!result.ok) {
        setError(result.error ?? "No se pudo guardar la ficha.");
        return;
      }

      onSaved?.(!client && "data" in result ? result.data?.id : client?.id);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  async function handleMoveToTrash() {
    if (!client) return;
    setTrashing(true);
    setError(null);
    try {
      const res = await trashClientAction(client.id);
      if (!res.ok) {
        setError(res.error ?? "No se pudo enviar el cliente a la papelera.");
        return;
      }
      onTrashed?.();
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
      title={
        isEditing
          ? "Editar ficha de cliente"
          : defaultStatus === "potential"
          ? "Nuevo cliente potencial"
          : "Nuevo cliente"
      }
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
              <option value="individual">Persona física (Particular)</option>
              <option value="company">Persona jurídica (Empresa)</option>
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
              <option value="potential">Potencial (consulta)</option>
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
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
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

        <div className="grid gap-4 sm:grid-cols-2">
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

          <div className="space-y-1.5">
            <label
              htmlFor="client-referral"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Cómo nos conoció
            </label>
            <input
              id="client-referral"
              type="text"
              list="client-referral-options"
              value={referralSource}
              onChange={(e) => setReferralSource(e.target.value)}
              placeholder="Recomendación, web, asesoría..."
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <datalist id="client-referral-options">
              {REFERRAL_SOURCE_SUGGESTIONS.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
          </div>
        </div>

        {/* Etiquetas */}
        <div className="space-y-1.5">
          <label
            htmlFor="client-tags-input"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Etiquetas
          </label>
          <div className="flex gap-2">
            <input
              id="client-tags-input"
              type="text"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={handleTagKeyDown}
              placeholder="Escribe una etiqueta (VIP, Iguala, Moroso...) y pulsa Intro"
              className="flex-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={addTagFromDraft}
              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Añadir</span>
            </button>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]"
                >
                  <Tag className="h-3 w-3 text-[var(--dd-primary)]" />
                  <span>{t}</span>
                  <button
                    type="button"
                    onClick={() => removeTag(t)}
                    aria-label={`Quitar etiqueta ${t}`}
                    className="ml-0.5 rounded-full p-0.5 hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Campos propios del despacho */}
        {customFieldDefs.length > 0 && (
          <div className="space-y-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]/60 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
              Campos propios del despacho
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {customFieldDefs.map((field) => {
                const val = customValues[field.field_key];
                const inputId = `cf-${field.field_key}`;

                if (field.field_type === "boolean") {
                  return (
                    <label
                      key={field.id}
                      htmlFor={inputId}
                      className="flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-primary)] cursor-pointer sm:col-span-2"
                    >
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={Boolean(val)}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.field_key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded accent-[var(--dd-primary)]"
                      />
                      <span>{field.label}</span>
                    </label>
                  );
                }

                if (field.field_type === "select") {
                  return (
                    <div key={field.id} className="space-y-1">
                      <label
                        htmlFor={inputId}
                        className="block text-xs font-medium text-[var(--dd-text-primary)]"
                      >
                        {field.label}
                      </label>
                      <select
                        id={inputId}
                        value={typeof val === "string" ? val : ""}
                        onChange={(e) =>
                          setCustomValues((prev) => ({
                            ...prev,
                            [field.field_key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                      >
                        <option value="">— Sin especificar —</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }

                return (
                  <div key={field.id} className="space-y-1">
                    <label
                      htmlFor={inputId}
                      className="block text-xs font-medium text-[var(--dd-text-primary)]"
                    >
                      {field.label}
                    </label>
                    <input
                      id={inputId}
                      type={
                        field.field_type === "number"
                          ? "number"
                          : field.field_type === "date"
                          ? "date"
                          : "text"
                      }
                      value={
                        val === null || val === undefined ? "" : String(val)
                      }
                      onChange={(e) =>
                        setCustomValues((prev) => ({
                          ...prev,
                          [field.field_key]:
                            field.field_type === "number" && e.target.value !== ""
                              ? Number(e.target.value)
                              : e.target.value,
                        }))
                      }
                      className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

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
          <span>Ha firmado el consentimiento RGPD</span>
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

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          {isEditing ? (
            <button
              type="button"
              disabled={loading || trashing}
              onClick={handleMoveToTrash}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-danger)] hover:opacity-90 min-h-[38px]"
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
              disabled={loading || trashing}
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || trashing || !fullName.trim() || !taxId.trim()}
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
                  <span>{isEditing ? "Guardar cambios" : "Crear cliente"}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </SlideOver>
  );
}
