import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Restablecer contraseña",
};

export default function ResetPasswordPage() {
  const supabaseConfigured = isSupabaseConfigured();

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex flex-col">
      <header className="sticky top-0 z-[var(--dd-z-topbar)] border-b border-[var(--dd-border)] bg-[var(--dd-surface)]">
        <div className="mx-auto flex h-[var(--dd-topbar-height)] w-full max-w-[var(--dd-content-max-width)] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="Volver a la página principal de Lexora"
            className="shrink-0"
          >
            <LexoraLogo />
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs sm:text-sm font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[38px]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ir al acceso</span>
              <span className="sm:hidden">Acceso</span>
            </Link>
            <LanguageToggle compact />
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
        <div className="w-full max-w-[520px] rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 sm:p-8">
          <div className="mb-6 space-y-1">
            <h1 className="text-xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              Crea una nueva contraseña
            </h1>
            <p className="text-sm text-[var(--dd-text-secondary)]">
              Elige una contraseña segura para recuperar el acceso a tu cuenta
              de Lexora.
            </p>
          </div>

          <Suspense
            fallback={
              <div className="h-48 animate-pulse rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)]" />
            }
          >
            <ResetPasswordForm supabaseConfigured={supabaseConfigured} />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
