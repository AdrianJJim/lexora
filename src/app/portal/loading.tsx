export default function PortalLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-7 w-56 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface)]" />
        <div className="h-4 w-80 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface)]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[1, 2, 3].map((k) => (
          <div
            key={k}
            className="h-24 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]"
          />
        ))}
      </div>
      <div className="h-64 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]" />
    </div>
  );
}
