"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Loader2,
  PhoneCall,
  X,
} from "lucide-react";
import { callRequestSchema } from "@/lib/validation/auth";

interface ScheduleCallModalProps {
  open: boolean;
  onClose: () => void;
}

const TIME_SLOTS = [
  "09:30 - 11:00",
  "11:00 - 13:00",
  "16:00 - 17:30",
  "17:30 - 19:00",
] as const;

function getDefaultNextWeekday(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
  }
  return date.toISOString().slice(0, 10);
}

export function ScheduleCallModal({ open, onClose }: ScheduleCallModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [firmName, setFirmName] = useState("");
  const [preferredDate, setPreferredDate] = useState(getDefaultNextWeekday);
  const [preferredSlot, setPreferredSlot] =
    useState<(typeof TIME_SLOTS)[number]>("11:00 - 13:00");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function handleResetAndClose() {
    setSubmitted(false);
    setError(null);
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const payload = {
      firstName,
      lastName,
      email,
      phone,
      firmName,
      preferredDate,
      preferredSlot,
      notes,
    };

    const parsed = callRequestSchema.safeParse(payload);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos obligatorios."
      );
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/call-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "No se pudo agendar la llamada.");
        return;
      }

      setSubmitted(true);
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setFirmName("");
      setNotes("");
    } catch {
      setError("Error de conexión al enviar la solicitud.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-call-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={handleResetAndClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[540px] max-h-[90dvh] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 shadow-[var(--dd-shadow-modal)]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
              <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Demostración personalizada</span>
            </div>
            <h2
              id="schedule-call-title"
              className="text-xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]"
            >
              Agendar llamada
            </h2>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Te enseñamos en 15 minutos cómo adaptar Lexora al día a día de tu despacho.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            aria-label="Cerrar ventana"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {submitted ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-[var(--dd-text-primary)]">
                Llamada agendada correctamente
              </h3>
              <p className="text-sm text-[var(--dd-text-secondary)]">
                Hemos registrado tu solicitud para el{" "}
                <span className="font-semibold text-[var(--dd-text-primary)] tabular-nums">
                  {preferredDate}
                </span>{" "}
                ({preferredSlot}). Te confirmaremos por correo en breve.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              Entendido
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="call-first-name"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Nombre *
                </label>
                <input
                  id="call-first-name"
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Nombre"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="call-last-name"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Apellidos *
                </label>
                <input
                  id="call-last-name"
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Apellidos"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="call-email"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Correo electrónico *
                </label>
                <input
                  id="call-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Correo electrónico"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="call-phone"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Teléfono *
                </label>
                <input
                  id="call-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Teléfono"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="call-firm"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Nombre del despacho <span className="text-[var(--dd-text-muted)]">(opcional)</span>
              </label>
              <input
                id="call-firm"
                type="text"
                value={firmName}
                onChange={(e) => setFirmName(e.target.value)}
                placeholder="Nombre del despacho"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="call-date"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Fecha preferida *
                </label>
                <div className="relative">
                  <input
                    id="call-date"
                    type="date"
                    required
                    min={new Date().toISOString().slice(0, 10)}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="call-slot"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Franja horaria *
                </label>
                <select
                  id="call-slot"
                  value={preferredSlot}
                  onChange={(e) =>
                    setPreferredSlot(e.target.value as (typeof TIME_SLOTS)[number])
                  }
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="call-notes"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                ¿Qué te gustaría ver en la llamada?{" "}
                <span className="text-[var(--dd-text-muted)]">(opcional)</span>
              </label>
              <textarea
                id="call-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cuéntanos brevemente el tamaño del despacho o tus necesidades"
                className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  loading ||
                  !firstName.trim() ||
                  !lastName.trim() ||
                  !email.trim() ||
                  !phone.trim() ||
                  !preferredDate
                }
                aria-busy={loading}
                className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Reservando...</span>
                  </>
                ) : (
                  <>
                    <Calendar className="h-4 w-4" aria-hidden="true" />
                    <span>Confirmar llamada</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
