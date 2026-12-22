import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  FileText,
  Sparkles,
  Users,
} from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inicio",
};

export default async function DashboardPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [profileRes, clientsRes, mattersRes, documentsRes, deadlinesRes] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("first_name, full_name, firm_name")
        .eq("id", user?.id ?? "")
        .maybeSingle(),
      supabase.from("clients").select("*", { count: "exact", head: true }),
      supabase
        .from("matters")
        .select("*", { count: "exact", head: true })
        .in("status", ["abierto", "en_tramite", "suspendido"]),
      supabase.from("documents").select("*", { count: "exact", head: true }),
      supabase
        .from("deadlines")
        .select("*", { count: "exact", head: true })
        .eq("status", "pendiente"),
    ]);

  const firstName =
    profileRes.data?.first_name ||
    (profileRes.data?.full_name || user?.email?.split("@")[0] || "Abogado/a")
      .split(" ")[0];

  const kpis = [
    {
      label: "Clientes activos",
      value: clientsRes.count ?? 0,
      href: "/app/clientes",
      icon: Users,
      accent: "text-[var(--dd-primary)]",
    },
    {
      label: "Expedientes en curso",
      value: mattersRes.count ?? 0,
      href: "/app/expedientes",
      icon: Briefcase,
      accent: "text-[var(--dd-info)]",
    },
    {
      label: "Documentos archivados",
      value: documentsRes.count ?? 0,
      href: "/app/documentos",
      icon: FileText,
      accent: "text-[var(--dd-success)]",
    },
    {
      label: "Plazos y tareas pendientes",
      value: deadlinesRes.count ?? 0,
      href: "/app/plazos",
      icon: Clock,
      accent: "text-[var(--dd-warning)]",
    },
  ];

  const phases = [
    {
      phase: "Fase 1",
      title: "Base, diseño Graphite & Copper (claro/oscuro), Supabase y autenticación",
      status: "done" as const,
    },
    {
      phase: "Fase 2",
      title: "Clientes, Expedientes con bitácora, Documentos con visor y búsqueda global Ctrl+K",
      status: "next" as const,
    },
    {
      phase: "Fase 3",
      title: "Calculadora de plazos procesales (LEC) y gestión de tareas",
      status: "planned" as const,
    },
    {
      phase: "Fase 4",
      title: "Lectura automática de documentos y Asistente IA con acciones",
      status: "planned" as const,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Cabecera de página */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Hola, {firstName}
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Resumen operativo de tu despacho conectado en tiempo real a Supabase.
          </p>
        </div>

        <Link
          href="/app/expedientes"
          className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
        >
          <span>Ir a expedientes</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {/* Banda de KPIs */}
      <section aria-label="Indicadores del despacho">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <Link
                key={kpi.label}
                href={kpi.href}
                className="group rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-raised)]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[var(--dd-text-secondary)]">
                    {kpi.label}
                  </span>
                  <Icon className={`h-4 w-4 ${kpi.accent}`} aria-hidden="true" />
                </div>
                <p className="mt-3 text-3xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)] tabular-nums">
                  {kpi.value}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Estado de construcción Fase 1 */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Estado de módulos de Lexora
            </h2>
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--dd-success)]">
              Conexión Supabase activa
            </span>
          </div>

          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {phases.map((item) => (
              <li
                key={item.phase}
                className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      item.status === "done"
                        ? "text-[var(--dd-success)]"
                        : item.status === "next"
                        ? "text-[var(--dd-primary)]"
                        : "text-[var(--dd-text-muted)]"
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                      {item.phase} · {item.title}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-[var(--dd-radius-full)] px-2.5 py-0.5 text-xs font-medium ${
                    item.status === "done"
                      ? "border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                      : item.status === "next"
                      ? "border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]"
                  }`}
                >
                  {item.status === "done"
                    ? "Completada"
                    : item.status === "next"
                    ? "Siguiente"
                    : "Pendiente"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-4 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Listo para Fase 2
            </h2>
            <p className="text-sm text-[var(--dd-text-secondary)] leading-relaxed">
              Las tablas <code className="font-mono text-xs">clients</code>,{" "}
              <code className="font-mono text-xs">matters</code>,{" "}
              <code className="font-mono text-xs">documents</code> y{" "}
              <code className="font-mono text-xs">deadlines</code> ya están definidas con
              Row Level Security por usuario y Storage privado.
            </p>
          </div>
          <Link
            href="/app/clientes"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--dd-primary)] hover:text-[var(--dd-primary-hover)]"
          >
            <span>Explorar estructura de módulos</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
