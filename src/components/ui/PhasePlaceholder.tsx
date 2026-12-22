import Link from "next/link";
import { ArrowLeft, Layers } from "lucide-react";

interface PhasePlaceholderProps {
  title: string;
  description: string;
  phaseLabel: string;
  highlights: string[];
}

export function PhasePlaceholder({
  title,
  description,
  phaseLabel,
  highlights,
}: PhasePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--dd-primary-text-on-soft)]">
            <Layers className="h-3 w-3" aria-hidden="true" />
            {phaseLabel}
          </span>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            {title}
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">{description}</p>
        </div>

        <Link
          href="/app"
          className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Volver a Inicio</span>
        </Link>
      </div>

      <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6">
        <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
          Qué incluirá este módulo
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-[var(--dd-text-secondary)]">
          {highlights.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--dd-primary)]"
                aria-hidden="true"
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
