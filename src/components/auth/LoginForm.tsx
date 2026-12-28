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
  MailCheck,
  RefreshCw,
  Scale,
  ShieldCheck,
  User,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  forgotPasswordSchema,
  loginSchema,
  mapAuthError,
} from "@/lib/validation/auth";
import {
  clientInviteRegisterSchema,
  formatInviteCodeDisplay,
} from "@/lib/validation/portal";
import { sanitizeInternalRedirectPath } from "@/lib/security/url-guard";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";

interface LoginFormProps {
  supabaseConfigured: boolean;
}

type AccessRoleTab = "lawyer" | "client";
type ClientMode = "invite" | "password";

export function LoginForm({ supabaseConfigured }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/app";
  const oauthError = searchParams.get("error");
  const resetSuccessParam = searchParams.get("reset") === "ok";
  const initialForgotView = searchParams.get("vista") === "recuperar";
  const initialRole: AccessRoleTab =
    searchParams.get("tipo") === "cliente" || nextPath.startsWith("/portal")
      ? "client"
      : "lawyer";

  const [roleTab, setRoleTab] = useState<AccessRoleTab>(initialRole);
  const [clientMode, setClientMode] = useState<ClientMode>(
    searchParams.get("modo") === "clave" ? "password" : "invite"
  );
  const [forgotPasswordMode, setForgotPasswordMode] =
    useState<boolean>(initialForgotView);
  const [resetEmailSentTo, setResetEmailSentTo] = useState<string | null>(null);
  const [resendingReset, setResendingReset] = useState(false);
  const [resetResendMessage, setResetResendMessage] = useState<string | null>(
    null
  );

  // Campos de inicio de sesión (Abogado o Cliente con cuenta activa)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // Campos adicionales para activación de Cliente con código de invitación
  const [inviteCode, setInviteCode] = useState(searchParams.get("codigo") || "");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [pendingClientEmail, setPendingClientEmail] = useState<string | null>(
    null
  );
  const [resending, setResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [statusLabel, setStatusLabel] = useState("Entrando...");
  const initialErrorMessage =
    oauthError === "lawyer_account_google"
      ? "Esa cuenta de Google pertenece a un despacho de abogados. Accede desde la pestaña «Abogado»."
      : oauthError === "client_account_google"
      ? "Esa cuenta de Google pertenece a un portal de cliente. Accede desde la pestaña «Cliente»."
      : oauthError
      ? "No se pudo completar el acceso con Google. Inténtalo de nuevo."
      : null;
  const [error, setError] = useState<string | null>(initialErrorMessage);

  useEffect(() => {
    try {
      window.localStorage.removeItem("lexora-remembered-email");
    } catch {
      // ignore storage errors
    }
  }, []);

  function switchRoleTab(nextRole: AccessRoleTab) {
    setRoleTab(nextRole);
    setError(null);
    setPendingClientEmail(null);
    setForgotPasswordMode(false);
    setResetEmailSentTo(null);
    setResetResendMessage(null);
  }

  function openForgotPassword() {
    setForgotPasswordMode(true);
    setResetEmailSentTo(null);
    setResetResendMessage(null);
    setError(null);
  }

  function closeForgotPassword() {
    setForgotPasswordMode(false);
    setResetEmailSentTo(null);
    setResetResendMessage(null);
    setError(null);
  }

  async function handleRequestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResetResendMessage(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase aún no está configurado en este entorno. Añade NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Introduce un correo electrónico válido."
      );
      return;
    }

    setLoading(true);
    setStatusLabel("Enviando enlace de recuperación...");
    try {
      const supabase = createClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        parsed.data.email,
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );

      if (resetError) {
        setError(mapAuthError(resetError.message));
        setLoading(false);
        return;
      }

      setResetEmailSentTo(parsed.data.email);
      setLoading(false);
    } catch {
      setError("Error de conexión con el servidor de autenticación.");
      setLoading(false);
    }
  }

  async function handleResendPasswordReset() {
    if (!resetEmailSentTo) return;
    setResendingReset(true);
    setResetResendMessage(null);
    setError(null);
    try {
      const supabase = createClient();
      const { error: resendErr } = await supabase.auth.resetPasswordForEmail(
        resetEmailSentTo,
        {
          redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
        }
      );
      if (resendErr) {
        setError(mapAuthError(resendErr.message));
      } else {
        setResetResendMessage(
          "Hemos vuelto a enviar el enlace de recuperación."
        );
      }
    } catch {
      setError("No se pudo reenviar el enlace de recuperación.");
    } finally {
      setResendingReset(false);
    }
  }

  async function handlePasswordLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase aún no está configurado en este entorno. Añade NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    const parsed = loginSchema.safeParse({
      email,
      password,
      rememberMe,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del formulario."
      );
      return;
    }

    setLoading(true);
    setStatusLabel("Verificando credenciales...");
    try {
      const supabase = createClient();
      const { data: authData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });

      if (signInError || !authData.user) {
        setError(
          mapAuthError(
            signInError?.message ?? "No se pudo validar tu acceso."
          )
        );
        setLoading(false);
        return;
      }

      const secureSuffix =
        typeof window !== "undefined" && window.location.protocol === "https:"
          ? "; secure"
          : "";
      if (parsed.data.rememberMe) {
        document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax${secureSuffix}`;
        document.cookie = `lexora-session-alive=; path=/; max-age=0; samesite=lax${secureSuffix}`;
      } else {
        document.cookie = `lexora-remember=0; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax${secureSuffix}`;
        document.cookie = `lexora-session-alive=1; path=/; samesite=lax${secureSuffix}`;
      }

      // Resolver el rol real desde el perfil para dirigir al espacio correcto
      let actualRole: AccessRoleTab =
        authData.user.user_metadata?.role === "client" ? "client" : "lawyer";

      const { data: profileData } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", authData.user.id)
        .maybeSingle();

      const profileRole = (profileData as { role?: string } | null)?.role;
      if (profileRole === "client" || profileRole === "lawyer") {
        actualRole = profileRole;
      }

      // Si el usuario entra por la pestaña Cliente con una cuenta creada sin rol explícito
      // (por ejemplo, creada desde Supabase Auth Dashboard) y no tiene datos de despacho,
      // convertirla de forma segura a rol 'client' igual que hace el flujo de Google OAuth.
      const explicitlyRegisteredAsLawyer =
        authData.user.user_metadata?.role === "lawyer" ||
        Boolean(authData.user.user_metadata?.firm_name);

      if (
        roleTab === "client" &&
        actualRole === "lawyer" &&
        !explicitlyRegisteredAsLawyer
      ) {
        const { data: ensureData, error: ensureErr } = await supabase.rpc(
          "ensure_pending_client_role"
        );
        const ensureObj = (ensureData ?? {}) as {
          ok?: boolean;
          reason?: string;
        };
        if (!ensureErr && ensureObj.ok) {
          await supabase.auth.updateUser({ data: { role: "client" } });
          actualRole = "client";
        }
      }

      // Evitar confusión si un abogado intenta entrar por la pestaña de cliente o viceversa
      if (actualRole !== roleTab) {
        await supabase.auth.signOut();
        document.cookie = "lexora-remember=; path=/; max-age=0; samesite=lax";
        document.cookie = "lexora-session-alive=; path=/; max-age=0; samesite=lax";
        setError(
          actualRole === "client"
            ? "Esta cuenta corresponde a un portal de cliente. Selecciona «Cliente» arriba para acceder."
            : "Esta cuenta corresponde a un despacho de abogados. Selecciona «Abogado» arriba para acceder."
        );
        setLoading(false);
        return;
      }

      if (actualRole === "client") {
        setStatusLabel("Abriendo tu portal...");
        const safeClientNext = sanitizeInternalRedirectPath(nextPath, "/portal");
        router.replace(safeClientNext);
      } else {
        setStatusLabel("Entrando al despacho...");
        const safeLawyerNext = sanitizeInternalRedirectPath(nextPath, "/app");
        router.replace(safeLawyerNext);
      }
    } catch {
      setError("Error de conexión con el servidor de autenticación.");
      setLoading(false);
    }
  }

  async function handleClientInviteRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setResendMessage(null);

    if (!supabaseConfigured) {
      setError("Supabase aún no está configurado en este entorno.");
      return;
    }

    const parsed = clientInviteRegisterSchema.safeParse({
      inviteCode,
      firstName,
      lastName,
      email,
      password,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Revisa los datos del formulario."
      );
      return;
    }

    setLoading(true);
    setStatusLabel("Validando código de invitación...");

    try {
      const verifyRes = await fetch("/api/portal/verify-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: parsed.data.inviteCode }),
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

      setStatusLabel("Activando tu portal de cliente...");
      const supabase = createClient();
      const fullName = `${parsed.data.firstName} ${parsed.data.lastName}`.trim();

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
          data: {
            role: "client",
            invite_code: parsed.data.inviteCode,
            first_name: parsed.data.firstName,
            last_name: parsed.data.lastName,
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

      // Cuando el correo ya existe y la confirmación de email está activa,
      // Supabase devuelve identities vacío sin error para evitar enumeración.
      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          "Ya existe una cuenta con este correo electrónico. Entra en «Ya tengo cuenta», inicia sesión e introduce el nuevo código dentro del portal."
        );
        setLoading(false);
        return;
      }

      const isVerified = Boolean(data.user?.email_confirmed_at);
      if (data.session && isVerified) {
        document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
        setStatusLabel("Entrando en tu portal...");
        router.replace("/portal");
        return;
      }

      setPendingClientEmail(parsed.data.email);
      setLoading(false);
    } catch {
      setError("Error de conexión al activar tu invitación.");
      setLoading(false);
    }
  }

  async function handleResendClientEmail() {
    if (!pendingClientEmail) return;
    setResending(true);
    setResendMessage(null);
    setError(null);
    try {
      const supabase = createClient();
      const { error: resendErr } = await supabase.auth.resend({
        type: "signup",
        email: pendingClientEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (resendErr) {
        setError(mapAuthError(resendErr.message));
      } else {
        setResendMessage("Hemos vuelto a enviar el correo de confirmación.");
      }
    } catch {
      setError("No se pudo reenviar el correo de confirmación.");
    } finally {
      setResending(false);
    }
  }

  if (forgotPasswordMode) {
    if (resetEmailSentTo) {
      return (
        <div className="space-y-5">
          <div
            role="status"
            className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] p-5 space-y-3"
          >
            <div className="flex items-center gap-2.5 text-[var(--dd-success)]">
              <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h3 className="text-base font-semibold">
                Revisa tu bandeja de entrada
              </h3>
            </div>
            <p className="text-sm text-[var(--dd-text-primary)] leading-relaxed">
              Si existe una cuenta asociada a{" "}
              <strong className="font-semibold">{resetEmailSentTo}</strong>,
              recibirás un correo con un enlace seguro para crear una nueva
              contraseña.
            </p>
            <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
              Si no lo ves en un par de minutos, revisa la carpeta de correo no
              deseado o solicita un nuevo envío.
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

          {resetResendMessage && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{resetResendMessage}</span>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={closeForgotPassword}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Volver al inicio de sesión</span>
            </button>

            <button
              type="button"
              disabled={resendingReset}
              onClick={handleResendPasswordReset}
              className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[42px] cursor-pointer"
            >
              {resendingReset ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Reenviar enlace de recuperación</span>
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-[var(--dd-primary)]">
            <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
              Restablecer contraseña
            </h3>
          </div>
          <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
            Introduce el correo con el que accedes a Lexora y te enviaremos un
            enlace seguro para establecer una nueva contraseña.
          </p>
        </div>

        {!supabaseConfigured && (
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

        <form
          onSubmit={handleRequestPasswordReset}
          className="space-y-4"
          noValidate
        >
          <div className="space-y-1.5">
            <label
              htmlFor="forgot-password-email"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Correo electrónico *
            </label>
            <input
              id="forgot-password-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo electrónico"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading || !email.trim()}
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
                <span>Enviar enlace de recuperación</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={closeForgotPassword}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver al inicio de sesión</span>
          </button>
        </form>
      </div>
    );
  }

  if (pendingClientEmail) {
    return (
      <div className="space-y-5">
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-5 space-y-3"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-warning)]">
            <MailCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h3 className="text-base font-semibold">
              Confirma tu correo para entrar al portal
            </h3>
          </div>
          <p className="text-sm text-[var(--dd-text-primary)] leading-relaxed">
            Tu código de invitación ha quedado vinculado a{" "}
            <strong className="font-semibold">{pendingClientEmail}</strong>.
          </p>
          <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
            Abre el enlace que acabamos de enviarte por correo para verificar tu
            cuenta y entrar automáticamente en tu portal de cliente.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {resendMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{resendMessage}</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              setPendingClientEmail(null);
              setClientMode("password");
            }}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
          >
            <span>Ya confirmé mi correo · Iniciar sesión</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={handleResendClientEmail}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            {resending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            <span>Reenviar correo de confirmación</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Selector de rol Abogado / Cliente */}
      <div
        role="tablist"
        aria-label="Tipo de acceso"
        className="grid grid-cols-2 gap-1.5 rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={roleTab === "lawyer"}
          onClick={() => switchRoleTab("lawyer")}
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
          onClick={() => switchRoleTab("client")}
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

      {!supabaseConfigured && (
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
      )}

      {resetSuccessParam && !error && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Contraseña actualizada correctamente. Ya puedes iniciar sesión con
            tu nueva clave.
          </span>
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

      {roleTab === "client" && (
        <div className="space-y-4">
          <div className="flex rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-bg)] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setClientMode("invite");
                setError(null);
              }}
              className={`flex-1 rounded-[var(--dd-radius-sm)] px-3 py-1.5 font-semibold transition-colors ${
                clientMode === "invite"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              Tengo código de invitación
            </button>
            <button
              type="button"
              onClick={() => {
                setClientMode("password");
                setError(null);
              }}
              className={`flex-1 rounded-[var(--dd-radius-sm)] px-3 py-1.5 font-semibold transition-colors ${
                clientMode === "password"
                  ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                  : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              Ya tengo cuenta
            </button>
          </div>

          {clientMode === "invite" ? (
            <form
              onSubmit={handleClientInviteRegister}
              className="space-y-4"
              noValidate
            >
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3 text-xs text-[var(--dd-text-secondary)] leading-relaxed">
                Introduce el <strong>código de invitación</strong> que te
                proporcionó tu abogado para activar tu portal de cliente y
                consultar el estado de tus asuntos y documentos compartidos.
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="client-invite-code"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Código de invitación *
                </label>
                <div className="relative">
                  <KeyRound
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dd-primary)]"
                    aria-hidden="true"
                  />
                  <input
                    id="client-invite-code"
                    type="text"
                    required
                    value={inviteCode}
                    onChange={(e) =>
                      setInviteCode(e.target.value.toUpperCase())
                    }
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

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="client-firstname"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Nombre *
                  </label>
                  <input
                    id="client-firstname"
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
                    htmlFor="client-lastname"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Apellidos *
                  </label>
                  <input
                    id="client-lastname"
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
                  htmlFor="client-reg-email"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Correo electrónico *
                </label>
                <input
                  id="client-reg-email"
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
                  htmlFor="client-reg-password"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Crea tu contraseña *
                </label>
                <div className="relative">
                  <input
                    id="client-reg-password"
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
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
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
                  !inviteCode.trim() ||
                  !firstName.trim() ||
                  !lastName.trim() ||
                  !email.trim() ||
                  !password
                }
                aria-busy={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{statusLabel}</span>
                  </>
                ) : (
                  <>
                    <span>Activar mi portal de cliente</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
                <span className="px-3 text-xs text-[var(--dd-text-muted)]">
                  o activa tu código con
                </span>
                <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
              </div>

              <GoogleAuthButton
                mode="register"
                supabaseConfigured={supabaseConfigured}
                onError={(msg) => setError(msg)}
                nextPath="/portal"
                role="client"
                inviteCode={inviteCode}
                requireInviteCode={true}
                labelOverride="Continuar con Google"
              />
            </form>
          ) : (
            <form onSubmit={handlePasswordLogin} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Correo electrónico *
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Correo electrónico"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="client-login-password"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Contraseña *
                  </label>
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="text-xs font-semibold text-[var(--dd-primary)] transition-colors hover:text-[var(--dd-primary-hover)] focus-visible:outline-none focus-visible:underline cursor-pointer"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="client-login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Contraseña"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <label
                htmlFor="login-remember"
                className="inline-flex items-center gap-2.5 text-sm text-[var(--dd-text-secondary)] cursor-pointer select-none"
              >
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--dd-border)] accent-[var(--dd-primary)] cursor-pointer"
                />
                <span>Recuérdame en este dispositivo</span>
              </label>

              <button
                type="submit"
                disabled={loading || !email.trim() || !password}
                aria-busy={loading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>{statusLabel}</span>
                  </>
                ) : (
                  <>
                    <span>Entrar a mi portal</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
                <span className="px-3 text-xs text-[var(--dd-text-muted)]">
                  o entra con
                </span>
                <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
              </div>

              <GoogleAuthButton
                mode="login"
                supabaseConfigured={supabaseConfigured}
                onError={(msg) => setError(msg)}
                nextPath="/portal"
                role="client"
                requireInviteCode={false}
              />
            </form>
          )}
        </div>
      )}

      {roleTab === "lawyer" && (
        <>
          <form onSubmit={handlePasswordLogin} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Correo electrónico *
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Correo electrónico"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Contraseña *
                </label>
                <button
                  type="button"
                  onClick={openForgotPassword}
                  className="text-xs font-semibold text-[var(--dd-primary)] transition-colors hover:text-[var(--dd-primary-hover)] focus-visible:outline-none focus-visible:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Contraseña"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] transition-colors focus:border-[var(--dd-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <label
              htmlFor="login-remember"
              className="inline-flex items-center gap-2.5 text-sm text-[var(--dd-text-secondary)] cursor-pointer select-none"
            >
              <input
                id="login-remember"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--dd-border)] accent-[var(--dd-primary)] cursor-pointer"
              />
              <span>Recuérdame en este dispositivo</span>
            </label>

            <button
              type="submit"
              disabled={loading || !email.trim() || !password}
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
                  <span>Entrar al despacho</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
            <span className="px-3 text-xs text-[var(--dd-text-muted)]">
              o continúa con
            </span>
            <div className="flex-1 border-t border-[var(--dd-border-subtle)]" />
          </div>

          <GoogleAuthButton
            mode="login"
            supabaseConfigured={supabaseConfigured}
            onError={setError}
            nextPath={nextPath}
          />

          <div className="flex items-center justify-between border-t border-[var(--dd-border-subtle)] pt-4 text-sm text-[var(--dd-text-secondary)]">
            <span>¿Primera vez en Lexora?</span>
            <Link
              href="/register"
              className="font-semibold text-[var(--dd-primary)] transition-colors hover:text-[var(--dd-primary-hover)]"
            >
              Crear cuenta
            </Link>
          </div>
        </>
      )}

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--dd-success)]" aria-hidden="true" />
        <span>Sesión protegida</span>
      </p>
    </div>
  );
}
