"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  FileSearch,
  Lock,
  PhoneCall,
  Scale,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { ScheduleCallModal } from "@/components/landing/ScheduleCallModal";
import { LandingLexorWidget } from "@/components/ai/LandingLexorWidget";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import type { UserRole } from "@/types/database";

interface LandingPageProps {
  isAuthenticated: boolean;
  userRole?: UserRole;
}

const FEATURES = [
  {
    icon: Users,
    title: "Clientes y expedientes conectados",
    description:
      "Cada cliente tiene su ficha y todos sus asuntos vinculados con órgano judicial, autos, parte contraria y bitácora de actuaciones.",
  },
  {
    icon: FileSearch,
    title: "Documentos con lectura y búsqueda interna",
    description:
      "Sube PDFs, resoluciones o contratos, ábrelos sin descargar y encuéntralos buscando por cualquier frase de su contenido.",
  },
  {
    icon: Search,
    title: "Respuesta inmediata al teléfono",
    description:
      "Buscador global Ctrl+K que localiza clientes, expedientes y documentación en segundos cuando suena el teléfono.",
  },
  {
    icon: Clock,
    title: "Plazos procesales bajo control",
    description:
      "Calculadora orientativa de días hábiles según la LEC (arts. 130, 131, 133 y 135.5) con alertas claras de vencimiento y tareas.",
  },
  {
    icon: Sparkles,
    title: "Lexor, tu asistente IA que actúa por ti",
    description:
      "Resume resoluciones, propone plazos para guardar en 1 clic, da de alta registros con validaciones reales y redacta borradores desde el expediente.",
  },
  {
    icon: Lock,
    title: "Seguridad y privacidad del despacho",
    description:
      "Acceso protegido, contraseñas robustas y aislamiento estricto de datos y archivos por cuenta en base de datos y almacenamiento.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Centraliza clientes y asuntos",
    desc: "Deja atrás carpetas sueltas, correos dispersos y hojas de cálculo. Toda la información del caso vive en una sola ficha.",
  },
  {
    step: "02",
    title: "Archiva y analiza resoluciones",
    desc: "Sube tus documentos una vez. Lexora extrae el texto para búsquedas rápidas y te ayuda a detectar fechas y plazos clave.",
  },
  {
    step: "03",
    title: "Pregunta o delega en tu IA",
    desc: "Consulta en qué punto está un expediente, anota nuevas actuaciones o prepara un borrador para el cliente en segundos.",
  },
];

export function LandingPage({
  isAuthenticated,
  userRole = "lawyer",
}: LandingPageProps) {
  const [callModalOpen, setCallModalOpen] = useState(false);
  const authenticatedHref = userRole === "client" ? "/portal" : "/app";
  const authenticatedLabel =
    userRole === "client" ? "Ir a mi portal" : "Ir al despacho";

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex flex-col">
      {/* Navegación pública */}
      <header className="sticky top-0 z-[var(--dd-z-topbar)] border-b border-[var(--dd-border)] bg-[var(--dd-surface)]">
        <div className="mx-auto flex h-[var(--dd-topbar-height)] w-full max-w-[var(--dd-content-max-width)] items-center justify-between gap-2 sm:gap-6 px-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="Inicio de Lexora"
            className="shrink-0"
          >
            <LexoraLogo hideSubtitleOnMobile />
          </Link>

          <nav
            aria-label="Secciones"
            className="hidden md:flex items-center gap-7 lg:gap-8 text-sm font-medium text-[var(--dd-text-secondary)]"
          >
            <a
              href="#funcionalidades"
              className="transition-colors hover:text-[var(--dd-text-primary)]"
            >
              Funcionalidades
            </a>
            <a
              href="#como-funciona"
              className="transition-colors hover:text-[var(--dd-text-primary)]"
            >
              Cómo funciona
            </a>
            <a
              href="#seguridad"
              className="transition-colors hover:text-[var(--dd-text-primary)]"
            >
              Seguridad
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-3 lg:gap-4">
            <LanguageToggle compact />
            <ThemeToggle compact />
            <Link
              href={isAuthenticated ? authenticatedHref : "/login"}
              className="inline-flex items-center justify-center whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              {isAuthenticated ? (
                <>
                  <span className="sm:hidden">
                    {userRole === "client" ? "Portal" : "Despacho"}
                  </span>
                  <span className="hidden sm:inline">{authenticatedLabel}</span>
                </>
              ) : (
                "Entrar"
              )}
            </Link>
            <button
              type="button"
              onClick={() => setCallModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              <PhoneCall className="h-3.5 w-3.5 hidden sm:inline shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Llamada</span>
              <span className="hidden sm:inline">Agendar llamada</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b border-[var(--dd-border-subtle)] px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="mx-auto grid w-full max-w-[var(--dd-content-max-width)] gap-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-1 text-xs font-medium text-[var(--dd-text-secondary)]">
                <Scale className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
                <span>CRM jurídico pensado para pequeños despachos</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--dd-text-primary)]">
                Todo tu despacho organizado, con IA que entiende cada expediente.
              </h1>

              <p className="max-w-[600px] text-base sm:text-lg text-[var(--dd-text-secondary)] leading-relaxed">
                Cuando un cliente llama, encuentras su ficha, su estado procesal,
                sus plazos y toda su documentación en un solo sitio y en segundos.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCallModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-3 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
                >
                  <PhoneCall className="h-4 w-4" aria-hidden="true" />
                  <span>Agendar llamada</span>
                </button>
                <a
                  href="#funcionalidades"
                  className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-5 py-3 text-sm font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[44px]"
                >
                  <span>Ver funcionalidades</span>
                </a>
                <Link
                  href={isAuthenticated ? authenticatedHref : "/login"}
                  className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-semibold text-[var(--dd-primary)] hover:text-[var(--dd-primary-hover)]"
                >
                  <span>
                    {isAuthenticated
                      ? userRole === "client"
                        ? "Abrir mi portal"
                        : "Abrir mi despacho"
                      : "Ya tengo cuenta"}
                  </span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Vista previa arquitectónica del producto */}
            <div className="lg:col-span-5">
              <div className="rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] pb-3">
                  <div className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-[var(--dd-primary)]" aria-hidden="true" />
                    <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
                      Expediente 2026/0014
                    </span>
                  </div>
                  <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--dd-primary-text-on-soft)]">
                    En trámite
                  </span>
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    Reclamación de cantidad · Arrendamiento local
                  </p>
                  <p className="text-xs text-[var(--dd-text-secondary)]">
                    Juzgado de 1ª Instancia nº 4 · Autos 418/2026 · Jurisdicción Civil
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                    <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                      Próximo plazo
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[var(--dd-warning)] tabular-nums">
                      En 4 días hábiles
                    </p>
                  </div>
                  <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3">
                    <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                      Documentos
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[var(--dd-text-primary)] tabular-nums">
                      6 archivos indexados
                    </p>
                  </div>
                </div>

                <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
                    <LexorAvatar size="xs" />
                    <span>Lexor · Tu asistente IA</span>
                  </div>
                  <p className="text-xs text-[var(--dd-text-secondary)] leading-relaxed">
                    «Demanda contestada el 12/01. Audiencia previa señalada y plazo de
                    proposición de prueba calculado con día de gracia hasta las 15:00.»
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Funcionalidades */}
        <section
          id="funcionalidades"
          className="px-4 py-16 sm:px-6 lg:px-8"
        >
          <div className="mx-auto w-full max-w-[var(--dd-content-max-width)] space-y-10">
            <div className="max-w-[640px] space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
                Funcionalidades
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
                Pocas herramientas, bien conectadas y pensadas para el día a día.
              </h2>
              <p className="text-sm sm:text-base text-[var(--dd-text-secondary)]">
                Todo lo necesario para llevar el despacho sin depender de carpetas
                dispersas ni hojas de cálculo.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 space-y-3"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-primary)]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="text-base font-semibold text-[var(--dd-text-primary)]">
                      {feature.title}
                    </h3>
                    <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
                      {feature.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Cómo funciona */}
        <section
          id="como-funciona"
          className="border-y border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] px-4 py-16 sm:px-6 lg:px-8"
        >
          <div className="mx-auto w-full max-w-[var(--dd-content-max-width)] space-y-10">
            <div className="max-w-[600px] space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
                Cómo funciona
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
                Diseñado para entenderlo sin manuales técnicos.
              </h2>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-bg)] p-6 space-y-3"
                >
                  <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                    PASO {item.step}
                  </span>
                  <h3 className="text-base font-semibold text-[var(--dd-text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Seguridad + CTA final */}
        <section id="seguridad" className="px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto grid w-full max-w-[var(--dd-content-max-width)] gap-8 rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-7">
              <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-primary)]">
                Seguridad y control
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
                Tus expedientes y archivos siempre bajo control de tu cuenta.
              </h2>
              <ul className="space-y-2 text-sm text-[var(--dd-text-secondary)]">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" aria-hidden="true" />
                  <span>Autenticación por correo o Google con contraseñas robustas.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" aria-hidden="true" />
                  <span>Aislamiento completo de datos y almacenamiento privado por despacho.</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" aria-hidden="true" />
                  <span>Modo claro y oscuro adaptable a cualquier entorno de oficina.</span>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:flex-col">
              <button
                type="button"
                onClick={() => setCallModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-3 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[44px]"
              >
                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                <span>Agendar llamada</span>
              </button>
              <Link
                href={isAuthenticated ? authenticatedHref : "/register"}
                className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-5 py-3 text-sm font-semibold text-[var(--dd-text-primary)] transition-colors hover:bg-[var(--dd-surface-hover)] min-h-[44px]"
              >
                <span>
                  {isAuthenticated
                    ? userRole === "client"
                      ? "Ir a mi portal"
                      : "Ir a mi despacho"
                    : "Crear una cuenta"}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface)] px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[var(--dd-content-max-width)] flex-col items-center justify-between gap-3 text-xs text-[var(--dd-text-muted)] sm:flex-row">
          <LexoraLogo />
          <p>Lexora · Gestión Jurídica Inteligente</p>
        </div>
      </footer>

      <ScheduleCallModal
        open={callModalOpen}
        onClose={() => setCallModalOpen(false)}
      />
      {!isAuthenticated && <LandingLexorWidget />}
    </div>
  );
}
