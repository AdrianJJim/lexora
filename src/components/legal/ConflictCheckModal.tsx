"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, Search, ShieldCheck, X } from "lucide-react";
import type { ConflictMatch } from "@/lib/legal/conflicts";
import { ConflictAlertCard } from "@/components/legal/ConflictAlertCard";

interface ConflictCheckModalProps {
  open: boolean;
  onClose: () => void;
}

export function ConflictCheckModal({
  open,
  onClose,
}: ConflictCheckModalProps) {
  const [name, setName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [opposingParty, setOpposingParty] = useState("");
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(false);
  const [conflicts, setConflicts] = useState<ConflictMatch[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleCheck(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!name.trim() && !taxId.trim() && !opposingParty.trim()) {
      setError("Introduce al menos un nombre, DNI/CIF o parte contraria.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/conflicts/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateName: name,
          candidateTaxId: taxId,
          opposingParty,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        conflicts?: ConflictMatch[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? "No se pudo comprobar el conflicto.");
        return;
      }
      setConflicts(data.conflicts ?? []);
      setChecked(true);
    } catch {
      setError("Error de conexión al comprobar conflictos.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-[540px] rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="conflict-modal-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Comprobar conflicto de intereses
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Cruza clientes, NIF/CIF y partes contrarias de todos tus
                expedientes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCheck} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="conf-name"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Posible cliente / persona
              </label>
              <input
                id="conf-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nombre o empresa"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="conf-tax"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                DNI / CIF / NIE{" "}
                <span className="text-[var(--dd-text-muted)]">(opcional)</span>
              </label>
              <input
                id="conf-tax"
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="DNI / CIF / NIE"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="conf-opp"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Posible parte contraria{" "}
              <span className="text-[var(--dd-text-muted)]">(opcional)</span>
            </label>
            <input
              id="conf-opp"
              type="text"
              value={opposingParty}
              onChange={(e) => setOpposingParty(e.target.value)}
              placeholder="Empresa o persona contraria"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-[var(--dd-danger)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Analizando base de datos...</span>
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                <span>Comprobar conflictos ahora</span>
              </>
            )}
          </button>
        </form>

        {checked &&
          (conflicts.length === 0 ? (
            <div className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-3.5 text-xs text-[var(--dd-success)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  Sin conflictos de intereses detectados
                </p>
                <p className="mt-0.5 text-[var(--dd-text-secondary)]">
                  No constan coincidencias entre tus clientes actuales y las
                  partes o letrados contrarios de tus expedientes.
                </p>
              </div>
            </div>
          ) : (
            <ConflictAlertCard conflicts={conflicts} />
          ))}
      </div>
    </div>
  );
}
