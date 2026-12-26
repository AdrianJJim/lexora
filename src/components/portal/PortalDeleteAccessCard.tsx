"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { revokeOwnPortalAccessAction } from "@/app/actions/portal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

interface PortalDeleteAccessCardProps {
  firmName: string;
}

export function PortalDeleteAccessCard({ firmName }: PortalDeleteAccessCardProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmDelete() {
    setBusy(true);
    setError(null);
    try {
      const res = await revokeOwnPortalAccessAction();
      if (res && !res.ok) {
        setError(res.error ?? "No se pudo eliminar tu acceso al portal.");
        setConfirmOpen(false);
      }
    } catch {
      // redirect() lanza internamente en Next.js cuando tiene éxito
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-surface)] p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
            Eliminar mi acceso al portal
          </h2>
          <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
            Desvincula tu cuenta del portal de <strong>{firmName}</strong> y
            revoca tu URL del conector Claude/ChatGPT. Tus expedientes y
            documentos seguirán custodiados de forma segura por el despacho; si
            en el futuro deseas volver a entrar, tendrás que pedir un nuevo
            enlace de acceso a tu abogado.
          </p>
        </div>
      </div>

      {error && (
        <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]">
          {error}
        </p>
      )}

      <div>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirmOpen(true)}
          className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-2 text-xs font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-danger)] hover:text-white min-h-[40px]"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="h-4 w-4" />
          )}
          <span>Eliminar mi acceso al portal</span>
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Eliminar tu acceso al portal del cliente?"
        description={`Se cerrará tu sesión y dejarás de tener acceso al portal de ${firmName}. Para volver a acceder necesitarás que tu abogado te genere un nuevo enlace.`}
        confirmLabel="Sí, eliminar mi acceso"
        loading={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
