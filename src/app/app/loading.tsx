export default function AppLoading() {
  return (
    <div className="space-y-8 animate-pulse" aria-busy="true" aria-label="Cargando despacho">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-44 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)]" />
          <div className="h-4 w-72 rounded-[var(--dd-radius-sm)] bg-[var(--dd-surface-raised)]" />
        </div>
        <div className="h-10 w-36 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)]" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div
            key={item}
            className="h-28 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5"
          >
            <div className="h-3.5 w-28 rounded bg-[var(--dd-surface-raised)]" />
            <div className="mt-4 h-8 w-16 rounded bg-[var(--dd-surface-raised)]" />
          </div>
        ))}
      </div>

      <div className="h-64 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]" />
    </div>
  );
}
