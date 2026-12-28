"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  User,
} from "lucide-react";
import type {
  MatterHealthStatus,
  PortfolioHealthSummary,
} from "@/lib/legal/matter-health";
import { formatShortDate } from "@/lib/crm/constants";
import { MatterHealthBadge } from "@/components/ui/StatusBadge";

type FilterValue = "all" | "red" | "yellow" | "green";

interface DashboardHealthSectionProps {
  portfolio: PortfolioHealthSummary;
}

const DEFAULT_VISIBLE_ROWS = 6;

const DOT_BG: Record<MatterHealthStatus, string> = {
  red: "bg-[var(--dd-danger)]",
  yellow: "bg-[var(--dd-warning)]",
  green: "bg-[var(--dd-success)]",
  neutral: "bg-[var(--dd-text-muted)]",
};

export function DashboardHealthSection({
  portfolio,
}: DashboardHealthSectionProps) {
  const [filter, setFilter] = useState<FilterValue>("all");
  const [expanded, setExpanded] = useState(false);

  const attentionCount = portfolio.redCount + portfolio.yellowCount;

  const filteredItems = useMemo(() => {
    if (filter === "red") {
      return portfolio.activeItems.filter((i) => i.status === "red");
    }
    if (filter === "yellow") {
      return portfolio.activeItems.filter((i) => i.status === "yellow");
    }
    if (filter === "green") {
      return portfolio.activeItems.filter((i) => i.status === "green");
    }
    // En «Todos», si hay expedientes con alertas mostramos primero los que requieren atención
    // y el resto debajo (ya vienen ordenados rojo -> amarillo -> verde por gravedad y vencimiento)
    return portfolio.activeItems;
  }, [filter, portfolio.activeItems]);

  const visibleItems = expanded
    ? filteredItems
    : filteredItems.slice(0, DEFAULT_VISIBLE_ROWS);

  const redPct =
    portfolio.activeTotal > 0
      ? (portfolio.redCount / portfolio.activeTotal) * 100
      : 0;
  const yellowPct =
    portfolio.activeTotal > 0
      ? (portfolio.yellowCount / portfolio.activeTotal) * 100
      : 0;
  const greenPct =
    portfolio.activeTotal > 0
      ? (portfolio.greenCount / portfolio.activeTotal) * 100
      : 0;

  const filterButtons: Array<{
    id: FilterValue;
    label: string;
    count: number;
    dotClass?: string;
  }> = [
    { id: "all", label: "Todos", count: portfolio.activeTotal },
    {
      id: "red",
      label: "Urgentes",
      count: portfolio.redCount,
      dotClass: DOT_BG.red,
    },
    {
      id: "yellow",
      label: "Requieren atención",
      count: portfolio.yellowCount,
      dotClass: DOT_BG.yellow,
    },
    {
      id: "green",
      label: "En orden",
      count: portfolio.greenCount,
      dotClass: DOT_BG.green,
    },
  ];

  return (
    <section
      aria-label="Salud de los expedientes"
      className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden"
    >
      {/* Cabecera compacta + métricas del semáforo */}
      <div className="border-b border-[var(--dd-border-subtle)] px-4 py-4 sm:px-5 sm:py-4 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <Activity
              className="h-4 w-4 shrink-0 text-[var(--dd-primary)]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Salud de los expedientes
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                {portfolio.activeTotal === 0
                  ? "No hay expedientes activos para evaluar."
                  : attentionCount > 0
                  ? `${attentionCount} ${
                      attentionCount === 1
                        ? "expediente activo necesita"
                        : "expedientes activos necesitan"
                    } revisión ordenados por gravedad y vencimiento.`
                  : "Todos tus expedientes activos están en orden."}
                {portfolio.neutralCount > 0 && (
                  <span className="text-[var(--dd-text-muted)]">
                    {" "}
                    · {portfolio.neutralCount}{" "}
                    {portfolio.neutralCount === 1
                      ? "cerrado excluido"
                      : "cerrados excluidos"}
                  </span>
                )}
              </p>
            </div>
          </div>

          <Link
            href="/app/expedientes"
            className="text-xs font-semibold text-[var(--dd-primary)] hover:underline shrink-0"
          >
            Ver expedientes
          </Link>
        </div>

        {/* 4 indicadores numéricos + barra de distribución */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              setFilter(filter === "red" ? "all" : "red");
              setExpanded(false);
            }}
            className={`rounded-[var(--dd-radius-md)] border px-3.5 py-2.5 text-left transition-colors ${
              filter === "red"
                ? "border-[var(--dd-danger)] bg-[var(--dd-danger-soft)]"
                : "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)]/55 hover:bg-[var(--dd-danger-soft)]"
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dd-danger)]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--dd-danger)]"
              />
              <span>Atención urgente</span>
            </div>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-danger)] tabular-nums">
              {portfolio.redCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter(filter === "yellow" ? "all" : "yellow");
              setExpanded(false);
            }}
            className={`rounded-[var(--dd-radius-md)] border px-3.5 py-2.5 text-left transition-colors ${
              filter === "yellow"
                ? "border-[var(--dd-warning)] bg-[var(--dd-warning-soft)]"
                : "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)]/55 hover:bg-[var(--dd-warning-soft)]"
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dd-warning)]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--dd-warning)]"
              />
              <span>Requieren atención</span>
            </div>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-warning)] tabular-nums">
              {portfolio.yellowCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFilter(filter === "green" ? "all" : "green");
              setExpanded(false);
            }}
            className={`rounded-[var(--dd-radius-md)] border px-3.5 py-2.5 text-left transition-colors ${
              filter === "green"
                ? "border-[var(--dd-success)] bg-[var(--dd-success-soft)]"
                : "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)]/55 hover:bg-[var(--dd-success-soft)]"
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--dd-success)]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[var(--dd-success)]"
              />
              <span>En orden</span>
            </div>
            <p className="mt-1 text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-success)] tabular-nums">
              {portfolio.greenCount}
            </p>
          </button>

          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 flex flex-col justify-between">
            <span className="text-[11px] font-semibold text-[var(--dd-text-secondary)]">
              Expedientes en orden
            </span>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)] tabular-nums">
                {portfolio.activeTotal > 0
                  ? `${portfolio.healthyPercentage}%`
                  : "—"}
              </p>
              <span className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                {portfolio.greenCount}/{portfolio.activeTotal}
              </span>
            </div>
          </div>
        </div>

        {/* Barra proporcional compacta */}
        {portfolio.activeTotal > 0 && (
          <div
            aria-label={`Distribución: ${portfolio.redCount} urgentes, ${portfolio.yellowCount} requieren atención, ${portfolio.greenCount} en orden`}
            className="flex h-1.5 w-full overflow-hidden rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)]"
          >
            {redPct > 0 && (
              <div
                style={{ width: `${redPct}%` }}
                className="bg-[var(--dd-danger)] transition-all"
              />
            )}
            {yellowPct > 0 && (
              <div
                style={{ width: `${yellowPct}%` }}
                className="bg-[var(--dd-warning)] transition-all"
              />
            )}
            {greenPct > 0 && (
              <div
                style={{ width: `${greenPct}%` }}
                className="bg-[var(--dd-success)] transition-all"
              />
            )}
          </div>
        )}

        {/* Filtros de estado */}
        <div
          role="tablist"
          aria-label="Filtrar expedientes por estado de salud"
          className="flex flex-wrap items-center gap-1.5"
        >
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(btn.id);
                  setExpanded(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border px-3 py-1.5 text-xs font-semibold transition-colors min-h-[34px] ${
                  active
                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                }`}
              >
                {btn.dotClass && (
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${btn.dotClass}`}
                  />
                )}
                <span>{btn.label}</span>
                <span className="tabular-nums opacity-80">({btn.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Listado de expedientes */}
      {portfolio.activeTotal === 0 ? (
        <div className="px-5 py-9 text-center space-y-1.5">
          <p className="text-sm font-medium text-[var(--dd-text-primary)]">
            No hay expedientes activos en este momento
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Cuando abras un expediente, aquí verás automáticamente su estado de
            salud y sus alertas prioritarias.
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="px-5 py-8 text-center space-y-1.5">
          <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-[var(--dd-text-primary)]">
            {filter === "red"
              ? "Sin expedientes en atención urgente"
              : filter === "yellow"
              ? "Sin expedientes pendientes de atención"
              : "No hay expedientes en este estado"}
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Cambia el filtro para revisar el resto de asuntos activos.
          </p>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {visibleItems.map((item) => (
              <li
                key={item.matterId}
                className="flex flex-col gap-3 px-4 py-4 sm:px-5 transition-colors hover:bg-[var(--dd-surface-hover)]/45 md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  {/* Línea 1: Semáforo + Ref (arriba) y Título completo */}
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <MatterHealthBadge status={item.status} compact />
                      <Link
                        href={`/app/expedientes/${item.matterId}`}
                        className="font-mono text-xs font-semibold text-[var(--dd-primary)] tabular-nums hover:underline shrink-0"
                      >
                        {item.referenceNumber}
                      </Link>
                    </div>
                    <Link
                      href={`/app/expedientes/${item.matterId}`}
                      className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)] break-words"
                    >
                      {item.title}
                    </Link>
                  </div>

                  {/* Línea 2: Motivo principal */}
                  <p
                    className={`text-xs leading-relaxed break-words ${
                      item.status === "red"
                        ? "font-medium text-[var(--dd-danger)]"
                        : item.status === "yellow"
                        ? "font-medium text-[var(--dd-warning)]"
                        : "text-[var(--dd-text-secondary)]"
                    }`}
                  >
                    {item.primaryReason}
                    {item.issues.length > 1 && (
                      <span className="ml-1.5 text-[var(--dd-text-muted)] font-normal">
                        (+{item.issues.length - 1}{" "}
                        {item.issues.length - 1 === 1 ? "aviso" : "avisos"})
                      </span>
                    )}
                  </p>

                  {/* Línea 3: Metadatos compactos (cliente, próximo vencimiento, última actividad) */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[var(--dd-text-muted)]">
                    <span className="inline-flex items-center gap-1 min-w-0">
                      <User className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[220px]">
                        {item.clientName}
                      </span>
                    </span>

                    {item.nextDueDate && (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <CalendarClock
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Próx. vencimiento: {formatShortDate(item.nextDueDate)}
                        </span>
                      </span>
                    )}

                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <History
                        className="h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        Últ. actividad:{" "}
                        {formatShortDate(item.lastActivity.dateIso)}
                        {item.lastActivity.daysAgo > 0
                          ? ` (hace ${item.lastActivity.daysAgo} d)`
                          : " (hoy)"}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center sm:justify-end pt-1 md:pt-0 shrink-0">
                  <Link
                    href={`/app/expedientes/${item.matterId}`}
                    className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[40px] sm:min-h-[36px]"
                  >
                    <span>Ver expediente</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>

          {filteredItems.length > DEFAULT_VISIBLE_ROWS && (
            <div className="border-t border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]/40 px-5 py-2.5 text-center">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                {expanded ? (
                  <>
                    <span>Mostrar menos</span>
                    <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <span>
                      Mostrar todos ({filteredItems.length} expedientes)
                    </span>
                    <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
