"use client";

import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { splitHighlightedPreview } from "@/lib/templates/variables";

interface HighlightedDraftPreviewProps {
  text: string;
  missingCount: number;
  maxHeightClass?: string;
}

export function HighlightedDraftPreview({
  text,
  missingCount,
  maxHeightClass = "max-h-[460px]",
}: HighlightedDraftPreviewProps) {
  const segments = splitHighlightedPreview(text);

  return (
    <div className="space-y-3">
      {/* Contador de datos por completar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border px-3 py-2 text-xs ${
          missingCount > 0
            ? "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] text-[var(--dd-warning)]"
            : "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
        }`}
      >
        <div className="flex items-center gap-2 font-semibold tabular-nums">
          {missingCount > 0 ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {missingCount === 1
                  ? "Queda 1 dato por completar (resaltado abajo)"
                  : `Quedan ${missingCount} datos por completar (resaltados abajo)`}
              </span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Todos los datos de la plantilla están completos</span>
            </>
          )}
        </div>
      </div>

      {/* Cuerpo renderizado con [COMPLETAR: ...] resaltados */}
      <div
        className={`${maxHeightClass} overflow-y-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 text-xs leading-relaxed text-[var(--dd-text-primary)] whitespace-pre-wrap font-sans`}
      >
        {segments.map((seg, idx) =>
          seg.isMissing ? (
            <mark
              key={idx}
              className="rounded-[3px] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-1 py-0.5 font-semibold text-[var(--dd-warning)]"
            >
              {seg.text}
            </mark>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] text-[var(--dd-text-muted)]">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Todo lo que se genera es un borrador. Revísalo entero antes de
          firmarlo y presentarlo.
        </span>
      </p>
    </div>
  );
}
