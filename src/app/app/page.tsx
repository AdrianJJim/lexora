import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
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
import { daysUntilDate } from "@/lib/legal/deadlines";
import {
  evaluatePortfolioHealth,
  type HealthActivityInput,
  type HealthMessageInput,
  type HealthSignatureRequestInput,
} from "@/lib/legal/matter-health";
import { DashboardHealthSection } from "@/components/matters/DashboardHealthSection";
import {
  Badge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import type {
  Deadline,
  DocumentRecord,
  FirmHoliday,
  Matter,
} from "@/types/database";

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

  const todayIso = new Date().toISOString().slice(0, 10);

  const [
    clientsListRes,
    allMattersRes,
    allDocsRes,
    allDeadlinesRes,
    allActivitiesRes,
    allSignaturesRes,
    allMessagesRes,
    firmHolidaysRes,
  ] = await Promise.all([
    supabase.from("clients").select("*"),
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("*")
      .order("due_date", { ascending: true }),
    supabase
      .from("matter_activities")
      .select("id, user_id, matter_id, activity_type, title, occurred_at, created_at")
      .order("occurred_at", { ascending: false }),
    supabase
      .from("signature_requests")
      .select("id, user_id, matter_id, title, doc_type, status, created_at, signed_at"),
    supabase
      .from("client_messages")
      .select("id, user_id, matter_id, sender_role, created_at")
      .not("matter_id", "is", null),
    supabase
      .from("firm_holidays")
      .select("id, holiday_date, name, scope")
      .order("holiday_date", { ascending: true }),
  ]);

  const activeClients = ((clientsListRes.data ?? []) as Array<{
    id: string;
    full_name: string;
    status: string;
    deleted_at?: string | null;
  }>).filter((c) => !c.deleted_at);

  const nonTrashedMatters = ((allMattersRes.data ?? []) as Matter[]).filter(
    (m) => !m.deleted_at
  );

  const activeClientsCount = activeClients.filter(
    (c) => c.status === "active"
  ).length;
  const activeMattersCount = nonTrashedMatters.filter((m) =>
    ["abierto", "en_tramite", "suspendido"].includes(m.status)
  ).length;

  const clientMap = new Map(activeClients.map((c) => [c.id, c.full_name]));
  const matterRefMap = new Map(
    nonTrashedMatters.map((m) => [m.id, m.reference_number])
  );

  const allNonTrashedDeadlines = (
    (allDeadlinesRes.data ?? []) as Array<
      Deadline & { deleted_at?: string | null }
    >
  ).filter((d) => !d.deleted_at);

  const pendingDeadlines = allNonTrashedDeadlines.filter(
    (d) => d.status === "pendiente"
  );
  const overdueDeadlines = pendingDeadlines.filter(
    (d) => daysUntilDate(d.due_date, todayIso) < 0
  );
  const weekDeadlines = pendingDeadlines.filter((d) => {
    const delta = daysUntilDate(d.due_date, todayIso);
    return delta >= 0 && delta <= 7;
  });
  const nextWeekCount = weekDeadlines.length;
  const dashboardDeadlines =
    weekDeadlines.length > 0 ? weekDeadlines : pendingDeadlines;

  const nonTrashedDocs = ((allDocsRes.data ?? []) as DocumentRecord[]).filter(
    (d) => !d.deleted_at
  );

  const portfolioHealth = evaluatePortfolioHealth({
    ownerUserId: user?.id ?? "",
    matters: nonTrashedMatters,
    clientsById: clientMap,
    deadlines: allNonTrashedDeadlines,
    activities: allActivitiesRes.error
      ? []
      : ((allActivitiesRes.data ?? []) as HealthActivityInput[]),
    documents: nonTrashedDocs,
    signatureRequests: allSignaturesRes.error
      ? []
      : ((allSignaturesRes.data ?? []) as HealthSignatureRequestInput[]),
    messages: allMessagesRes.error
      ? []
      : ((allMessagesRes.data ?? []) as HealthMessageInput[]),
    options: {
      todayIso,
      autonomousCommunity: profile?.autonomous_community ?? "",
      firmHolidays: firmHolidaysRes.error
        ? []
        : ((firmHolidaysRes.data ?? []) as Array<
            Pick<FirmHoliday, "id" | "holiday_date" | "name" | "scope">
          >),
    },
  });
  const recentMatters = nonTrashedMatters.slice(0, 5);
  const recentDocs = nonTrashedDocs.slice(0, 5);

  const firstName =
    profile?.first_name ||
    (profile?.full_name || user?.email?.split("@")[0] || "Abogado/a")
      .split(" ")[0];

  const kpis = [
    {
      label: "Clientes activos",
      value: activeClientsCount,
      href: "/app/clientes",
      icon: Users,
      accent: "text-[var(--dd-primary)]",
    },
    {
      label: "Expedientes en curso",
      value: activeMattersCount,
      href: "/app/expedientes",
      icon: Briefcase,
      accent: "text-[var(--dd-info)]",
    },
    {
      label: "Plazos en 7 días",
      value: nextWeekCount,
      href: "/app/plazos",
      icon: Clock,
      accent: "text-[var(--dd-warning)]",
    },
    {
      label: "Documentos archivados",
      value: nonTrashedDocs.length,
      href: "/app/documentos",
      icon: FileText,
      accent: "text-[var(--dd-success)]",
    },
  ];

  return (
    <div className="space-y-7">
      {/* Alerta roja si existen plazos vencidos sin cumplir */}
      {overdueDeadlines.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm"
        >
          <div className="flex items-center gap-2.5 text-[var(--dd-danger)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">
              Tienes {overdueDeadlines.length}{" "}
              {overdueDeadlines.length === 1
                ? "plazo vencido sin marcar como cumplido"
                : "plazos vencidos sin marcar como cumplidos"}
              .
            </span>
          </div>
          <Link
            href="/app/plazos?tab=overdue"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-danger)] underline"
          >
            <span>Revísalos ahora</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Cabecera de página */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 max-w-2xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Hola, {firstName}
          </h1>
          <p className="text-sm text-[var(--dd-text-secondary)]">
            Pulsa{" "}
            <kbd className="rounded border border-[var(--dd-border)] bg-[var(--dd-surface)] px-1.5 py-0.5 font-mono text-[11px]">
              Ctrl K
            </kbd>{" "}
            en cualquier momento para encontrar un cliente, expediente o documento al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:flex-nowrap">
          <Link
            href="/app/plazos"
            className="inline-flex flex-1 sm:flex-none items-center justify-center whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            Calcular plazo
          </Link>
          <Link
            href="/app/expedientes"
            className="inline-flex flex-1 sm:flex-none items-center justify-center gap-2 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-colors hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            <span>Expedientes</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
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

      {/* Salud de los expedientes (semáforo inteligente) */}
      <DashboardHealthSection portfolio={portfolioHealth} />

      {/* Próximos vencimientos + Expedientes recientes */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-6 overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              {weekDeadlines.length > 0
                ? "Plazos que vencen esta semana"
                : "Próximos vencimientos y tareas"}
            </h2>
            <Link
              href="/app/plazos"
              className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
            >
              Ver todos ({pendingDeadlines.length})
            </Link>
          </div>

          {dashboardDeadlines.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                Sin plazos ni tareas pendientes
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Calcula un plazo procesal o crea una tarea para controlar vencimientos.
              </p>
              <Link
                href="/app/plazos"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                <span>Ir a Plazos y tareas</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[var(--dd-border-subtle)]">
              {dashboardDeadlines.slice(0, 5).map((item) => {
                const delta = daysUntilDate(item.due_date, todayIso);
                const matterRef = item.matter_id
                  ? matterRefMap.get(item.matter_id)
                  : undefined;

                return (
                  <Link
                    key={item.id}
                    href={
                      item.matter_id
                        ? `/app/expedientes/${item.matter_id}`
                        : "/app/plazos"
                    }
                    className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        Vence {formatShortDate(item.due_date)}
                        {item.grace_date
                          ? ` · Gracia ${formatShortDate(item.grace_date)}`
                          : ""}
                        {matterRef ? ` · Exp. ${matterRef}` : ""}
                      </p>
                    </div>
                    {delta < 0 ? (
                      <Badge tone="danger">Vencido</Badge>
                    ) : delta === 0 ? (
                      <Badge tone="danger">Hoy</Badge>
                    ) : delta <= 7 ? (
                      <Badge tone="warning">En {delta} d</Badge>
                    ) : (
                      <Badge tone="neutral">En {delta} d</Badge>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-6 overflow-hidden">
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
                  className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--dd-surface-hover)]/50"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="shrink-0 font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums">
                        {matter.reference_number}
                      </span>
                      <span className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                        {matter.title}
                      </span>
                    </div>
                    <p className="truncate text-xs text-[var(--dd-text-muted)]">
                      {clientMap.get(matter.client_id) ?? "Cliente"} ·{" "}
                      {JURISDICTION_LABELS[matter.jurisdiction]} · Act.{" "}
                      <span className="tabular-nums">
                        {formatShortDate(matter.updated_at)}
                      </span>
                    </p>
                  </div>
                  <div className="shrink-0">
                    <MatterStatusBadge status={matter.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Documentos recientes */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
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
          <div className="px-5 py-8 text-center space-y-1">
            <p className="text-sm font-medium text-[var(--dd-text-primary)]">
              Sin documentos archivados
            </p>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Sube PDFs, escritos o contratos para consultarlos y buscar dentro de su texto.
            </p>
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
                <div className="min-w-0 space-y-0.5">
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
      </section>
    </div>
  );
}
