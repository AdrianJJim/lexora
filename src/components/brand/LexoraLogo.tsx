interface LexoraLogoProps {
  compact?: boolean;
}

export function LexoraLogo({ compact = false }: LexoraLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="flex h-8 w-8 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]"
        aria-hidden="true"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3v18" />
          <path d="M5 7h14" />
          <path d="M5 7l-2.5 6a3.5 3.5 0 0 0 5 0L5 7Z" />
          <path d="M19 7l-2.5 6a3.5 3.5 0 0 0 5 0L19 7Z" />
          <path d="M8 21h8" />
        </svg>
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Lexora
          </span>
          <span className="mt-0.5 text-[11px] font-medium tracking-[0.04em] uppercase text-[var(--dd-text-muted)]">
            CRM Jurídico
          </span>
        </div>
      )}
    </div>
  );
}
