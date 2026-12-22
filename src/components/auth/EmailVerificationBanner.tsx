"use client";

import { useState } from "react";
import { Loader2, MailWarning, RefreshCw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface EmailVerificationBannerProps {
  email: string;
}

export function EmailVerificationBanner({
  email,
}: EmailVerificationBannerProps) {
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleResend() {
    if (!email) return;
    setResending(true);
    setFeedback(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      setFeedback(
        error
          ? "No se pudo reenviar el correo. Inténtalo de nuevo en unos segundos."
          : "Correo de verificación reenviado. Revisa tu bandeja de entrada."
      );
    } catch {
      setFeedback("Error de conexión al reenviar el correo.");
    } finally {
      setResending(false);
    }
  }

  return (
    <div
      role="status"
      className="border-b border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 sm:px-6 lg:px-8"
    >
      <div className="mx-auto flex w-full max-w-[var(--dd-content-max-width)] flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 text-sm">
          <MailWarning
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dd-warning)]"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--dd-warning)]">
              Verifica tu correo electrónico ({email})
            </p>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Hasta que no verifiques tu correo no podrás crear clientes,
              expedientes ni documentos.{" "}
              {feedback && (
                <span className="font-medium text-[var(--dd-text-primary)]">
                  {feedback}
                </span>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={resending}
          aria-busy={resending}
          onClick={handleResend}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-warning-border)] bg-[var(--dd-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[34px]"
        >
          {resending ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Reenviando...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reenviar verificación</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
