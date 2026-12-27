"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Scale, Search } from "lucide-react";
import type { ConflictCheckResult } from "@/lib/legal/conflicts";
import { ConflictResultsGrid } from "@/components/legal/ConflictResultsGrid";

export function ConflictsPageView() {
  const [query, setQuery] = useState("");
  const [taxId, setTaxId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConflictCheckResult | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!query.trim() && !taxId.trim()) {
      setError(
        "Introduce el nombre, la razón social o el NIF/CIF de quien consulta o de la parte contraria."
      );
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/conflicts/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, taxId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        result?: ConflictCheckResult;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.result) {
        setError(data.error ?? "No se pudo realizar la comprobación.");
        return;
      }
      setResult(data.result);
    } catch {
      setError("Error de conexión al comprobar el conflicto.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 max-w-[960px]">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Conflicto de intereses
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Comprobación manual previa a aceptar un encargo: revisa si la persona o
          sociedad ya es cliente, parte contraria en un expediente o figura en
          Contactos.
        </p>
      </div>

      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-5">
        <form
          onSubmit={handleSubmit}
          className="grid gap-3 sm:grid-cols-12 sm:items-end"
          noValidate
        >
          <div className="space-y-1.5 sm:col-span-6">
            <label
              htmlFor="page-conf-query"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Nombre, apellidos o razón social *
            </label>
            <input
              id="page-conf-query"
              type="text"
              required={!taxId.trim()}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ej.: Hostelería Sol del Sur o Roberto Castillo"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-3">
            <label
              htmlFor="page-conf-tax"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              NIF / NIE / CIF (opcional)
            </label>
            <input
              id="page-conf-tax"
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="NIF / CIF"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={loading || (!query.trim() && !taxId.trim())}
              aria-busy={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>Comprobar</span>
            </button>
          </div>
        </form>

        {error && (
          <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]">
            {error}
          </p>
        )}

        {result ? (
          <ConflictResultsGrid result={result} />
        ) : (
          <div className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-4 text-xs text-[var(--dd-text-secondary)]">
            <Scale className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-primary)]" />
            <div className="space-y-1">
              <p className="font-semibold text-[var(--dd-text-primary)]">
                Cómo interpretar el resultado
              </p>
              <p className="leading-relaxed">
                El informe separa las coincidencias en tres columnas: «Como
                cliente», «Como parte contraria» (con enlace directo al
                expediente) y «En contactos». Ten en cuenta que si una empresa
                usa un nombre comercial distinto a su razón social conviene
                comprobar ambos.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
