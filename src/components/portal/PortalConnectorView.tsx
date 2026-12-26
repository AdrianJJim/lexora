"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { formatDateTime } from "@/lib/crm/constants";
import {
  generatePortalConnectorTokenAction,
  revokePortalConnectorTokenAction,
} from "@/app/actions/portal";

interface PortalConnectorViewProps {
  initialToken: string | null;
  createdAt: string | null;
  firmName: string;
}

export function PortalConnectorView({
  initialToken,
  createdAt,
  firmName,
}: PortalConnectorViewProps) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(initialToken);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<"json" | "text" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const jsonUrl = token ? `${origin}/api/portal/connector/${token}` : "";
  const textUrl = token
    ? `${origin}/api/portal/connector/${token}?format=text`
    : "";

  async function handleGenerate() {
    setBusy(true);
    setError(null);
    try {
      const res = await generatePortalConnectorTokenAction();
      if (!res.ok || !res.data) {
        setError(res.error ?? "No se pudo generar tu URL personal.");
        return;
      }
      setToken(res.data.token);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    setBusy(true);
    setError(null);
    try {
      const res = await revokePortalConnectorTokenAction();
      if (!res.ok) {
        setError(res.error ?? "No se pudo desactivar la URL.");
        return;
      }
      setToken(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(url: string, kind: "json" | "text") {
    if (!url) return;
    await navigator.clipboard.writeText(url);
    setCopied(kind);
    setTimeout(() => setCopied(null), 2500);
  }

  return (
    <div className="space-y-6 max-w-[780px]">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
          {firmName} · Conexión externa de solo lectura
        </p>
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Conector Claude / ChatGPT
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Genera tu URL personal de solo lectura para consultar tus asuntos,
          citas, documentos compartidos y facturas directamente desde Claude o
          ChatGPT.
        </p>
      </div>

      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
            <Link2 className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Tu URL personal del portal
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
              Esta URL es privada e intransferible. Contiene únicamente los
              datos visibles en tu portal; nunca incluye notas internas ni
              borradores del despacho. Puedes regenerarla o revocarla en
              cualquier momento.
            </p>
          </div>
        </div>

        {error && (
          <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]">
            {error}
          </p>
        )}

        {token ? (
          <div className="space-y-4">
            <div className="space-y-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]/50 p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--dd-text-primary)]">
                  URL personal (JSON estructurado)
                </span>
                {createdAt && (
                  <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                    Creada el {formatDateTime(createdAt)}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 truncate rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 font-mono text-xs text-[var(--dd-text-primary)]">
                  {jsonUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy(jsonUrl, "json")}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
                >
                  {copied === "json" ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied === "json" ? "Copiada" : "Copiar URL"}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4">
              <span className="text-xs font-semibold text-[var(--dd-text-primary)]">
                URL en formato resumen legible (ideal para pegar en el chat)
              </span>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <code className="flex-1 truncate rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 font-mono text-xs text-[var(--dd-text-secondary)]">
                  {textUrl}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopy(textUrl, "text")}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                >
                  {copied === "text" ? (
                    <Check className="h-3.5 w-3.5 text-[var(--dd-success)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied === "text" ? "Copiada" : "Copiar resumen"}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Regenerar URL (invalida la anterior)</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRevoke()}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-danger)] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Revocar URL</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Link2 className="h-4 w-4" />
            )}
            <span>Generar mi URL personal</span>
          </button>
        )}
      </section>

      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--dd-success)]" />
          <h2 className="text-sm font-semibold text-[var(--dd-text-primary)]">
            Cómo usarlo en Claude o ChatGPT
          </h2>
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs text-[var(--dd-text-secondary)] leading-relaxed">
          <li>Pulsa <strong>Generar mi URL personal</strong> y copia el enlace.</li>
          <li>
            En Claude o ChatGPT, añade la URL como conector / fuente web o
            pégala al iniciar tu consulta pidiéndole que revise el estado de tu
            asunto, próximas citas o facturas.
          </li>
          <li>
            Si alguna vez compartes la URL por error, pulsa{" "}
            <strong>Regenerar URL</strong> o <strong>Revocar URL</strong> para
            desactivar inmediatamente el acceso anterior.
          </li>
        </ol>
      </section>
    </div>
  );
}
