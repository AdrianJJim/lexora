"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { mapAuthError } from "@/lib/validation/auth";
import { normalizeInviteCode } from "@/lib/validation/portal";

interface GoogleAuthButtonProps {
  mode: "login" | "register";
  supabaseConfigured: boolean;
  onError: (message: string) => void;
  nextPath?: string;
  role?: "lawyer" | "client";
  inviteCode?: string;
  requireInviteCode?: boolean;
  labelOverride?: string;
}

export function GoogleAuthButton({
  mode,
  supabaseConfigured,
  onError,
  nextPath = "/app",
  role = "lawyer",
  inviteCode = "",
  requireInviteCode = false,
  labelOverride,
}: GoogleAuthButtonProps) {
  const [loading, setLoading] = useState(false);
  const [googleEnabled, setGoogleEnabled] = useState<boolean | null>(null);

  // Comprobación en segundo plano al montar para que el clic sea inmediato.
  useEffect(() => {
    const config = getSupabaseConfig();
    if (!supabaseConfigured || !config) return;
    let active = true;
    fetch(`${config.url}/auth/v1/settings`, {
      headers: { apikey: config.anonKey },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { external?: { google?: boolean } } | null) => {
        if (active && typeof data?.external?.google === "boolean") {
          setGoogleEnabled(data.external.google);
        }
      })
      .catch(() => {
        // ignore background check errors
      });
    return () => {
      active = false;
    };
  }, [supabaseConfigured]);

  async function handleGoogleAuth() {
    const config = getSupabaseConfig();
    if (!supabaseConfigured || !config) {
      onError(
        "Supabase aún no está configurado en este entorno para iniciar sesión con Google."
      );
      return;
    }

    if (googleEnabled === false) {
      onError(
        "El acceso con Google aún no está activado en Supabase. Actívalo en Supabase → Authentication → Providers → Google."
      );
      return;
    }

    const normalizedCode = normalizeInviteCode(inviteCode);

    if (role === "client" && requireInviteCode) {
      if (normalizedCode.length < 6) {
        onError(
          "Introduce primero el código de invitación de tu despacho (ej.: LX-XXXX-XXXX) para continuar con Google."
        );
        return;
      }
    }

    setLoading(true);
    try {
      if (role === "client" && requireInviteCode) {
        const verifyRes = await fetch("/api/portal/verify-invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteCode: normalizedCode }),
        });
        const verifyData = (await verifyRes.json()) as {
          ok?: boolean;
          error?: string;
        };
        if (!verifyRes.ok || !verifyData.ok) {
          onError(
            verifyData.error ??
              "El código de invitación no es válido o ha caducado."
          );
          setLoading(false);
          return;
        }
      }

      // Guardar intención de rol y código opcional en cookies HttpOnly cortas
      await fetch("/api/portal/prepare-oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          inviteCode: role === "client" ? normalizedCode : undefined,
        }),
      });

      const supabase = createClient();
      const safeNext =
        nextPath.startsWith("/app") || nextPath.startsWith("/portal")
          ? nextPath
          : "/app";
      const redirectTo =
        safeNext === "/app" || safeNext === "/portal"
          ? `${window.location.origin}/auth/callback`
          : `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              safeNext
            )}`;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          queryParams: {
            access_type: "offline",
            prompt: "select_account",
          },
        },
      });

      if (error) {
        onError(mapAuthError(error.message));
        setLoading(false);
      }
    } catch {
      onError("No se pudo iniciar la autenticación con Google.");
      setLoading(false);
    }
  }

  const label =
    labelOverride ??
    (mode === "login"
      ? "Iniciar sesión con Google"
      : "Registrarse con Google");

  const missingRequiredInvite =
    role === "client" && requireInviteCode && !inviteCode.trim();

  return (
    <button
      type="button"
      onClick={handleGoogleAuth}
      disabled={loading || missingRequiredInvite}
      aria-busy={loading}
      className="inline-flex w-full items-center justify-center gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-primary)] transition-[background-color,border-color,opacity] enabled:hover:border-[var(--dd-border-strong)] enabled:hover:bg-[var(--dd-surface-hover)] min-h-[44px]"
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin text-[var(--dd-primary)]" aria-hidden="true" />
          <span>Conectando con Google...</span>
        </>
      ) : (
        <>
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12S6.8 21.5 12 21.5c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12Z"
            />
            <path
              fill="#34A853"
              d="M3.6 7.3 6.8 9.7C7.7 7.5 9.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.3Z"
            />
            <path
              fill="#FBBC05"
              d="M12 21.5c2.5 0 4.6-.8 6.2-2.3l-2.9-2.3c-.8.5-1.8.9-3.3.9-2.5 0-4.7-1.7-5.4-4L3.4 16.3c1.5 3.1 4.7 5.2 8.6 5.2Z"
            />
            <path
              fill="#4285F4"
              d="M21.1 14.2c0-.5-.1-.9-.1-1.3H12v3.9h5.5c-.3 1.2-1 2.2-2.2 2.9l2.9 2.3c1.7-1.6 2.9-4 2.9-7.8Z"
            />
          </svg>
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
