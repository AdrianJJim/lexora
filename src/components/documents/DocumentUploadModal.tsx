"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { AlertCircle, FileUp, Loader2, Upload } from "lucide-react";
import { SlideOver } from "@/components/ui/SlideOver";
import {
  DEFAULT_DOCUMENT_FOLDERS,
  DOCUMENT_CATEGORY_LABELS,
  formatBytes,
} from "@/lib/crm/constants";
import type { DocumentCategory } from "@/types/database";

export interface SimpleClientOption {
  id: string;
  full_name: string;
}

export interface SimpleMatterOption {
  id: string;
  reference_number: string;
  title: string;
  client_id: string;
}

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (info?: { isDuplicate?: boolean }) => void;
  clients: SimpleClientOption[];
  matters: SimpleMatterOption[];
  defaultClientId?: string;
  defaultMatterId?: string;
  defaultCategory?: DocumentCategory;
  defaultFolder?: string;
  defaultFolderId?: string | null;
}

export function DocumentUploadModal({
  open,
  onClose,
  onUploaded,
  clients,
  matters,
  defaultClientId = "",
  defaultMatterId = "",
  defaultCategory = "escrito",
  defaultFolder = "General",
  defaultFolderId = null,
}: DocumentUploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [customName, setCustomName] = useState("");
  const [category, setCategory] = useState<DocumentCategory>(defaultCategory);
  const [folder, setFolder] = useState<string>(defaultFolder);
  const [clientId, setClientId] = useState(defaultClientId);
  const [matterId, setMatterId] = useState(defaultMatterId);
  const [sharedWithClient, setSharedWithClient] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setCustomName("");
    setCategory(defaultCategory);
    setFolder(defaultFolder);
    setClientId(defaultClientId);
    setMatterId(defaultMatterId);
    setSharedWithClient(false);
    setError(null);
  }, [
    open,
    defaultClientId,
    defaultMatterId,
    defaultCategory,
    defaultFolder,
    defaultFolderId,
  ]);

  function handleSelectFile(selected: File | null) {
    if (!selected) return;
    setFile(selected);
    setError(null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) handleSelectFile(dropped);
  }

  function handleMatterChange(nextMatterId: string) {
    setMatterId(nextMatterId);
    const found = matters.find((m) => m.id === nextMatterId);
    if (found) {
      setClientId(found.client_id);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!file) {
      setError("Selecciona o arrastra un archivo antes de subirlo.");
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (customName.trim()) formData.append("name", customName.trim());
      formData.append("category", category);
      if (matterId) {
        formData.append("folder", folder.trim() || "General");
        if (defaultFolderId && matterId === defaultMatterId) {
          formData.append("folderId", defaultFolderId);
        }
      }
      if (file.lastModified) {
        formData.append(
          "originalModifiedAt",
          new Date(file.lastModified).toISOString()
        );
      }
      if (clientId) formData.append("clientId", clientId);
      if (matterId) formData.append("matterId", matterId);
      formData.append("sharedWithClient", sharedWithClient ? "true" : "false");

      const response = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });

      const data = (await response.json()) as {
        ok?: boolean;
        isDuplicate?: boolean;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setError(data.error ?? "No se pudo subir el documento.");
        return;
      }

      onUploaded({ isDuplicate: data.isDuplicate });
      onClose();
    } catch {
      setError("Error de conexión al subir el archivo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onClose={onClose}
      title="Subir documento"
      description="Admite PDF, Word, TXT, fotos y correos .eml hasta 50 MB. Los escaneos y fotos se leen con IA para entrar en la búsqueda."
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {/* Zona Drag & Drop */}
        <div className="space-y-1.5">
          <span className="block text-sm font-medium text-[var(--dd-text-primary)]">
            Archivo a subir *
          </span>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={`flex flex-col items-center justify-center gap-2 rounded-[var(--dd-radius-lg)] border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
              dragActive
                ? "border-[var(--dd-primary)] bg-[var(--dd-primary-soft)]"
                : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] hover:border-[var(--dd-border-strong)]"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              required
              accept=".pdf,.txt,.doc,.docx,.png,.jpg,.jpeg,.webp,.eml"
              onChange={(e) => handleSelectFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] text-[var(--dd-primary)]">
              <FileUp className="h-5 w-5" aria-hidden="true" />
            </div>
            {file ? (
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--dd-text-primary)] break-all">
                  {file.name}
                </p>
                <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                  {formatBytes(file.size)} · Pulsa para cambiar archivo
                </p>
              </div>
            ) : (
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                  Arrastra un archivo aquí o pulsa para seleccionarlo
                </p>
                <p className="text-xs text-[var(--dd-text-muted)]">
                  PDF, Word (.doc/.docx), TXT, correos (.eml), PNG, JPG o WEBP
                  (máx. 50 MB)
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="doc-name"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Nombre visible <span className="text-[var(--dd-text-muted)]">(opcional)</span>
          </label>
          <input
            id="doc-name"
            type="text"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Si lo dejas vacío se usa el nombre del archivo"
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="doc-category"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Categoría
            </label>
            <select
              id="doc-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {matterId ? (
            <div className="space-y-1.5">
              <label
                htmlFor="doc-folder"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Carpeta del expediente
              </label>
              <input
                id="doc-folder"
                type="text"
                list="doc-folder-suggestions"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                placeholder="General"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
              <datalist id="doc-folder-suggestions">
                {DEFAULT_DOCUMENT_FOLDERS.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </div>
          ) : (
            <div className="flex items-end pb-2 text-xs text-[var(--dd-text-muted)]">
              Las carpetas solo existen dentro de un expediente.
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="doc-matter"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Expediente vinculado
          </label>
          <select
            id="doc-matter"
            value={matterId}
            onChange={(e) => handleMatterChange(e.target.value)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            <option value="">General (sin expediente)</option>
            {matters.map((m) => (
              <option key={m.id} value={m.id}>
                {m.reference_number} · {m.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="doc-client"
            className="block text-sm font-medium text-[var(--dd-text-primary)]"
          >
            Cliente vinculado
          </label>
          <select
            id="doc-client"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
          >
            <option value="">Sin cliente específico</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
        </div>

        <label
          htmlFor="doc-share-portal"
          className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none"
        >
          <input
            id="doc-share-portal"
            type="checkbox"
            checked={sharedWithClient}
            onChange={(e) => setSharedWithClient(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[var(--dd-border)] accent-[var(--dd-primary)] cursor-pointer"
          />
          <span>
            <strong className="block text-sm font-medium text-[var(--dd-text-primary)]">
              Compartir en el portal del cliente
            </strong>
            Si lo dejas desmarcado, el archivo permanecerá solo para uso interno
            del despacho.
          </span>
        </label>

        <div className="flex flex-col-reverse gap-2.5 border-t border-[var(--dd-border-subtle)] pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2.5 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[42px]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || !file}
            aria-busy={loading}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Leyendo y subiendo…</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Subir documento</span>
              </>
            )}
          </button>
        </div>
      </form>
    </SlideOver>
  );
}
