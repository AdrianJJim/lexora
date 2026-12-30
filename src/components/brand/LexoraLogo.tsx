interface LexoraLogoProps {
  compact?: boolean;
  hideSubtitleOnMobile?: boolean;
}

export function LexoraLogo({
  compact = false,
  hideSubtitleOnMobile = false,
}: LexoraLogoProps) {
  return (
    <div className="inline-flex items-center gap-2 sm:gap-2.5 select-none">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/lexora-icon.png"
          alt="Logo de Lexora"
          width={28}
          height={28}
          className="h-7 w-7 object-contain"
        />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="text-base font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Lexora
          </span>
          <span
            className={`mt-0.5 whitespace-nowrap text-[10px] sm:text-[11px] font-medium tracking-[0.04em] uppercase text-[var(--dd-text-muted)] ${
              hideSubtitleOnMobile ? "hidden sm:inline" : ""
            }`}
          >
            Gestión Jurídica
          </span>
        </div>
      )}
    </div>
  );
}
