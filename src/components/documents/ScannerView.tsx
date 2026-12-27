"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  FileSearch,
  FileText,
  Loader2,
  Receipt,
  ScanLine,
  Upload,
} from "lucide-react";
import {
  DEFAULT_DOCUMENT_FOLDERS,
  formatBytes,
  formatCurrencyEur,
} from "@/lib/crm/constants";
import { createDeadlineAction } from "@/app/actions/deadlines";
import type {
  SimpleClientOption,
  SimpleMatterOption,
} from "@/components/documents/DocumentUploadModal";

type ScanMode = "gasto" | "notificacion" | "documento";

interface ScanResultPayload {
  mode: ScanMode;
  document: { id: string; name: string; matter_id: string | null };
  extractedCharacters: number;
  expense?: {
    provider: string;
    tax_id: string;
    invoice_date: string;
    base_amount: number;
    vat_amount: number;
    withholding_amount: number;
    total_amount: number;
    concept: string;
  } | null;
  expenseRecorded?: boolean;
  notification?: {
    resolution_type: string;
    summary: string;
    activity_title: string;
    deadlines: Array<{
      title: string;
      due_date: string;
      grace_date: string;
      notes: string;
    }>;
  } | null;
  activityRecorded?: boolean;
}

interface ScannerViewProps {
  clients: SimpleClientOption[];
  matters: SimpleMatterOption[];
}

export function ScannerView({ clients, matters }: ScannerViewProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<ScanMode>("notificacion");
  const [file, setFile] = useState<File | null>(null);
  const [matterId, setMatterId] = useState(matters[0]?.id ?? "");
  const [clientId, setClientId] = useState(matters[0]?.client_id ?? "");
  const [folder, setFolder] = useState("General");
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultPayload | null>(null);
  const [savingDlIdx, setSavingDlIdx] = useState<number | null>(null);
  const [savedDlIndices, setSavedDlIndices] = useState<number[]>([]);

  function handleMatterSelect(nextMatterId: string) {
    setMatterId(nextMatterId);
    const found = matters.find((m) => m.id === nextMatterId);
    if (found) setClientId(found.client_id);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSavedDlIndices([]);

    if (!file) {
      setError("Haz una foto o selecciona un archivo primero.");
      return;
    }

    setProcessing(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("mode", mode);
      if (matterId) formData.append("matterId", matterId);
      if (clientId) formData.append("clientId", clientId);
      if (mode === "documento" && matterId) {
        formData.append("folder", folder);
      }

      const res = await fetch("/api/scanner/process", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as ScanResultPayload & {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setError(data.error ?? "No se pudo procesar el documento escaneado.");
        return;
      }

      setResult(data);
      setFile(null);
      router.refresh();
    } catch {
      setError("Error de conexión al procesar el archivo.");
    } finally {
      setProcessing(false);
    }
  }

  async function handleSaveNotificationDeadline(
    idx: number,
    dl: NonNullable<ScanResultPayload["notification"]>["deadlines"][number]
  ) {
    if (!result?.document.matter_id) return;
    setSavingDlIdx(idx);
    try {
      const res = await createDeadlineAction({
        title: dl.title,
        itemType: "plazo",
        matterId: result.document.matter_id,
        dueDate: dl.due_date,
        graceDate: dl.grace_date,
        jurisdiction: "civil",
        calculationBasis: dl.notes,
        priority: "alta",
        notes: `Calculado desde Escáner (${result.document.name}). Revisar siempre con la resolución original.`,
      });
      if (res.ok) {
        setSavedDlIndices((prev) => [...prev, idx]);
        router.refresh();
      }
    } finally {
      setSavingDlIdx(null);
    }
  }

  const modeCards: Array<{
    id: ScanMode;
    title: string;
    desc: string;
    icon: typeof Receipt;
  }> = [
    {
      id: "notificacion",
      title: "Notificación del juzgado",
      desc: "Eliges el expediente, lee la resolución, anota la actuación y calcula los plazos que fija.",
      icon: FileSearch,
    },
    {
      id: "gasto",
      title: "Gasto o factura recibida",
      desc: "Lee proveedor, NIF, fecha, base, IVA y retención, y lo apunta en Gastos (PDF o foto hasta 4 MB).",
      icon: Receipt,
    },
    {
      id: "documento",
      title: "Documento de cliente o expediente",
      desc: "Lo guarda en el expediente o en la ficha del cliente y extrae su texto con OCR para buscarlo.",
      icon: FileText,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ScanLine className="h-5 w-5 text-[var(--dd-primary)]" />
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
            Escáner
          </h1>
        </div>
        <p className="text-sm text-[var(--dd-text-secondary)]">
          Haz una foto con el móvil o sube un archivo y elige qué es: el escáner
          no guarda nada por su cuenta, deja cada documento directamente donde le
          toca.
        </p>
      </div>

      {/* Selector de tipo */}
      <div className="grid gap-3 md:grid-cols-3">
        {modeCards.map((card) => {
          const Icon = card.icon;
          const active = mode === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setMode(card.id);
                setError(null);
                setResult(null);
              }}
              className={`rounded-[var(--dd-radius-lg)] border p-4 text-left transition-colors space-y-2 ${
                active
                  ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                  : "border-[var(--dd-border)] bg-[var(--dd-surface)] hover:border-[var(--dd-border-strong)]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Icon
                  className={`h-4 w-4 ${
                    active
                      ? "text-[var(--dd-primary)]"
                      : "text-[var(--dd-text-muted)]"
                  }`}
                />
                <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  {card.title}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[var(--dd-text-secondary)]">
                {card.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* Formulario de captura/subida */}
      <form
        onSubmit={handleSubmit}
        className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 space-y-5"
      >
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-[var(--dd-text-primary)]">
            Archivo o fotografía *
          </span>
          <div
            onClick={() => fileRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileRef.current?.click();
              }
            }}
            className="flex flex-col items-center justify-center gap-2.5 rounded-[var(--dd-radius-lg)] border-2 border-dashed border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-8 text-center cursor-pointer hover:border-[var(--dd-primary)] transition-colors"
          >
            <input
              ref={fileRef}
              type="file"
              required
              accept={
                mode === "gasto"
                  ? ".pdf,.png,.jpg,.jpeg,.webp"
                  : ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt,.eml"
              }
              capture="environment"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <Camera className="h-6 w-6" />
            </div>
            {file ? (
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  {file.name}
                </p>
                <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                  {formatBytes(file.size)} · Pulsa para cambiar archivo o hacer
                  otra foto
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Haz una foto con el móvil o selecciona un archivo
                </p>
                <p className="text-xs text-[var(--dd-text-muted)]">
                  {mode === "gasto"
                    ? "PDF o fotografía de factura/ticket (máx. 4 MB)"
                    : "PDF, foto (JPG/PNG/WEBP), Word, TXT o .eml (máx. 50 MB)"}
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="scan-matter"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Expediente {mode === "documento" ? "(opcional)" : "*"}
            </label>
            <select
              id="scan-matter"
              value={matterId}
              onChange={(e) => handleMatterSelect(e.target.value)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {mode === "documento" && (
                <option value="">Sin expediente (guardar en cliente / general)</option>
              )}
              {matters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.reference_number} · {m.title}
                </option>
              ))}
            </select>
          </div>

          {mode === "documento" ? (
            matterId ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="scan-folder"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Carpeta del expediente
                </label>
                <input
                  id="scan-folder"
                  type="text"
                  list="scan-folder-opts"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
                <datalist id="scan-folder-opts">
                  {DEFAULT_DOCUMENT_FOLDERS.map((f) => (
                    <option key={f} value={f} />
                  ))}
                </datalist>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="scan-client"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Cliente vinculado
                </label>
                <select
                  id="scan-client"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                >
                  <option value="">General sin cliente</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )
          ) : (
            <div className="flex items-end pb-2 text-xs text-[var(--dd-text-muted)]">
              {mode === "notificacion"
                ? "Se archivará en Resoluciones y notificaciones, se anotará en la bitácora y se calcularán los plazos."
                : "Se archivará el justificante y se registrará automáticamente en Horas y facturación > Gastos."}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={processing || !file || (mode !== "documento" && !matterId)}
            aria-busy={processing}
            className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {processing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Leyendo y archivando…</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                <span>Procesar y guardar</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Resultado del escáner */}
      {result && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-success-border)] bg-[var(--dd-surface)] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[var(--dd-success)]">
              <CheckCircle2 className="h-5 w-5" />
              <h2 className="text-base font-semibold">
                Documento procesado y archivado: {result.document.name}
              </h2>
            </div>
            {result.document.matter_id && (
              <Link
                href={`/app/expedientes/${result.document.matter_id}`}
                className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
              >
                Abrir expediente →
              </Link>
            )}
          </div>

          {result.expense && (
            <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 space-y-2 text-xs">
              <p className="font-semibold text-[var(--dd-text-primary)]">
                Datos de gasto / factura extraídos{" "}
                {result.expenseRecorded
                  ? "(apuntado automáticamente en Gastos del expediente)"
                  : ""}
              </p>
              <dl className="grid gap-2 sm:grid-cols-3">
                <div>
                  <dt className="text-[var(--dd-text-muted)]">Proveedor</dt>
                  <dd className="font-medium text-[var(--dd-text-primary)]">
                    {result.expense.provider}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--dd-text-muted)]">NIF / Fecha</dt>
                  <dd className="font-medium text-[var(--dd-text-primary)] tabular-nums">
                    {result.expense.tax_id || "—"} ·{" "}
                    {result.expense.invoice_date}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--dd-text-muted)]">
                    Base / IVA / Ret. / Total
                  </dt>
                  <dd className="font-semibold text-[var(--dd-primary)] tabular-nums">
                    {formatCurrencyEur(result.expense.base_amount)} +{" "}
                    {formatCurrencyEur(result.expense.vat_amount)} -{" "}
                    {formatCurrencyEur(result.expense.withholding_amount)} ={" "}
                    {formatCurrencyEur(result.expense.total_amount)}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {result.notification && (
            <div className="space-y-3">
              <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 text-xs space-y-1">
                <p className="font-semibold text-[var(--dd-text-primary)]">
                  {result.notification.resolution_type}
                  {result.activityRecorded
                    ? " · Actuación anotada en bitácora"
                    : ""}
                </p>
                <p className="text-[var(--dd-text-secondary)]">
                  {result.notification.summary}
                </p>
              </div>

              {result.notification.deadlines.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                    Plazos calculados (revísalos antes de guardar)
                  </p>
                  {result.notification.deadlines.map((dl, idx) => {
                    const saved = savedDlIndices.includes(idx);
                    return (
                      <div
                        key={`${dl.title}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <p className="font-semibold text-[var(--dd-text-primary)]">
                            {dl.title}
                          </p>
                          <p className="text-[var(--dd-text-muted)] tabular-nums">
                            Vence: {dl.due_date}
                            {dl.grace_date ? ` · Gracia: ${dl.grace_date}` : ""}
                          </p>
                        </div>
                        {saved ? (
                          <span className="font-semibold text-[var(--dd-success)]">
                            Guardado en Plazos
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={savingDlIdx === idx}
                            onClick={() =>
                              handleSaveNotificationDeadline(idx, dl)
                            }
                            className="inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3 py-1.5 font-semibold text-[var(--dd-text-on-primary)]"
                          >
                            {savingDlIdx === idx ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            )}
                            <span>Guardar plazo</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {result.mode === "documento" && (
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Texto indexado para búsqueda: {result.extractedCharacters}{" "}
              caracteres.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
