"use client";

import Link from "next/link";
import { AlertTriangle, ExternalLink, Info, ShieldAlert } from "lucide-react";
import type { ConflictMatch } from "@/lib/legal/conflicts";

interface ConflictAlertCardProps {
  conflicts: ConflictMatch[];
  checking?: boolean;
}

export function ConflictAlertCard({
  conflicts,
  checking = false,
}: ConflictAlertCardProps) {
  if (!checking && conflicts.length === 0) return null;

  const hasHigh = conflicts.some((c) => c.severity === "high");

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-[var(--dd-radius-md)] border p-3.5 space-y-2.5 text-xs ${
        hasHigh
          ? "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]"
          : "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div
          className={`flex items-center gap-1.5 font-semibold ${
            hasHigh ? "text-[var(--dd-danger)]" : "text-[var(--dd-warning)]"
          }`}
        >
          {hasHigh ? (
            <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>
            {hasHigh
              ? `Alerta de conflicto de intereses (${conflicts.length})`
              : `Coincidencia detectada (${conflicts.length})`}
          </span>
        </div>
        {checking && (
          <span className="text-[11px] text-[var(--dd-text-muted)]">
            Comprobando...
          </span>
        )}
      </div>

      <ul className="space-y-2">
        {conflicts.slice(0, 4).map((c) => (
          <li
            key={c.id}
            className="flex items-start justify-between gap-2 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] px-2.5 py-2"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-[var(--dd-text-primary)] flex items-center gap-1.5">
                {c.severity === "info" && (
                  <Info className="h-3 w-3 shrink-0 text-[var(--dd-info)]" />
                )}
                <span>{c.title}</span>
              </p>
              <p className="text-[11px] text-[var(--dd-text-secondary)] leading-relaxed">
                {c.detail}
              </p>
            </div>
            <Link
              href={c.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--dd-primary)] hover:underline"
            >
              <span>Ver</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </li>
        ))}
      </ul>

      {hasHigh && (
        <p className="text-[11px] text-[var(--dd-text-secondary)] leading-relaxed">
          Verifica la compatibilidad deontológica (art. 13.4 Código Deontológico)
          antes de aceptar el encargo.
        </p>
      )}
    </div>
  );
}
