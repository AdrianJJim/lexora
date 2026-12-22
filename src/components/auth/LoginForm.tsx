"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { loginSchema, mapAuthError } from "@/lib/validation/auth";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";

interface LoginFormProps {
  supabaseConfigured: boolean;
}

const REMEMBERED_EMAIL_KEY = "lexora-remembered-email";

export function LoginForm({ supabaseConfigured }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/app";
  const oauthError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusLabel, setStatusLabel] = useState("Entrando al despacho...");
  const [error, setError] = useState<string | null>(
    oauthError ? "No se pudo completar el acceso con Google. Inténtalo de nuevo." : null
  );

  useEffect(() => {
    try {
      const savedEmail = window.localStorage.getItem(REMEMBERED_EMAIL_KEY);
      if (savedEmail) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
      setError(parsed.error.issues[0]?.message ?? "Revisa los campos del formulario.");
      return;
    }

    setLoading(true);
    setStatusLabel("Verificando credenciales...");
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        setError(mapAuthError(signInError.message));
        setLoading(false);
        return;
      }

      // Persist "Recuérdame" preference and session-scoped cookie when unchecked
      if (parsed.data.rememberMe) {
        document.cookie = `lexora-remember=1; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
        document.cookie = "lexora-session-alive=; path=/; max-age=0; samesite=lax";
        try {
          window.localStorage.setItem(REMEMBERED_EMAIL_KEY, parsed.data.email);
        } catch {
          // ignore
        }
      } else {
        document.cookie = `lexora-remember=0; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
        // Session cookie (sin max-age): expira al cerrar el navegador
        document.cookie = "lexora-session-alive=1; path=/; samesite=lax";
        try {
          window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
        } catch {
          // ignore
        }
      }

      setStatusLabel("Entrando al despacho...");
      const safeNext = nextPath.startsWith("/app") ? nextPath : "/app";
      // Una sola navegación limpia sin doble renderizado; mantenemos loading=true hasta que cargue /app
      router.replace(safeNext);
    } catch {
      setError("Error de conexión con el servidor de autenticación.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {!supabaseConfigured && (
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-4 text-sm text-[var(--dd-text-primary)]"
        >
          <p className="font-semibold text-[var(--dd-warning)]">
            Entorno pendiente de conectar a Supabase
          </p>
          <p className="mt-1 text-[var(--dd-text-secondary)]">
            Configura <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
            y <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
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

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Correo electrónico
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
          <label
            htmlFor="login-password"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Contraseña
          </label>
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

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--dd-text-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--dd-success)]" aria-hidden="true" />
        <span>Sesión protegida</span>
      </p>
    </div>
  );
}
