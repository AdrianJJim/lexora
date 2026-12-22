import type { Metadata } from "next";
import Link from "next/link";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Crear cuenta",
};

export default function RegisterPage() {
  const supabaseConfigured = isSupabaseConfigured();

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex flex-col">
      <header className="flex h-[var(--dd-topbar-height)] items-center justify-between border-b border-[var(--dd-border-subtle)] px-4 sm:px-8">
        <Link href="/" aria-label="Volver a la página principal de Lexora">
          <LexoraLogo />
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-[520px] rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 sm:p-8">
          <div className="mb-6 space-y-1">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Crea tu espacio en Lexora
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Tu despacho queda aislado con permisos propios. Usa solo datos ficticios
              para pruebas.
            </p>
          </div>

          <RegisterForm supabaseConfigured={supabaseConfigured} />
        </div>
      </main>
    </div>
  );
}
