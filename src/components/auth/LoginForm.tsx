"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { DemoCredentials } from "@/lib/supabase/config";
import { loginSchema, mapAuthError } from "@/lib/validation/auth";

interface LoginFormProps {
  supabaseConfigured: boolean;
  demoCredentials: DemoCredentials | null;
}

export function LoginForm({
  supabaseConfigured,
  demoCredentials,
}: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/app";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function performLogin(targetEmail: string, targetPassword: string) {
    setError(null);

    if (!supabaseConfigured) {
      setError(
        "Supabase aún no está configurado en este entorno. Añade NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    const parsed = loginSchema.safeParse({
      email: targetEmail,
      password: targetPassword,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Revisa los campos del formulario.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (signInError) {
        setError(mapAuthError(signInError.message));
        return;
      }

      const safeNext = nextPath.startsWith("/app") ? nextPath : "/app";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Error de conexión con el servidor de autenticación.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await performLogin(email, password);
  }

  async function handleDemoLogin() {
    if (!demoCredentials) return;
    setEmail(demoCredentials.email);
    setPassword(demoCredentials.password);
    await performLogin(demoCredentials.email, demoCredentials.password);
  }

  return (
    <div className="space-y-6">
      {!supabaseConfigured && (
        <div
          role="status"
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] p-4 text-sm text-[var(--dd-text-primary)]"
        >
          <p className="font-semibold text-[var(--dd-warning)]">
            Entorno pendiente de conectar a Supabase
          </p>
          <p className="mt-1 text-[var(--dd-text-secondary)]">
            Copia <code className="font-mono text-xs">.env.example</code> a{" "}
            <code className="font-mono text-xs">.env.local</code>, añade las claves
            de tu proyecto Supabase y ejecuta{" "}
            <code className="font-mono text-xs">
              supabase/migrations/001_initial_schema.sql
            </code>
            .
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
            placeholder="abogado@despacho.es"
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
              placeholder="Introduce tu contraseña"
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

        <button
          type="submit"
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] active:bg-[var(--dd-primary-pressed)] min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Accediendo...</span>
            </>
          ) : (
            <>
              <span>Entrar al despacho</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </form>

      {demoCredentials && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary-text-on-soft)]">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Acceso de prueba (Demo)</span>
              </div>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Correo:{" "}
                <span className="font-mono text-[var(--dd-text-primary)]">
                  {demoCredentials.email}
                </span>
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Clave:{" "}
                <span className="font-mono text-[var(--dd-text-primary)]">
                  {demoCredentials.password}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading || !supabaseConfigured}
              className="shrink-0 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              Entrar demo
            </button>
          </div>
        </div>
      )}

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
        <span>Datos ficticios de demostración · Aislamiento por usuario (RLS)</span>
      </p>
    </div>
  );
}
