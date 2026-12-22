"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAuthError, registerSchema } from "@/lib/validation/auth";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";

interface RegisterFormProps {
  supabaseConfigured: boolean;
}

export function RegisterForm({ supabaseConfigured }: RegisterFormProps) {
  const router = useRouter();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [firmName, setFirmName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusLabel, setStatusLabel] = useState("Creando cuenta...");
  const [error, setError] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<
    string | null
  >(null);
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResendMessage(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase aún no está configurado en este entorno. Añade las variables de entorno."
      );
      return;
    }

    const parsed = registerSchema.safeParse({
      firstName,
      lastName,
      firmName,
      email,
      password,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa los datos del formulario.");
      return;
    }

    setLoading(true);
    setStatusLabel("Creando cuenta...");
    try {
      const supabase = createClient();
      const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`.trim();
      const emailRedirectTo = `${window.location.origin}/auth/callback`;

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo,
          data: {
            first_name: parsed.data.firstName,
            last_name: parsed.data.lastName,
            full_name: fullName,
            firm_name: parsed.data.firmName,
          },
        },
      });

      if (signUpError) {
        setError(mapAuthError(signUpError.message));
        setLoading(false);
        return;
      }

      const isVerified = Boolean(data.user?.email_confirmed_at);
      if (data.session && isVerified) {
        document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
        setStatusLabel("Preparando tu despacho...");
        router.replace("/app");
        return;
      }

      // Mostrar pantalla destacada de verificación de correo
      setPendingVerificationEmail(parsed.data.email);
      setLoading(false);
    } catch {
      setError("No se pudo conectar con el servicio de registro.");
      setLoading(false);
    }
  }

  async function handleResendEmail() {
    if (!pendingVerificationEmail) return;
    setResending(true);
    setResendMessage(null);
    setError(null);
    try {
      const supabase = createClient();
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: pendingVerificationEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (resendError) {
        setError(mapAuthError(resendError.message));
      } else {
        setResendMessage("Hemos vuelto a enviar el correo de verificación.");
      }
    } catch {
      setError("No se pudo reenviar el correo de verificación.");
    } finally {
      setResending(false);
    }
  }

  if (pendingVerificationEmail) {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-warning)]">
            <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold">
              Verifica tu correo electrónico
            </h2>
          </div>
          <p className="text-sm text-[var(--dd-text-primary)] leading-relaxed">
            Hemos enviado un enlace de confirmación a{" "}
            <strong className="font-semibold">{pendingVerificationEmail}</strong>.
          </p>
          <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
            <strong>Importante:</strong> hasta que no verifiques tu correo
            electrónico no podrás crear clientes, abrir expedientes ni subir
            documentos en tu despacho.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {resendMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{resendMessage}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
          >
            <span>Ya lo verifiqué · Iniciar sesión</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          <button
            type="button"
            disabled={resending}
            aria-busy={resending}
            onClick={handleResendEmail}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            {resending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Reenviando correo...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Reenviar correo de verificación</span>
              </>
            )}
          </button>
        </div>

        <p className="text-center text-xs text-[var(--dd-text-muted)]">
          Si no lo ves en tu bandeja de entrada, revisa la carpeta de spam o correo
          no deseado.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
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
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="register-firstname"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Nombre
            </label>
            <input
              id="register-firstname"
              type="text"
              autoComplete="given-name"
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="Nombre"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-lastname"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Apellidos
            </label>
            <input
              id="register-lastname"
              type="text"
              autoComplete="family-name"
              required
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="Apellidos"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-firm"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Nombre del despacho
          </label>
          <input
            id="register-firm"
            type="text"
            autoComplete="organization"
            required
            value={firmName}
            onChange={(e) => setFirmName(e.target.value)}
            placeholder="Nombre del despacho"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="register-email"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Correo electrónico
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Correo electrónico"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="register-password"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Contraseña
          </label>
          <div className="relative">
            <input
              id="register-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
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

        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] active:bg-[var(--dd-primary-pressed)] min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{statusLabel}</span>
            </>
          ) : (
            <>
              <span>Crear cuenta</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
        <span className="px-3 text-xs text-[var(--dd-text-muted)]">
          o regístrate con
        </span>
        <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
      </div>

      <GoogleAuthButton
        mode="register"
        supabaseConfigured={supabaseConfigured}
        onError={setError}
      />

      <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] pt-4 text-sm text-[var(--dd-text-secondary)]">
        <span>¿Ya tienes cuenta?</span>
        <Link
          href="/login"
          className="font-semibold text-[var(--dd-primary)] transition-colors hover:text-[var(--dd-primary-hover)]"
        >
          Iniciar sesión
        </Link>
      </div>

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--dd-success)]" aria-hidden="true" />
        <span>Sesión protegida</span>
      </p>
    </div>
  );
}
