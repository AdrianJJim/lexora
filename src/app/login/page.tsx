import type { Metadata } from "next";
import { Suspense } from "react";
import { Scale, FolderSearch, Clock, Sparkles } from "lucide-react";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LoginForm } from "@/components/auth/LoginForm";
import {
  getDemoCredentials,
  isSupabaseConfigured,
} from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Iniciar sesión",
};

const HIGHLIGHTS = [
  {
    icon: FolderSearch,
    title: "Todo el asunto en 5 segundos",
    desc: "Clientes, expedientes y búsqueda dentro de documentos unificados.",
  },
  {
    icon: Clock,
    title: "Control de plazos procesales",
    desc: "Cómputo orientativo según la LEC con alertas claras de vencimiento.",
  },
  {
    icon: Sparkles,
    title: "IA práctica para el abogado",
    desc: "Lectura automática de resoluciones y asistente con acciones reales.",
  },
];

export default function LoginPage() {
  const supabaseConfigured = isSupabaseConfigured();
  const demoCredentials = getDemoCredentials();

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex flex-col">
      <header className="flex h-[var(--dd-topbar-height)] items-center justify-between border-b border-[var(--dd-border-subtle)] px-4 sm:px-8">
        <LexoraLogo />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
        <div className="grid w-full max-w-[1000px] gap-8 lg:grid-cols-12 lg:items-center">
          {/* Columna editorial */}
          <section className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1 text-xs font-medium text-[var(--dd-text-secondary)]">
              <Scale className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
              <span>Gestión integral para pequeños despachos</span>
            </div>

            <div className="space-y-3">
              <h1 className="text-2xl sm:text-[32px] font-semibold leading-[1.2] tracking-[-0.02em] text-[var(--dd-text-primary)]">
                Cuando un cliente llama, su expediente está a un clic.
              </h1>
              <p className="text-sm sm:text-base text-[var(--dd-text-secondary)] leading-relaxed">
                Centraliza clientes, expedientes, documentación y plazos en un único
                espacio limpio, claro y apoyado por inteligencia artificial.
              </p>
            </div>

            <ul className="space-y-4 border-t border-[var(--dd-border-subtle)] pt-6">
              {HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-primary)]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                        {item.title}
                      </p>
                      <p className="text-sm text-[var(--dd-text-secondary)]">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Tarjeta de acceso */}
          <section className="lg:col-span-6">
            <div className="rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 sm:p-8">
              <div className="mb-6 space-y-1">
                <h2 className="text-xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
                  Accede a tu despacho
                </h2>
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  Introduce tus credenciales o entra directamente con la cuenta demo.
                </p>
              </div>

              <Suspense
                fallback={
                  <div className="h-48 animate-pulse rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)]" />
                }
              >
                <LoginForm
                  supabaseConfigured={supabaseConfigured}
                  demoCredentials={demoCredentials}
                />
              </Suspense>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
