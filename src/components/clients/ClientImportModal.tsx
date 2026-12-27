"use client";

import { useState, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import {
  mapCsvToClients,
  type ParsedImportClientRow,
} from "@/lib/crm/csv";
import { importClientsBatchAction } from "@/app/actions/clients";

interface ClientImportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ClientImportModal({ open, onClose }: ClientImportModalProps) {
  const router = useRouter();
  const [rows, setRows] = useState<ParsedImportClientRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    imported: number;
    skippedDuplicates: number;
    skippedInvalidTaxId: number;
  } | null>(null);

  if (!open) return null;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setError(null);
    setSummary(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    const parsed = mapCsvToClients(text);
    if (parsed.length === 0) {
      setError(
        "No se detectaron filas con columna de nombre en el archivo CSV."
      );
      setRows([]);
      return;
    }
    setRows(parsed);
  }

  async function handleImport() {
    if (rows.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await importClientsBatchAction(rows);
      if (!res.ok || !res.data) {
        setError(res.error ?? "No se pudo completar la importación.");
        return;
      }
      setSummary(res.data);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const validCount = rows.filter((r) => r.validTaxId).length;

  return (
    <div
      className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-clients-title"
    >
      <div
        className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-[640px] overflow-y-auto rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-4 sm:p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--dd-border-subtle)] pb-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary)]">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="import-clients-title"
                className="text-base font-semibold text-[var(--dd-text-primary)]"
              >
                Importar clientes desde Excel (CSV) o Google Contactos
              </h2>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Omite duplicados por NIF o correo y verifica el dígito de control
                del DNI/NIE/CIF.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="shrink-0 rounded-[var(--dd-radius-md)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--dd-radius-lg)] border border-dashed border-[var(--dd-border-strong)] bg-[var(--dd-surface-raised)] px-4 py-6 text-center hover:border-[var(--dd-primary)] transition-colors">
          <Upload className="h-5 w-5 text-[var(--dd-primary)]" />
          <span className="text-sm font-semibold text-[var(--dd-text-primary)]">
            {fileName || "Seleccionar archivo .csv"}
          </span>
          <span className="text-xs text-[var(--dd-text-muted)]">
            Compatible con CSV exportado de Excel («;») o Google Contactos («,»)
          </span>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {error && (
          <p className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--dd-danger)]">
            {error}
          </p>
        )}

        {summary && (
          <div className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-4 py-3 text-xs text-[var(--dd-success)]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Importados {summary.imported} cliente(s) nuevos.
              </p>
              <p className="text-[var(--dd-text-secondary)]">
                Duplicados omitidos: {summary.skippedDuplicates} · Sin NIF válido
                omitidos: {summary.skippedInvalidTaxId}.
              </p>
            </div>
          </div>
        )}

        {rows.length > 0 && !summary && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--dd-text-primary)]">
                Vista previa ({rows.length} filas detectadas · {validCount} con
                NIF/CIF válido)
              </span>
            </div>
            <div className="max-h-[220px] overflow-auto rounded-[var(--dd-radius-md)] border border-[var(--dd-border)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)]">
                  <tr>
                    <th className="px-3 py-2">Nombre</th>
                    <th className="px-3 py-2">NIF / CIF</th>
                    <th className="px-3 py-2">Correo / Teléfono</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--dd-border-subtle)]">
                  {rows.slice(0, 15).map((r, i) => (
                    <tr key={`${r.fullName}-${i}`}>
                      <td className="px-3 py-2 font-medium text-[var(--dd-text-primary)]">
                        {r.fullName}
                      </td>
                      <td
                        className={`px-3 py-2 font-mono tabular-nums ${
                          r.validTaxId
                            ? "text-[var(--dd-success)]"
                            : "text-[var(--dd-danger)]"
                        }`}
                      >
                        {r.taxId || "Falta NIF"}
                      </td>
                      <td className="px-3 py-2 text-[var(--dd-text-secondary)]">
                        {r.email || r.phone || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-[var(--dd-border-subtle)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2 text-xs font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
          >
            Cerrar
          </button>
          {!summary && rows.length > 0 && (
            <button
              type="button"
              disabled={busy || validCount === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Importar {validCount} cliente(s) válidos</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
