"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Download, Receipt, Wallet } from "lucide-react";
import { formatCurrencyEur, formatShortDate } from "@/lib/crm/constants";
import type { PortalInvoiceGroup } from "@/lib/portal/portal-tools";
import { Badge } from "@/components/ui/StatusBadge";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";

interface PortalInvoicesViewProps {
  items: PortalInvoiceGroup[];
  firmName: string;
}

export function PortalInvoicesView({ items, firmName }: PortalInvoicesViewProps) {
  const [filter, setFilter] = useState<"all" | "factura" | "provision">("all");

  const filtered = useMemo(
    () => (filter === "all" ? items : items.filter((i) => i.kind === filter)),
    [items, filter]
  );

  const totalPending = items
    .filter((i) => i.status === "emitida")
    .reduce((acc, i) => acc + i.totalEur, 0);
  const totalPaid = items
    .filter((i) => i.status === "cobrada")
    .reduce((acc, i) => acc + i.totalEur, 0);
  const totalProvisions = items
    .filter((i) => i.kind === "provision")
    .reduce((acc, i) => acc + i.totalEur, 0);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
          Facturas y provisiones
        </h1>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Consulta las facturas emitidas o cobradas y las provisiones de fondos
          de tus asuntos en <strong>{firmName}</strong>, y descarga su PDF en
          cualquier momento.
        </p>
      </div>

      {/* Resumen económico */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Pendiente de abono</span>
            <Clock className="h-4 w-4 text-[var(--dd-warning)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-warning)] tabular-nums">
            {formatCurrencyEur(totalPending)}
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Total abonado</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-success)] tabular-nums">
            {formatCurrencyEur(totalPaid)}
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Provisiones de fondos</span>
            <Wallet className="h-4 w-4 text-[var(--dd-primary)]" />
          </div>
          <p className="text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {formatCurrencyEur(totalProvisions)}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <HorizontalTabStrip
        ariaLabel="Filtrar facturas y provisiones"
        className="w-full sm:w-fit"
        listClassName="gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-1 text-xs font-semibold"
      >
        {(
          [
            { id: "all", label: `Todo (${items.length})` },
            {
              id: "factura",
              label: `Facturas (${items.filter((i) => i.kind === "factura").length})`,
            },
            {
              id: "provision",
              label: `Provisiones (${items.filter((i) => i.kind === "provision").length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 whitespace-nowrap rounded-[var(--dd-radius-sm)] px-3 py-1.5 transition-colors ${
              filter === tab.id
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                : "text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </HorizontalTabStrip>

      {/* Listado */}
      {filtered.length === 0 ? (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-6 py-12 text-center space-y-2">
          <Receipt className="mx-auto h-7 w-7 text-[var(--dd-text-muted)]" />
          <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
            No hay facturas ni provisiones publicadas
          </p>
          <p className="text-xs text-[var(--dd-text-secondary)]">
            Cuando tu despacho emita una factura o registre una provisión de
            fondos en alguno de tus asuntos, aparecerá aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)]">
          <ul className="divide-y divide-[var(--dd-border-subtle)]">
            {filtered.map((item) => (
              <li
                key={item.key}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--dd-surface-hover)]/40"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[var(--dd-text-primary)]">
                      {item.reference}
                    </span>
                    <Badge
                      tone={item.kind === "provision" ? "info" : "neutral"}
                    >
                      {item.kind === "provision"
                        ? "Provisión de fondos"
                        : "Factura"}
                    </Badge>
                    <Badge
                      tone={item.status === "cobrada" ? "success" : "warning"}
                    >
                      {item.status === "cobrada" ? "Cobrada" : "Emitida"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--dd-text-muted)] tabular-nums">
                    <span>{formatShortDate(item.date)}</span>
                    <Link
                      href={`/portal/expedientes/${item.matterId}`}
                      className="text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
                    >
                      Asunto {item.matterRef}
                      {item.matterTitle ? ` · ${item.matterTitle}` : ""}
                    </Link>
                    <span>
                      {item.items.length}{" "}
                      {item.items.length === 1 ? "concepto" : "conceptos"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                  <div className="text-right">
                    <p className="text-base font-semibold text-[var(--dd-text-primary)] tabular-nums">
                      {formatCurrencyEur(item.totalEur)}
                    </p>
                    {item.kind === "factura" && (
                      <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                        Base {formatCurrencyEur(item.subtotalEur)} + IVA
                      </p>
                    )}
                  </div>
                  <a
                    href={`/api/portal/invoices/${encodeURIComponent(
                      item.reference
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                    <span>PDF</span>
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
