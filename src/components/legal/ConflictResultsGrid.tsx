"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Contact2,
  ExternalLink,
  Loader2,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
import type { ConflictCheckResult } from "@/lib/legal/conflicts";
import { CLIENT_STATUS_LABELS, CONTACT_TYPE_LABELS } from "@/lib/crm/constants";

export function ConflictResultsGrid({
  result,
  compact = false,
}: {
  result: ConflictCheckResult;
  compact?: boolean;
}) {
  const total =
    result.asClient.length +
    result.asOpposing.length +
    result.inContacts.length;

  return (
    <div className="space-y-4">
      {/* Nivel global */}
      {result.level === "ALTO" ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-xs"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-danger)]" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--dd-danger)]">
              Nivel de conflicto: ALTO ({total}{" "}
              {total === 1 ? "coincidencia" : "coincidencias"})
            </p>
            <p className="text-[var(--dd-text-secondary)]">
              Figura como parte contraria o letrado contrario en algún expediente
              o contacto del despacho. Revisa la compatibilidad deontológica antes
              de asumir el encargo.
            </p>
          </div>
        </div>
      ) : result.level === "REVISAR" ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-xs"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-warning)]" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--dd-warning)]">
              Nivel: Revisar ({total}{" "}
              {total === 1 ? "coincidencia" : "coincidencias"})
            </p>
            <p className="text-[var(--dd-text-secondary)]">
              Ya consta como cliente (activo, potencial o histórico) o figura en
              el directorio de contactos del despacho.
            </p>
          </div>
        </div>
      ) : (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-3 text-xs font-medium text-[var(--dd-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            Sin coincidencias para «{result.query || result.taxIdQuery}» en
            clientes, partes contrarias ni contactos.
          </span>
        </div>
      )}

      {/* Tres columnas estilo Despachator */}
      <div
        className={`grid gap-3 ${
          compact ? "grid-cols-1" : "md:grid-cols-3"
        }`}
      >
        {/* Columna 1: Como cliente */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-text-primary)]">
              <UserCheck className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
              <span>Como cliente</span>
            </span>
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--dd-text-secondary)]">
              {result.asClient.length}
            </span>
          </div>

          {result.asClient.length === 0 ? (
            <p className="text-xs text-[var(--dd-text-muted)] py-2">
              Sin coincidencias en clientes.
            </p>
          ) : (
            <ul className="space-y-2">
              {result.asClient.map((c) => (
                <li
                  key={c.id}
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[var(--dd-text-primary)]">
                      {c.full_name}
                    </span>
                    <Link
                      href={c.href}
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--dd-primary)] hover:underline"
                    >
                      <span>Ficha</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                  <p className="text-[11px] text-[var(--dd-text-secondary)]">
                    {CLIENT_STATUS_LABELS[c.status]}
                    {c.tax_id ? ` · ${c.tax_id}` : ""}
                    {c.city ? ` · ${c.city}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Columna 2: Como parte contraria */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-text-primary)]">
              <Briefcase className="h-3.5 w-3.5 text-[var(--dd-danger)]" />
              <span>Como parte contraria</span>
            </span>
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--dd-text-secondary)]">
              {result.asOpposing.length}
            </span>
          </div>

          {result.asOpposing.length === 0 ? (
            <p className="text-xs text-[var(--dd-text-muted)] py-2">
              No figura como contrario en ningún expediente.
            </p>
          ) : (
            <ul className="space-y-2">
              {result.asOpposing.map((m) => (
                <li
                  key={`${m.matter_id}-${m.role}`}
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-danger-border)] bg-[var(--dd-surface)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[var(--dd-text-primary)]">
                      {m.matched_name}
                    </span>
                    <Link
                      href={m.href}
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--dd-primary)] hover:underline tabular-nums"
                    >
                      <span>{m.reference_number}</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                  <p className="text-[11px] text-[var(--dd-danger)] font-medium">
                    {m.role} en «{m.title}»
                  </p>
                  <p className="text-[11px] text-[var(--dd-text-muted)]">
                    Cliente defendido: {m.client_name}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Columna 3: En contactos */}
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-text-primary)]">
              <Contact2 className="h-3.5 w-3.5 text-[var(--dd-info)]" />
              <span>En contactos</span>
            </span>
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[var(--dd-text-secondary)]">
              {result.inContacts.length}
            </span>
          </div>

          {result.inContacts.length === 0 ? (
            <p className="text-xs text-[var(--dd-text-muted)] py-2">
              Sin coincidencias en contactos.
            </p>
          ) : (
            <ul className="space-y-2">
              {result.inContacts.map((ct) => (
                <li
                  key={ct.id}
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-[var(--dd-text-primary)]">
                      {ct.full_name}
                    </span>
                    <Link
                      href={ct.href}
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--dd-primary)] hover:underline"
                    >
                      <span>Ver</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                  <p className="text-[11px] text-[var(--dd-text-secondary)]">
                    {CONTACT_TYPE_LABELS[ct.contact_type]}
                    {ct.organization ? ` · ${ct.organization}` : ""}
                    {ct.tax_id ? ` · ${ct.tax_id}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export function ConflictCheckerModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [taxId, setTaxId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ConflictCheckResult | null>(null);

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!query.trim() && !taxId.trim()) {
      setError("Escribe el nombre, la razón social o el NIF a comprobar.");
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
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-modal-heading"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-[780px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="min-w-0 space-y-1">
            <h2
              id="conflict-modal-heading"
              className="text-base font-semibold text-[var(--dd-text-primary)]"
            >
              Comprobar conflicto de intereses
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Escribe el nombre, razón social o NIF de quien consulta o de la
              parte contraria. Se revisan clientes, contrarios en expedientes y
              contactos.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="shrink-0 rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="grid gap-3 sm:grid-cols-12 sm:items-end"
          noValidate
        >
          <div className="space-y-1 sm:col-span-6">
            <label
              htmlFor="conf-query"
              className="block text-xs font-medium text-[var(--dd-text-primary)]"
            >
              Nombre o razón social *
            </label>
            <input
              id="conf-query"
              type="text"
              required={!taxId.trim()}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Persona o sociedad a comprobar"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1 sm:col-span-3">
            <label
              htmlFor="conf-tax"
              className="block text-xs font-medium text-[var(--dd-text-primary)]"
            >
              NIF / NIE / CIF (opcional)
            </label>
            <input
              id="conf-tax"
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="NIF / CIF"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-sm font-mono text-[var(--dd-text-primary)] placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={loading || (!query.trim() && !taxId.trim())}
              aria-busy={loading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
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

        {result && <ConflictResultsGrid result={result} />}

        <p className="border-t border-[var(--dd-border-subtle)] pt-3 text-[11px] text-[var(--dd-text-muted)]">
          La comprobación busca por nombre y NIF. Revisa siempre posibles siglas
          o nombres comerciales distintos a la denominación social.
        </p>
      </div>
    </div>
  );
}
