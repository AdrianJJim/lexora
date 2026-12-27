"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAuthError, resetPasswordSchema } from "@/lib/validation/auth";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";

interface ResetPasswordFormProps {
  supabaseConfigured: boolean;
}

type RecoveryStatus = "checking" | "ready" | "invalid" | "success";

export function ResetPasswordForm({
  supabaseConfigured,
}: ResetPasswordFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");

  const [status, setStatus] = useState<RecoveryStatus>(
    errorParam ? "invalid" : "checking"
  );
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [destinationPath, setDestinationPath] = useState<string>("/app");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<string | null>(
    errorParam
      ? "El enlace de recuperación ha caducado o ya ha sido utilizado. Solicita uno nuevo."
      : null
  );

  useEffect(() => {
    if (!supabaseConfigured || errorParam) {
      if (!supabaseConfigured) {
        setStatus("invalid");
      }
      return;
    }

    let cancelled = false;
    const supabase = createClient();

    // Comprobar si Supabase envió errores en el fragmento hash (#error=...)
    const hash = window.location.hash;
    if (hash.includes("error=")) {
      const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
      const hashErrorDesc =
        hashParams.get("error_description") || hashParams.get("error") || "";
      setError(mapAuthError(hashErrorDesc));
      setStatus("invalid");
      return;
    }

    const resolveUserSession = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (cancelled) return;

        if (user) {
          setAccountEmail(user.email ?? null);
          setStatus("ready");
          return;
        }

        // Si viene token implícito en el hash, esperar brevemente al evento onAuthStateChange
        if (!hash.includes("access_token=")) {
          setError(
            "El enlace de recuperación ha caducado o no es válido. Solicita uno nuevo."
          );
          setStatus("invalid");
        }
      } catch {
        if (!cancelled) {
          setError("No se pudo verificar tu enlace de recuperación.");
          setStatus("invalid");
        }
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (
        (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") &&
        session?.user
      ) {
        setAccountEmail(session.user.email ?? null);
        setError(null);
        setStatus("ready");
      }
    });

    void resolveUserSession();

    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled) {
        setStatus((current) => {
          if (current === "checking") {
            setError(
              "El enlace de recuperación ha caducado o no es válido. Solicita uno nuevo."
            );
            return "invalid";
          }
          return current;
        });
      }
    }, 3500);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      subscription.unsubscribe();
    };
  }, [supabaseConfigured, errorParam]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase aún no está configurado en este entorno. Añade las variables de entorno."
      );
      return;
    }

    const parsed = resetPasswordSchema.safeParse({
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del formulario."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data: updatedData, error: updateError } =
        await supabase.auth.updateUser({
          password: parsed.data.password,
        });

      if (updateError) {
        setError(mapAuthError(updateError.message));
        setLoading(false);
        return;
      }

      document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
      document.cookie = "lexora-session-alive=; path=/; max-age=0; samesite=lax";

      let nextDest = "/app";
      const updatedUser = updatedData.user;
      if (updatedUser) {
        let role: "lawyer" | "client" =
          updatedUser.user_metadata?.role === "client" ? "client" : "lawyer";

        const { data: profileData } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", updatedUser.id)
          .maybeSingle();

        const profileRole = (profileData as { role?: string } | null)?.role;
        if (profileRole === "client" || profileRole === "lawyer") {
          role = profileRole;
        }
        nextDest = role === "client" ? "/portal" : "/app";
      }

      setDestinationPath(nextDest);
      setStatus("success");
      setLoading(false);
    } catch {
      setError("Error de conexión al actualizar la contraseña.");
      setLoading(false);
    }
  }

  async function handleBackToLoginAfterSuccess() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // ignore sign-out error
    }
    document.cookie = "lexora-remember=; path=/; max-age=0; samesite=lax";
    document.cookie = "lexora-session-alive=; path=/; max-age=0; samesite=lax";
    router.replace("/login?reset=ok");
  }

  if (status === "checking") {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center gap-3 py-10 text-center"
      >
        <Loader2
          className="h-6 w-6 animate-spin text-[var(--dd-primary)]"
          aria-hidden="true"
        />
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Verificando tu enlace de recuperación...
        </p>
      </div>
    );
  }

  if (status === "invalid") {
    return (
      <div className="space-y-5">
        {!supabaseConfigured ? (
          <div
            role="status"
            className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-4 text-sm text-[var(--dd-text-primary)]"
          >
            <p className="font-semibold text-[var(--dd-warning)]">
              Entorno pendiente de conectar a Supabase
            </p>
            <p className="mt-1 text-[var(--dd-text-secondary)]">
              Configura{" "}
              <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
              y{" "}
              <code className="font-mono text-xs">
                NEXT_PUBLIC_SUPABASE_ANON_KEY
              </code>{" "}
              en las variables de entorno.
            </p>
          </div>
        ) : (
          <div
            role="alert"
            className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] p-5 space-y-2.5"
          >
            <div className="flex items-center gap-2.5 text-[var(--dd-danger)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="text-base font-semibold">
                Enlace caducado o no válido
              </h2>
            </div>
            <p className="text-sm text-[var(--dd-text-primary)] leading-relaxed">
              {error ??
                "El enlace de recuperación ha caducado o ya fue utilizado."}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <Link
            href="/login?vista=recuperar"
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>Solicitar un nuevo enlace</span>
          </Link>

          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al inicio de sesión</span>
          </Link>
        </div>
      </div>
    );
  }

  if (status === "success") {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-5 space-y-2.5"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-success)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold">
              Contraseña restablecida
            </h2>
          </div>
          <p className="text-sm text-[var(--dd-text-primary)] leading-relaxed">
            Tu nueva contraseña ya está activa. Puedes entrar directamente a tu
            espacio o volver al inicio de sesión.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => router.replace(destinationPath)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px] cursor-pointer"
          >
            <span>
              {destinationPath === "/portal"
                ? "Entrar a mi portal"
                : "Entrar al despacho"}
            </span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={signingOut}
            onClick={handleBackToLoginAfterSuccess}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[42px] cursor-pointer"
          >
            {signingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Volver al inicio de sesión</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {accountEmail && (
        <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-xs text-[var(--dd-text-secondary)]">
          Cuenta verificada:{" "}
          <strong className="font-semibold text-[var(--dd-text-primary)]">
            {accountEmail}
          </strong>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <label
            htmlFor="reset-new-password"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Nueva contraseña *
          </label>
          <div className="relative">
            <input
              id="reset-new-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Nueva contraseña"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={
                showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
          <PasswordRequirements password={password} />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="reset-confirm-password"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Confirmar nueva contraseña *
          </label>
          <div className="relative">
            <input
              id="reset-confirm-password"
              type={showConfirmPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite tu nueva contraseña"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={
                showConfirmPassword
                  ? "Ocultar confirmación de contraseña"
                  : "Mostrar confirmación de contraseña"
              }
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] cursor-pointer"
            >
              {showConfirmPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || !password || !confirmPassword}
          aria-busy={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] active:bg-[var(--dd-primary-pressed)] min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Guardando nueva contraseña...</span>
            </>
          ) : (
            <>
              <span>Guardar nueva contraseña</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
        <ShieldCheck
          className="h-3.5 w-3.5 text-[var(--dd-success)]"
          aria-hidden="true"
        />
        <span>Conexión cifrada de recuperación</span>
      </p>
    </div>
  );
}
