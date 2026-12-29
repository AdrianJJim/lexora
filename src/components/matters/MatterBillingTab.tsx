"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  Wallet,
} from "lucide-react";
import type {
  Client,
  Matter,
  MatterFinanceEntry,
  MatterFinanceEntryType,
  Profile,
} from "@/types/database";
import {
  formatCurrencyEur,
  formatMinutesAsHours,
  formatShortDate,
} from "@/lib/crm/constants";
import {
  computeEntryEffectiveAmount,
  downloadWordCompatibleDoc,
  resolveMatterDefaultHourlyRate,
  summarizeMatterEconomy,
} from "@/lib/legal/matter-tools";
import { Badge } from "@/components/ui/StatusBadge";
import {
  addMatterFinanceEntryAction,
  billPendingMatterEntriesAction,
  deleteMatterFinanceEntryAction,
} from "@/app/actions/matters";
import { updateFinancePortalStatusAction } from "@/app/actions/portal";

interface MatterBillingTabProps {
  matter: Matter;
  client: Client | null;
  profile: Pick<Profile, "full_name" | "firm_name" | "bar_number"> | null;
  entries: MatterFinanceEntry[];
}

const ENTRY_TYPE_LABELS: Record<MatterFinanceEntryType, string> = {
  tiempo: "Horas / Tiempo",
  gasto: "Suplido / Gasto",
  provision: "Provisión de fondos",
};

export function MatterBillingTab({
  matter,
  client,
  profile,
  entries,
}: MatterBillingTabProps) {
  const router = useRouter();
  const defaultRate = String(resolveMatterDefaultHourlyRate(matter));

  const [entryType, setEntryType] = useState<MatterFinanceEntryType>("tiempo");
  const [concept, setConcept] = useState("");
  const [entryDate, setEntryDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [minutes, setMinutes] = useState("30");
  const [hourlyRate, setHourlyRate] = useState(defaultRate);
  const [amount, setAmount] = useState("");
  const [billable, setBillable] = useState(true);
  const [filterType, setFilterType] = useState<"all" | MatterFinanceEntryType>(
    "all"
  );

  const [saving, setSaving] = useState(false);
  const [billing, setBilling] = useState(false);
  const [portalStatusBusyId, setPortalStatusBusyId] = useState<string | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [lastDraft, setLastDraft] = useState<{
    invoiceRef: string;
    billedCount: number;
    subtotalEur: number;
  } | null>(null);

  const effectiveHourlyRate = Math.max(0, Number(hourlyRate) || 0);

  const economy = useMemo(
    () => summarizeMatterEconomy(entries, matter, effectiveHourlyRate),
    [entries, matter, effectiveHourlyRate]
  );

  const visibleEntries = useMemo(
    () =>
      filterType === "all"
        ? entries
        : entries.filter((e) => e.entry_type === filterType),
    [entries, filterType]
  );

  async function handleAddEntry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await addMatterFinanceEntryAction({
        matterId: matter.id,
        entryType,
        concept,
        entryDate,
        minutes: entryType === "tiempo" ? Number(minutes) : 0,
        hourlyRate: entryType === "tiempo" ? Number(hourlyRate) : 0,
        amount: entryType === "tiempo" ? 0 : Number(amount),
        billable: entryType === "provision" ? false : billable,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo registrar la partida.");
        return;
      }
      setConcept("");
      setAmount("");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleBillPending() {
    setError(null);
    setBilling(true);
    try {
      const res = await billPendingMatterEntriesAction(
        matter.id,
        Number(hourlyRate) || 0
      );
      if (!res.ok || !res.data) {
        setError(res.error ?? "No se pudo facturar lo pendiente.");
        return;
      }
      setLastDraft(res.data);
      router.refresh();
    } finally {
      setBilling(false);
    }
  }

  async function handleSetPortalStatus(
    item: MatterFinanceEntry,
    nextStatus: "borrador" | "emitida" | "cobrada"
  ) {
    setError(null);
    setPortalStatusBusyId(item.id);
    try {
      const res = await updateFinancePortalStatusAction({
        matterId: matter.id,
        ...(item.entry_type !== "provision" && item.invoice_ref
          ? { invoiceRef: item.invoice_ref }
          : { entryId: item.id }),
        portalStatus: nextStatus,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo actualizar el estado.");
        return;
      }
      router.refresh();
    } finally {
      setPortalStatusBusyId(null);
    }
  }

  function handleDownloadBillingSummary(invoiceRef?: string) {
    const selected = invoiceRef
      ? entries.filter((e) => e.invoice_ref === invoiceRef)
      : entries.filter((e) => e.entry_type !== "provision");
    const rateNum = Number(hourlyRate) || 0;

    let subtotal = 0;
    const rows = selected.map((item) => {
      const eff = computeEntryEffectiveAmount(item, rateNum);
      subtotal += eff;
      const detail =
        item.entry_type === "tiempo"
          ? `${item.minutes} min (${formatCurrencyEur(item.hourly_rate || rateNum)}/h)`
          : ENTRY_TYPE_LABELS[item.entry_type];
      return `- ${formatShortDate(item.entry_date)} | ${item.concept} [${detail}]: ${formatCurrencyEur(eff)}`;
    });

    const iva = Math.round(subtotal * 0.21 * 100) / 100;
    const total = Math.round((subtotal + iva) * 100) / 100;
    const body = `BORRADOR DE MINUTA / LIQUIDACIÓN ${invoiceRef || matter.reference_number}
====================================================================

Despacho: ${profile?.firm_name || "Despacho Jurídico"}
Letrado/a: ${profile?.full_name || matter.responsible_name || "—"} (Col. ${profile?.bar_number || "—"})
Cliente: ${client?.full_name || "—"} (${client?.tax_id || "—"})
Expediente: ${matter.reference_number} — ${matter.title}
Fecha de emisión: ${formatShortDate(new Date().toISOString())}

DETALLE DE PARTIDAS
${rows.length > 0 ? rows.join("\n") : "Sin partidas."}

RESUMEN ECONÓMICO
- Base imponible: ${formatCurrencyEur(subtotal)}
- IVA (21 %): ${formatCurrencyEur(iva)}
- Total factura estimada: ${formatCurrencyEur(total)}
- Provisiones de fondos registradas en el expediente: ${formatCurrencyEur(economy.retainersTotalAmount)}`;

    downloadWordCompatibleDoc(
      `minuta-${invoiceRef || matter.reference_number.replace("/", "-")}`,
      `Borrador de factura ${invoiceRef || matter.reference_number}`,
      profile?.firm_name || "Despacho Jurídico",
      body
    );
  }

  return (
    <div className="space-y-6">
      {/* KPIs económicos */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Tiempo registrado</span>
            <Clock className="h-4 w-4 text-[var(--dd-primary)]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {formatMinutesAsHours(economy.totalMinutes)}
          </p>
          {economy.budgetedHours && (
            <p className="mt-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
              Tope presupuestado: {economy.budgetedHours} h (
              {economy.budgetProgressPercent}%)
            </p>
          )}
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Pendiente de facturar</span>
            <Receipt className="h-4 w-4 text-[var(--dd-warning)]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--dd-warning)] tabular-nums">
            {formatCurrencyEur(economy.unbilledTotalAmount)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
            {economy.pendingCount} partida(s) facturables
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Facturado / en borrador</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--dd-success)]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--dd-success)] tabular-nums">
            {formatCurrencyEur(economy.billedTotalAmount)}
          </p>
        </div>

        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4">
          <div className="flex items-center justify-between text-xs text-[var(--dd-text-muted)]">
            <span>Provisiones de fondos</span>
            <Wallet className="h-4 w-4 text-[var(--dd-info)]" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-[var(--dd-text-primary)] tabular-nums">
            {formatCurrencyEur(economy.retainersTotalAmount)}
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {error}
        </div>
      )}

      {lastDraft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-3 text-xs text-[var(--dd-success)]">
          <span>
            Borrador <strong>{lastDraft.invoiceRef}</strong> generado con{" "}
            {lastDraft.billedCount} partida(s) por base imponible de{" "}
            <strong className="tabular-nums">
              {formatCurrencyEur(lastDraft.subtotalEur)}
            </strong>{" "}
            (IVA aparte).
          </span>
          <button
            type="button"
            onClick={() => handleDownloadBillingSummary(lastDraft.invoiceRef)}
            className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-surface)] px-3 py-1.5 font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Descargar borrador (.doc)</span>
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Formulario nueva partida */}
        <form
          onSubmit={handleAddEntry}
          className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-5 h-fit space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--dd-primary)]" />
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Apuntar tiempo, gasto o provisión
            </h2>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(["tiempo", "gasto", "provision"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEntryType(t)}
                className={`rounded-[var(--dd-radius-md)] border px-2 py-2 text-[11px] sm:text-xs font-semibold leading-tight min-h-[38px] transition-colors ${
                  entryType === t
                    ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                    : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)]"
                }`}
              >
                {t === "tiempo"
                  ? "Tiempo"
                  : t === "gasto"
                  ? "Gasto / Suplido"
                  : "Provisión"}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="fin-concept"
              className="block text-xs font-medium text-[var(--dd-text-secondary)]"
            >
              Concepto *
            </label>
            <input
              id="fin-concept"
              type="text"
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder={
                entryType === "tiempo"
                  ? "Ej.: Redacción de escrito de oposición y revisión documental"
                  : entryType === "gasto"
                  ? "Ej.: Burofax certificado / Nota simple registro"
                  : "Ej.: Provisión inicial a cuenta de honorarios"
              }
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="fin-date"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Fecha
              </label>
              <input
                id="fin-date"
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            {entryType === "tiempo" ? (
              <div className="space-y-1">
                <label
                  htmlFor="fin-minutes"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Minutos *
                </label>
                <input
                  id="fin-minutes"
                  type="number"
                  min="1"
                  required
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            ) : (
              <div className="space-y-1">
                <label
                  htmlFor="fin-amount"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Importe (€) *
                </label>
                <input
                  id="fin-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>
            )}
          </div>

          {entryType === "tiempo" && (
            <div className="space-y-1">
              <label
                htmlFor="fin-rate"
                className="block text-xs font-medium text-[var(--dd-text-secondary)]"
              >
                Tarifa por hora (€/h)
              </label>
              <input
                id="fin-rate"
                type="number"
                step="1"
                min="0"
                value={hourlyRate}
                onChange={(e) => setHourlyRate(e.target.value)}
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          )}

          {entryType !== "provision" && (
            <label className="inline-flex items-center gap-2 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={billable}
                onChange={(e) => setBillable(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--dd-primary)]"
              />
              <span>Incluir como partida facturable al cliente</span>
            </label>
          )}

          <button
            type="submit"
            disabled={
              saving ||
              !concept.trim() ||
              (entryType === "tiempo"
                ? !(Number(minutes) > 0)
                : !(Number(amount) > 0))
            }
            aria-busy={saving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>Guardar partida</span>
          </button>
        </form>

        {/* Listado y botón «Facturar lo pendiente» */}
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] lg:col-span-7 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "tiempo", "gasto", "provision"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setFilterType(f)}
                  className={`rounded-[var(--dd-radius-sm)] px-2.5 py-1 text-xs font-semibold transition-colors ${
                    filterType === f
                      ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
                  }`}
                >
                  {f === "all"
                    ? "Todo"
                    : f === "tiempo"
                    ? "Horas"
                    : f === "gasto"
                    ? "Gastos"
                    : "Provisiones"}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleDownloadBillingSummary()}
                  className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Resumen (.doc)</span>
                </button>
              )}
              <button
                type="button"
                disabled={billing || economy.pendingCount === 0}
                onClick={handleBillPending}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] disabled:opacity-50"
              >
                {billing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Receipt className="h-3.5 w-3.5" />
                )}
                <span>Facturar lo pendiente ({economy.pendingCount})</span>
              </button>
            </div>
          </div>

          {visibleEntries.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Sin partidas registradas en esta vista
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Apunta horas aquí o indica «Tiempo dedicado (minutos)» al anotar
                una actuación en la bitácora.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {visibleEntries.map((item) => {
                const effAmount = computeEntryEffectiveAmount(
                  item,
                  Number(hourlyRate) || 0
                );
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm hover:bg-[var(--dd-surface-hover)]/40"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          tone={
                            item.entry_type === "tiempo"
                              ? "info"
                              : item.entry_type === "gasto"
                              ? "warning"
                              : "success"
                          }
                        >
                          {ENTRY_TYPE_LABELS[item.entry_type]}
                        </Badge>
                        {item.billed ? (
                          <Badge tone="success">
                            {item.invoice_ref || "Facturado"}
                          </Badge>
                        ) : item.billable ? (
                          <Badge tone="neutral">Pendiente</Badge>
                        ) : (
                          <Badge tone="neutral">No facturable</Badge>
                        )}
                        {(item.billed || item.entry_type === "provision") && (
                          <Badge
                            tone={
                              item.portal_status === "cobrada"
                                ? "success"
                                : item.portal_status === "emitida"
                                ? "primary"
                                : "neutral"
                            }
                          >
                            {item.portal_status === "cobrada"
                              ? "Cobrada (en portal)"
                              : item.portal_status === "emitida"
                              ? "Emitida (en portal)"
                              : "Borrador (oculto)"}
                          </Badge>
                        )}
                      </div>
                      <p className="font-medium text-[var(--dd-text-primary)]">
                        {item.concept}
                      </p>
                      <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                        {formatShortDate(item.entry_date)}
                        {item.entry_type === "tiempo"
                          ? ` · ${formatMinutesAsHours(item.minutes)}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {(item.billed || item.entry_type === "provision") &&
                        item.portal_status !== "cobrada" && (
                          <button
                            type="button"
                            disabled={portalStatusBusyId === item.id}
                            onClick={() =>
                              void handleSetPortalStatus(
                                item,
                                item.portal_status === "emitida"
                                  ? "cobrada"
                                  : "emitida"
                              )
                            }
                            className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dd-primary-text-on-soft)] hover:bg-[var(--dd-primary)] hover:text-[var(--dd-text-on-primary)]"
                          >
                            {portalStatusBusyId === item.id
                              ? "..."
                              : item.portal_status === "emitida"
                              ? "Marcar cobrada"
                              : "Emitir al portal"}
                          </button>
                        )}
                      <span className="font-semibold text-[var(--dd-text-primary)] tabular-nums">
                        {formatCurrencyEur(effAmount)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteMatterFinanceEntryAction(
                            item.id,
                            matter.id
                          );
                          router.refresh();
                        }}
                        aria-label="Eliminar partida"
                        className="rounded p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
