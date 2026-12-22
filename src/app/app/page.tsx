import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Briefcase,
  Clock,
  FileText,
  Users,
} from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import {
  formatBytes,
  formatShortDate,
  JURISDICTION_LABELS,
} from "@/lib/crm/constants";
import {
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import type { DocumentRecord, Matter } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inicio",
};

export default async function DashboardPage() {
  const [supabase, user, profile] = await Promise.all([
    createServerSupabaseClient(),
    getCurrentUser(),
    getCurrentProfile(),
  ]);

  const [
    clientsCountRes,
    mattersCountRes,
    documentsCountRes,
    deadlinesCountRes,
    recentMattersRes,
    recentDocsRes,
    clientsListRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("*", { count: "exact", head: true })
      .eq("status", "active"),
    supabase
      .from("matters")
      .select("*", { count: "exact", head: true })
      .in("status", ["abierto", "en_tramite", "suspendido"]),
    supabase.from("documents").select("*", { count: "exact", head: true }),
    supabase
      .from("deadlines")
      .select("*", { count: "exact", head: true })
      .eq("status", "pendiente"),
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(5),
    supabase
      .from("documents")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("clients").select("id, full_name"),
  ]);

  const clientMap = new Map(
    (clientsListRes.data ?? []).map((c) => [c.id, c.full_name])
  );

  const recentMatters = (recentMattersRes.data ?? []) as Matter[];
  const recentDocs = (recentDocsRes.data ?? []) as DocumentRecord[];

  const firstName =
    profile?.first_name ||
    (profile?.full_name || user?.email?.split("@")[0] || "Abogado/a")
      .split(" ")[0];

  const kpis = [
    {
      label: "Clientes activos",
      value: clientsCountRes.count ?? 0,
      href: "/app/clientes",
      icon: Users,
      accent: "text-[var(--dd-primary)]",
    },
    {
      label: "Expedientes en curso",
      value: mattersCountRes.count ?? 0,
      href: "/app/expedientes",
      icon: Briefcase,
      accent: "text-[var(--dd-info)]",
    },
    {
      label: "Documentos archivados",
      value: documentsCountRes.count ?? 0,
      href: "/app/documentos",
      icon: FileText,
      accent: "text-[var(--dd-success)]",
    },
    {
      label: "Plazos y tareas pendientes",
      value: deadlinesCountRes.count ?? 0,
      href: "/app/plazos",
      icon: Clock,
      accent: "text-[var(--dd-warning)]",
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
            Pulsa <kbd className="rounded border border-[var(--dd-border)] bg-[var(--dd-surface)] px-1.5 py-0.5 font-mono text-[11px]">Ctrl K</kbd> en cualquier momento para encontrar un cliente, expediente o documento al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/clientes"
            className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            Ver clientes
          </Link>
          <Link
            href="/app/expedientes"
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            <span>Expedientes</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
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

      {/* Actividad viva del despacho */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-7 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Expedientes con movimiento reciente
            </h2>
            <Link
              href="/app/expedientes"
              className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
            >
              Ver todos
            </Link>
          </div>

          {recentMatters.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                Todavía no has abierto ningún expediente
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Crea tu primer cliente y expediente para empezar a organizar el despacho.
              </p>
              <Link
                href="/app/expedientes"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <span>Abrir expediente</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--dd-border-subtle)]">
              {recentMatters.map((matter) => (
                <Link
                  key={matter.id}
                  href={`/app/expedientes/${matter.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                        {matter.reference_number}
                      </span>
                      <span className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                        {matter.title}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--dd-text-muted)]">
                      {clientMap.get(matter.client_id) ?? "Cliente"} ·{" "}
                      {JURISDICTION_LABELS[matter.jurisdiction]} · Act.{" "}
                      <span className="tabular-nums">
                        {formatShortDate(matter.updated_at)}
                      </span>
                    </p>
                  </div>
                  <MatterStatusBadge status={matter.status} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-5 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Documentos recientes
            </h2>
            <Link
              href="/app/documentos"
              className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
            >
              Ver archivo
            </Link>
          </div>

          {recentDocs.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                Sin documentos archivados
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Sube PDFs, escritos o contratos para consultarlos y buscar dentro de su texto.
              </p>
              <Link
                href="/app/documentos"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <span>Ir a Documentos</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--dd-border-subtle)]">
              {recentDocs.map((doc) => (
                <Link
                  key={doc.id}
                  href={
                    doc.matter_id
                      ? `/app/expedientes/${doc.matter_id}`
                      : "/app/documentos"
                  }
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                      {doc.name}
                    </p>
                    <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                      {formatShortDate(doc.created_at)} · {formatBytes(doc.size_bytes)}
                    </p>
                  </div>
                  <DocumentCategoryBadge category={doc.category} />
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
