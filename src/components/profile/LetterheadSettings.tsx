"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Palette,
  Save,
  Trash2,
} from "lucide-react";
import type {
  LetterheadConfig,
  LetterheadFontFamily,
  LetterheadLogoPosition,
} from "@/types/database";
import { createClient } from "@/lib/supabase/client";
import {
  LETTERHEAD_FONT_OPTIONS,
  normalizeLetterheadConfig,
} from "@/lib/crm/constants";
import { updateLetterheadConfigAction } from "@/app/actions/templates";

interface LetterheadSettingsProps {
  userId: string;
  firmName: string;
  lawyerName: string;
  barNumber: string;
  initialBarAssociation: string;
  initialFirmCity: string;
  initialConfig?: Partial<LetterheadConfig> | null;
}

/**
 * Redimensiona cualquier imagen o fotografía en el cliente usando Canvas HTML5
 * para reducir automáticamente su peso antes de guardarla en el membrete.
 */
async function resizeImageToPngBlob(
  file: File,
  maxWidth = 640,
  maxHeight = 240
): Promise<{ blob: Blob; dataUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo leer la imagen."));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas no disponible.");
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL("image/png");
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Error al comprimir."))),
        "image/png",
        0.92
      );
    });
    return { blob, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function LetterheadSettings({
  userId,
  firmName,
  lawyerName,
  barNumber,
  initialBarAssociation,
  initialFirmCity,
  initialConfig,
}: LetterheadSettingsProps) {
  const router = useRouter();
  const logo1InputRef = useRef<HTMLInputElement | null>(null);
  const logo2InputRef = useRef<HTMLInputElement | null>(null);

  const [config, setConfig] = useState<LetterheadConfig>(() =>
    normalizeLetterheadConfig(initialConfig)
  );
  const [barAssociation, setBarAssociation] = useState(initialBarAssociation);
  const [firmCity, setFirmCity] = useState(initialFirmCity);
  const [uploadingSlot, setUploadingSlot] = useState<1 | 2 | null>(null);
  const [saving, setSaving] = useState(false);
  const [downloadingSample, setDownloadingSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleLogoUpload(
    slot: 1 | 2,
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Selecciona un archivo de imagen válido (PNG, JPG, WEBP...).");
      return;
    }

    setError(null);
    setSuccess(null);
    setUploadingSlot(slot);
    try {
      const { blob, dataUrl } = await resizeImageToPngBlob(file);
      let finalUrl = dataUrl;

      // Intentar subir al bucket público 'avatars' para mantener el JSON ligero
      try {
        const supabase = createClient();
        const filePath = `${userId}/letterhead-logo-${slot}.png`;
        const { error: uploadErr } = await supabase.storage
          .from("avatars")
          .upload(filePath, blob, {
            upsert: true,
            contentType: "image/png",
          });
        if (!uploadErr) {
          const {
            data: { publicUrl },
          } = supabase.storage.from("avatars").getPublicUrl(filePath);
          finalUrl = `${publicUrl}?t=${Date.now()}`;
        }
      } catch {
        // fallback silencioso al dataUrl ya optimizado
      }

      setConfig((prev) =>
        slot === 1
          ? { ...prev, logo_url: finalUrl }
          : { ...prev, secondary_logo_url: finalUrl }
      );
    } catch {
      setError("No se pudo procesar la imagen seleccionada.");
    } finally {
      setUploadingSlot(null);
    }
  }

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await updateLetterheadConfigAction({
        letterhead: config,
        barAssociation,
        firmCity,
      });
      if (!res.ok) {
        setError(res.error ?? "No se pudo guardar el membrete.");
        return;
      }
      setSuccess(res.message ?? "Membrete guardado.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadSampleWord() {
    setDownloadingSample(true);
    setError(null);
    try {
      const res = await fetch("/api/templates/letterhead-sample", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          letterhead: config,
          barAssociation,
          firmCity,
        }),
      });
      if (!res.ok) {
        setError("No se pudo generar el ejemplo en Word.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ejemplo-membrete-lexora.docx";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError("Error de conexión al descargar el ejemplo en Word.");
    } finally {
      setDownloadingSample(false);
    }
  }

  const alignClass =
    config.logo_position === "center"
      ? "items-center text-center"
      : config.logo_position === "right"
      ? "items-end text-right"
      : "items-start text-left";

  const previewFontFamily =
    config.font_family === "Georgia" ||
    config.font_family === "Times New Roman" ||
    config.font_family === "Garamond"
      ? `"${config.font_family}", Georgia, serif`
      : `"${config.font_family}", system-ui, sans-serif`;

  const displayHeaderText =
    config.header_text.trim() ||
    `${firmName || "Despacho Jurídico"}${
      lawyerName ? `\n${lawyerName}${barNumber ? ` · Col. ${barNumber}` : ""}` : ""
    }`;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Columna 1: Formulario de configuración */}
      <form
        onSubmit={handleSave}
        className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-7 space-y-6"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
          <Palette className="h-4 w-4 text-[var(--dd-primary)]" />
          <div>
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Membrete y personalización de escritos
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Se aplica a todos los escritos de plantillas de texto, borradores
              de Lexor IA y hojas de encargo que generes desde que lo guardes.
            </p>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Datos para variables de plantillas */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="lh-bar-assoc"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Colegio de Abogados{" "}
              <span className="font-mono font-normal text-[var(--dd-text-muted)]">
                ({"{{abogado.colegio}}"})
              </span>
            </label>
            <input
              id="lh-bar-assoc"
              type="text"
              value={barAssociation}
              onChange={(e) => setBarAssociation(e.target.value)}
              placeholder="Ej.: Ilustre Colegio de la Abogacía de Madrid (ICAM)"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lh-firm-city"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Ciudad del despacho{" "}
              <span className="font-mono font-normal text-[var(--dd-text-muted)]">
                ({"{{despacho.ciudad}}"})
              </span>
            </label>
            <input
              id="lh-firm-city"
              type="text"
              value={firmCity}
              onChange={(e) => setFirmCity(e.target.value)}
              placeholder="Ej.: Madrid"
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Logotipos */}
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Logo 1 */}
          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
              Logotipo principal
            </p>
            <div className="flex h-16 items-center justify-center rounded-[var(--dd-radius-sm)] border border-dashed border-[var(--dd-border)] bg-white/95 p-2">
              {config.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={config.logo_url}
                  alt="Logotipo principal"
                  className="max-h-12 max-w-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-[#6e675e]">Sin logotipo</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={logo1InputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleLogoUpload(1, e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingSlot !== null}
                onClick={() => logo1InputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                {uploadingSlot === 1 ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                )}
                <span>{config.logo_url ? "Cambiar" : "Subir logotipo"}</span>
              </button>
              {config.logo_url && (
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, logo_url: "" }))
                  }
                  aria-label="Quitar logotipo principal"
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] p-1.5 text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Logo 2 */}
          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-[var(--dd-text-primary)]">
              Segundo logotipo{" "}
              <span className="font-normal text-[var(--dd-text-muted)]">
                (opcional)
              </span>
            </p>
            <div className="flex h-16 items-center justify-center rounded-[var(--dd-radius-sm)] border border-dashed border-[var(--dd-border)] bg-white/95 p-2">
              {config.secondary_logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={config.secondary_logo_url}
                  alt="Segundo logotipo"
                  className="max-h-12 max-w-full object-contain"
                />
              ) : (
                <span className="text-[11px] text-[#6e675e]">
                  Sello o certificación opcional
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={logo2InputRef}
                type="file"
                accept="image/*"
                onChange={(e) => handleLogoUpload(2, e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingSlot !== null}
                onClick={() => logo2InputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                {uploadingSlot === 2 ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                )}
                <span>
                  {config.secondary_logo_url ? "Cambiar" : "Añadir segundo"}
                </span>
              </button>
              {config.secondary_logo_url && (
                <button
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, secondary_logo_url: "" }))
                  }
                  aria-label="Quitar segundo logotipo"
                  className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] p-1.5 text-[var(--dd-text-muted)] hover:text-[var(--dd-danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Posición y ancho */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--dd-text-primary)]">
              Posición en la cabecera
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "left", label: "Izquierda" },
                  { id: "center", label: "Centro" },
                  { id: "right", label: "Derecha" },
                ] as Array<{ id: LetterheadLogoPosition; label: string }>
              ).map((pos) => (
                <button
                  key={pos.id}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, logo_position: pos.id }))
                  }
                  className={`rounded-[var(--dd-radius-md)] border py-2 text-xs font-semibold transition-colors ${
                    config.logo_position === pos.id
                      ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]"
                      : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
                  }`}
                >
                  {pos.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="lh-logo-width"
                className="font-semibold text-[var(--dd-text-primary)]"
              >
                Ancho del logotipo
              </label>
              <span className="font-mono text-[var(--dd-text-muted)] tabular-nums">
                {config.logo_width_px} px
              </span>
            </div>
            <input
              id="lh-logo-width"
              type="range"
              min={60}
              max={240}
              step={5}
              value={config.logo_width_px}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  logo_width_px: Number(e.target.value),
                }))
              }
              className="w-full accent-[var(--dd-primary)] cursor-pointer"
            />
          </div>
        </div>

        {/* Cabecera y pie */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="lh-header-text"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Texto de cabecera
            </label>
            <textarea
              id="lh-header-text"
              rows={3}
              value={config.header_text}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, header_text: e.target.value }))
              }
              placeholder={`${firmName}\nC/ Ejemplo 12 · Tel. 910 000 000 · despacho@ejemplo.es`}
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lh-footer-text"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Texto de pie de página
            </label>
            <textarea
              id="lh-footer-text"
              rows={3}
              value={config.footer_text}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, footer_text: e.target.value }))
              }
              placeholder="Ej.: Confidencial · Secreto profesional · www.midespacho.es"
              className="w-full resize-y rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-xs text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
            />
          </div>
        </div>

        {/* Tipografía, tamaño, interlineado y numeración */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="lh-font"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Letra de los escritos
            </label>
            <select
              id="lh-font"
              value={config.font_family}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  font_family: e.target.value as LetterheadFontFamily,
                }))
              }
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {LETTERHEAD_FONT_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lh-size"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Tamaño
            </label>
            <select
              id="lh-size"
              value={config.font_size_pt}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  font_size_pt: Number(e.target.value),
                }))
              }
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {[10, 10.5, 11, 11.5, 12, 13].map((pt) => (
                <option key={pt} value={pt}>
                  {pt} pt
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="lh-spacing"
              className="block text-xs font-semibold text-[var(--dd-text-primary)]"
            >
              Interlineado
            </label>
            <select
              id="lh-spacing"
              value={config.line_spacing}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  line_spacing: Number(e.target.value),
                }))
              }
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
            >
              {[
                { v: 1.15, label: "Compacto (1,15)" },
                { v: 1.35, label: "Estándar (1,35)" },
                { v: 1.5, label: "Jurídico (1,50)" },
                { v: 1.75, label: "Amplio (1,75)" },
              ].map((opt) => (
                <option key={opt.v} value={opt.v}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label
          htmlFor="lh-page-numbers"
          className="inline-flex items-center gap-2.5 text-sm text-[var(--dd-text-primary)] cursor-pointer select-none"
        >
          <input
            id="lh-page-numbers"
            type="checkbox"
            checked={config.show_page_numbers}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                show_page_numbers: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded accent-[var(--dd-primary)] cursor-pointer"
          />
          <span>Numerar las páginas en el pie (Página X de Y)</span>
        </label>

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--dd-border-subtle)] pt-4">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Guardar membrete</span>
          </button>

          <button
            type="button"
            disabled={downloadingSample}
            onClick={handleDownloadSampleWord}
            className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-4 py-2.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px]"
          >
            {downloadingSample ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 text-[var(--dd-primary)]" />
            )}
            <span>Descargar un ejemplo en Word</span>
          </button>
        </div>
      </form>

      {/* Columna 2: Tarjeta «Así queda» */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-5 space-y-3 h-fit">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Así queda
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Vista aproximada de la primera página en Word y PDF.
            </p>
          </div>
          <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--dd-text-muted)]">
            A4
          </span>
        </div>

        {/* Simulación de folio blanco A4 */}
        <div className="flex min-h-[500px] flex-col justify-between rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-white p-6 text-[#1a1917] shadow-sm">
          <div>
            {/* Cabecera simulada */}
            <div
              className={`flex flex-col gap-2 border-b-2 border-[#8E5A35] pb-3 mb-5 ${alignClass}`}
            >
              {(config.logo_url || config.secondary_logo_url) && (
                <div className="flex items-center gap-3">
                  {config.logo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={config.logo_url}
                      alt="Vista previa logotipo 1"
                      style={{
                        width: `${Math.min(180, Math.round(config.logo_width_px * 0.72))}px`,
                      }}
                      className="max-h-12 object-contain"
                    />
                  )}
                  {config.secondary_logo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={config.secondary_logo_url}
                      alt="Vista previa logotipo 2"
                      style={{
                        width: `${Math.min(130, Math.round(config.logo_width_px * 0.52))}px`,
                      }}
                      className="max-h-10 object-contain"
                    />
                  )}
                </div>
              )}
              <p
                style={{ fontFamily: previewFontFamily }}
                className="whitespace-pre-line text-[10px] leading-snug text-[#3a3631]"
              >
                {displayHeaderText}
              </p>
            </div>

            {/* Cuerpo simulado */}
            <div
              style={{
                fontFamily: previewFontFamily,
                fontSize: `${Math.max(9.5, config.font_size_pt * 0.88)}px`,
                lineHeight: config.line_spacing,
              }}
              className="space-y-2.5 text-justify text-[#1a1917]"
            >
              <p className="text-center font-bold">
                AL JUZGADO DE PRIMERA INSTANCIA N.º 1 DE{" "}
                {(firmCity || "MADRID").toUpperCase()}
              </p>
              <p className="text-[0.92em] text-[#4c4740]">
                Autos n.º: 418/2026 · NIG: 2807942120260012345
              </p>
              <p>
                D./D.ª Carmen Delgado Ruiz, Procuradora de los Tribunales, en
                nombre y representación de D. Juan Ejemplo Pérez, bajo la
                dirección letrada de {lawyerName || "D./D.ª Letrado/a"} (Col.{" "}
                {barNumber || "00000"}
                {barAssociation ? ` · ${barAssociation}` : ""}), ante el Juzgado
                comparezco y DIGO:
              </p>
              <p>
                <strong>PRIMERO.—</strong> Que por medio del presente escrito se
                aporta la documentación acreditativa del cumplimiento de lo
                requerido en las presentes actuaciones.
              </p>
              <p>
                <strong>SUPLICO AL JUZGADO</strong> que tenga por presentado
                este escrito y acuerde conforme a Derecho.
              </p>
            </div>
          </div>

          {/* Pie simulado */}
          <div
            style={{ fontFamily: previewFontFamily }}
            className="mt-6 border-t border-[#d9d3cb] pt-2 text-center text-[9px] text-[#6e675e]"
          >
            <span>
              {config.footer_text.trim() ||
                `${firmName || "Despacho Jurídico"} · Documento confidencial`}
            </span>
            {config.show_page_numbers && <span> · Página 1 de 1</span>}
          </div>
        </div>

        <p className="text-[11px] text-[var(--dd-text-muted)]">
          Nota: las plantillas subidas en Word (.docx) conservan su propio
          diseño y no usan este membrete.
        </p>
      </section>
    </div>
  );
}
