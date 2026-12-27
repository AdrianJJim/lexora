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
  KeyRound,
  Loader2,
  MailCheck,
  RefreshCw,
  Scale,
  ShieldCheck,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { mapAuthError, registerSchema } from "@/lib/validation/auth";
import {
  clientInviteRegisterSchema,
  formatInviteCodeDisplay,
} from "@/lib/validation/portal";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";

interface RegisterFormProps {
  supabaseConfigured: boolean;
}

export function RegisterForm({ supabaseConfigured }: RegisterFormProps) {
  const router = useRouter();

  const [roleTab, setRoleTab] = useState<"lawyer" | "client">("lawyer");
  const [inviteCode, setInviteCode] = useState("");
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

    if (roleTab === "client") {
      const parsedClient = clientInviteRegisterSchema.safeParse({
        inviteCode,
        firstName,
        lastName,
        email,
        password,
      });

      if (!parsedClient.success) {
        setError(
          parsedClient.error.issues[0]?.message ??
            "Revisa los datos del formulario."
        );
        return;
      }

      setLoading(true);
      setStatusLabel("Validando código de invitación...");
      try {
        const verifyRes = await fetch("/api/portal/verify-invite", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inviteCode: parsedClient.data.inviteCode }),
        });
        const verifyData = (await verifyRes.json()) as {
          ok?: boolean;
          firmName?: string;
          error?: string;
        };

        if (!verifyRes.ok || !verifyData.ok) {
          setError(
            verifyData.error ??
              "El código de invitación no es válido o ha caducado."
          );
          setLoading(false);
          return;
        }

        setStatusLabel("Activando tu portal...");
        const supabase = createClient();
        const fullName =
          `${parsedClient.data.firstName} ${parsedClient.data.lastName}`.trim();

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: parsedClient.data.email,
          password: parsedClient.data.password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              role: "client",
              invite_code: parsedClient.data.inviteCode,
              first_name: parsedClient.data.firstName,
              last_name: parsedClient.data.lastName,
              full_name: fullName,
              firm_name: verifyData.firmName ?? "Despacho Jurídico",
            },
          },
        });

        if (signUpError) {
          setError(mapAuthError(signUpError.message));
          setLoading(false);
          return;
        }

        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setError(
            "Ya existe una cuenta con este correo electrónico. Entra en «Ya tengo cuenta», inicia sesión e introduce tu código de invitación dentro del portal."
          );
          setLoading(false);
          return;
        }

        const isVerified = Boolean(data.user?.email_confirmed_at);
        if (data.session && isVerified) {
          document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
          router.replace("/portal");
          return;
        }

        setPendingVerificationEmail(parsedClient.data.email);
        setLoading(false);
        return;
      } catch {
        setError("No se pudo conectar con el servicio de registro.");
        setLoading(false);
        return;
      }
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
            role: "lawyer",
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
            electrónico no podrás operar en la aplicación.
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
      <div
        role="tablist"
        aria-label="Tipo de cuenta"
        className="grid grid-cols-2 gap-1.5 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={roleTab === "lawyer"}
          onClick={() => {
            setRoleTab("lawyer");
            setError(null);
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] px-3 py-2 text-sm font-semibold transition-colors min-h-[38px] ${
            roleTab === "lawyer"
              ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)]"
              : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <Scale className="h-4 w-4" aria-hidden="true" />
          <span>Abogado</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={roleTab === "client"}
          onClick={() => {
            setRoleTab("client");
            setError(null);
          }}
          className={`inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] px-3 py-2 text-sm font-semibold transition-colors min-h-[38px] ${
            roleTab === "client"
              ? "bg-[var(--dd-primary)] text-[var(--dd-text-on-primary)]"
              : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
          }`}
        >
          <User className="h-4 w-4" aria-hidden="true" />
          <span>Cliente</span>
        </button>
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

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="register-firstname"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Nombre *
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
              Apellidos *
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

        {roleTab === "client" ? (
          <div className="space-y-1.5">
            <label
              htmlFor="register-invite-code"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Código de invitación del despacho *
            </label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-primary)]"
                aria-hidden="true"
              />
              <input
                id="register-invite-code"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                onBlur={() => {
                  if (inviteCode.trim()) {
                    setInviteCode(formatInviteCodeDisplay(inviteCode));
                  }
                }}
                placeholder="Ej.: LX-4K9M-2P7Q"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] py-2.5 pl-10 pr-3.5 font-mono text-sm uppercase tracking-wider text-[var(--dd-text-primary)] placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label
              htmlFor="register-firm"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Nombre del despacho *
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
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="register-email"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Correo electrónico *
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
            Contraseña *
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
          disabled={
            loading ||
            !firstName.trim() ||
            !lastName.trim() ||
            !email.trim() ||
            !password ||
            (roleTab === "client" ? !inviteCode.trim() : !firmName.trim())
          }
          aria-busy={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] active:bg-[var(--dd-primary-pressed)] min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{statusLabel}</span>
            </>
          ) : (
            <>
              <span>
                {roleTab === "client" ? "Activar mi portal" : "Crear cuenta"}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
        <span className="px-3 text-xs text-[var(--dd-text-muted)]">
          {roleTab === "client" ? "o activa tu código con" : "o regístrate con"}
        </span>
        <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
      </div>

      <GoogleAuthButton
        mode="register"
        supabaseConfigured={supabaseConfigured}
        onError={(msg) => setError(msg)}
        role={roleTab}
        inviteCode={inviteCode}
        requireInviteCode={roleTab === "client"}
        nextPath={roleTab === "client" ? "/portal" : "/app"}
        labelOverride={roleTab === "client" ? "Continuar con Google" : undefined}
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
