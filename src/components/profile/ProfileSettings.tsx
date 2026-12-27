"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarDays,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Palette,
  Save,
  SlidersHorizontal,
  Trash2,
  User,
} from "lucide-react";
import type {
  ClientCustomFieldDefinition,
  DeadlineReminderConfig,
  FirmHoliday,
  LetterheadConfig,
} from "@/types/database";
import { AUTONOMOUS_COMMUNITIES } from "@/lib/legal/holidays";
import { createClient } from "@/lib/supabase/client";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import {
  changePasswordAction,
  updateAvatarUrlAction,
  updateProfileAction,
} from "@/app/actions/profile";
import {
  changePasswordSchema,
  profileUpdateSchema,
} from "@/lib/validation/auth";
import { MAX_CLIENT_CUSTOM_FIELDS } from "@/lib/crm/custom-fields";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { LetterheadSettings } from "@/components/profile/LetterheadSettings";
import { ClientCustomFieldsSettings } from "@/components/profile/ClientCustomFieldsSettings";
import { HolidaysAndRemindersSettings } from "@/components/profile/HolidaysAndRemindersSettings";

export type ProfileSettingsTab =
  | "perfil"
  | "membrete"
  | "campos-propios"
  | "festivos";

interface ProfileSettingsProps {
  userId: string;
  email: string;
  hasPasswordAuth: boolean;
  initialFirstName: string;
  initialLastName: string;
  initialFirmName: string;
  initialBarNumber: string;
  initialBarAssociation?: string;
  initialFirmCity?: string;
  initialAutonomousCommunity?: string;
  initialFirmHolidays?: FirmHoliday[];
  initialReminderConfig?: DeadlineReminderConfig;
  initialAvatarUrl: string;
  initialLetterheadConfig?: Partial<LetterheadConfig> | null;
  initialClientCustomFields?: ClientCustomFieldDefinition[];
  initialTab?: ProfileSettingsTab;
  portalMode?: boolean;
}

const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function ProfileSettings({
  userId,
  email,
  hasPasswordAuth,
  initialFirstName,
  initialLastName,
  initialFirmName,
  initialBarNumber,
  initialBarAssociation = "",
  initialFirmCity = "",
  initialAutonomousCommunity = "",
  initialFirmHolidays = [],
  initialReminderConfig = {
    morning_digest_enabled: true,
    morning_digest_time: "08:30",
    seven_day_alert_enabled: true,
    overdue_alert_enabled: true,
  },
  initialAvatarUrl,
  initialLetterheadConfig = null,
  initialClientCustomFields = [],
  initialTab = "perfil",
  portalMode = false,
}: ProfileSettingsProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileSettingsTab>(
    portalMode ? "perfil" : initialTab
  );
  const [customFieldsCount, setCustomFieldsCount] = useState(
    initialClientCustomFields.length
  );

  useEffect(() => {
    if (!portalMode) {
      setActiveTab(initialTab);
    }
  }, [initialTab, portalMode]);

  useEffect(() => {
    setCustomFieldsCount(initialClientCustomFields.length);
  }, [initialClientCustomFields.length]);

  function selectTab(nextTab: ProfileSettingsTab) {
    setActiveTab(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "perfil") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", nextTab);
      }
      window.history.replaceState(null, "", url.toString());
    }
  }

  // Datos del perfil
  const [firstName, setFirstName] = useState(initialFirstName);
  const [lastName, setLastName] = useState(initialLastName);
  const [firmName, setFirmName] = useState(initialFirmName);
  const [barNumber, setBarNumber] = useState(initialBarNumber);
  const [barAssociation, setBarAssociation] = useState(initialBarAssociation);
  const [firmCity, setFirmCity] = useState(initialFirmCity);
  const [autonomousCommunity, setAutonomousCommunity] = useState(
    initialAutonomousCommunity
  );
  const [avatarUrl, setAvatarUrl] = useState(initialAvatarUrl);

  const [avatarLoading, setAvatarLoading] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  // Cambio de contraseña
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const initials = `${firstName} ${lastName}`
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || email[0]?.toUpperCase() || "L";

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setProfileError(null);
    setProfileSuccess(null);

    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setProfileError("Formato no admitido. Usa una imagen PNG, JPG o WEBP.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setProfileError("La imagen supera el tamaño máximo de 2 MB.");
      event.target.value = "";
      return;
    }

    setAvatarLoading(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `${userId}/avatar.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) {
        setProfileError(
          "No se pudo subir la imagen. Comprueba que el bucket 'avatars' existe (migración 002)."
        );
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("avatars").getPublicUrl(filePath);

      const bustedUrl = `${publicUrl}?t=${Date.now()}`;
      const result = await updateAvatarUrlAction(bustedUrl);
      if (!result.ok) {
        setProfileError(result.error ?? "No se pudo guardar la foto de perfil.");
        return;
      }

      setAvatarUrl(bustedUrl);
      setProfileSuccess(result.message ?? "Foto de perfil actualizada.");
      router.refresh();
    } catch {
      setProfileError("Error de conexión al subir la imagen.");
    } finally {
      setAvatarLoading(false);
      event.target.value = "";
    }
  }

  async function handleRemoveAvatar() {
    setProfileError(null);
    setProfileSuccess(null);
    setAvatarLoading(true);
    try {
      const result = await updateAvatarUrlAction("");
      if (!result.ok) {
        setProfileError(result.error ?? "No se pudo eliminar la foto.");
        return;
      }
      setAvatarUrl("");
      setProfileSuccess(result.message ?? "Foto de perfil eliminada.");
      router.refresh();
    } finally {
      setAvatarLoading(false);
    }
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);

    const parsed = profileUpdateSchema.safeParse({
      firstName,
      lastName,
      firmName,
      barNumber,
      barAssociation,
      firmCity,
      autonomousCommunity,
    });

    if (!parsed.success) {
      setProfileError(
        parsed.error.issues[0]?.message ?? "Revisa los campos del perfil."
      );
      return;
    }

    setProfileLoading(true);
    try {
      const result = await updateProfileAction(parsed.data);
      if (!result.ok) {
        setProfileError(result.error ?? "No se pudieron guardar los cambios.");
        return;
      }
      setProfileSuccess(result.message ?? "Perfil actualizado correctamente.");
      router.refresh();
    } finally {
      setProfileLoading(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setPasswordError(
        parsed.error.issues[0]?.message ??
          "Revisa los requisitos de la contraseña."
      );
      return;
    }

    setPasswordLoading(true);
    try {
      const result = await changePasswordAction(parsed.data);
      if (!result.ok) {
        setPasswordError(result.error ?? "No se pudo cambiar la contraseña.");
        return;
      }
      setPasswordSuccess(result.message ?? "Contraseña actualizada correctamente.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } finally {
      setPasswordLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {!portalMode && (
        <HorizontalTabStrip
          ariaLabel="Secciones de configuración del perfil"
          listClassName="gap-1 border-b border-[var(--dd-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "perfil"}
            onClick={() => selectTab("perfil")}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === "perfil"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Datos y seguridad</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "membrete"}
            onClick={() => selectTab("membrete")}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === "membrete"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Personalización y membrete</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "campos-propios"}
            onClick={() => selectTab("campos-propios")}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === "campos-propios"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Campos propios</span>
            <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-[11px] font-medium text-[var(--dd-text-muted)] tabular-nums">
              {customFieldsCount}/{MAX_CLIENT_CUSTOM_FIELDS}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "festivos"}
            onClick={() => selectTab("festivos")}
            className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === "festivos"
                ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Festivos y recordatorios</span>
          </button>
        </HorizontalTabStrip>
      )}

      {!portalMode && activeTab === "membrete" ? (
        <LetterheadSettings
          userId={userId}
          firmName={firmName}
          lawyerName={`${firstName} ${lastName}`.trim()}
          barNumber={barNumber}
          initialBarAssociation={barAssociation}
          initialFirmCity={firmCity}
          initialConfig={initialLetterheadConfig}
        />
      ) : !portalMode && activeTab === "campos-propios" ? (
        <ClientCustomFieldsSettings
          initialFields={initialClientCustomFields}
          onCountChange={setCustomFieldsCount}
        />
      ) : !portalMode && activeTab === "festivos" ? (
        <HolidaysAndRemindersSettings
          initialAutonomousCommunity={autonomousCommunity}
          initialFirmHolidays={initialFirmHolidays}
          initialReminderConfig={initialReminderConfig}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
      {/* Columna 1: Foto + Datos del perfil */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-7 space-y-6">
        <div className="flex items-center gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
          <User className="h-4 w-4 text-[var(--dd-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              {portalMode ? "Mis datos personales" : "Datos personales y del despacho"}
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              {portalMode
                ? "Actualiza tu foto de perfil y tu nombre visible en el portal."
                : "Actualiza tu foto de perfil, nombre y datos visibles en el despacho."}
            </p>
          </div>
        </div>

        {/* Selector de foto de perfil */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] flex items-center justify-center">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt="Foto de perfil"
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-xl font-semibold text-[var(--dd-primary-text-on-soft)]">
                {initials}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={avatarLoading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
              >
                {avatarLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-[var(--dd-primary)]" aria-hidden="true" />
                )}
                <span>{avatarUrl ? "Cambiar foto" : "Subir foto"}</span>
              </button>

              {avatarUrl && (
                <button
                  type="button"
                  disabled={avatarLoading}
                  onClick={handleRemoveAvatar}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[38px]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quitar</span>
                </button>
              )}
            </div>
            <p className="text-xs text-[var(--dd-text-muted)]">
              PNG, JPG o WEBP. Tamaño máximo 2 MB.
            </p>
          </div>
        </div>

        {profileError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{profileError}</span>
          </div>
        )}

        {profileSuccess && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{profileSuccess}</span>
          </div>
        )}

        <form onSubmit={handleProfileSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-firstname"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Nombre *
              </label>
              <input
                id="profile-firstname"
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Nombre"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="profile-lastname"
                className="block text-sm font-medium text-[var(--dd-text-primary)]"
              >
                Apellidos *
              </label>
              <input
                id="profile-lastname"
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Apellidos"
                className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
              />
            </div>
          </div>

          {!portalMode && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-firm"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Nombre del despacho *
                  </label>
                  <input
                    id="profile-firm"
                    type="text"
                    required
                    value={firmName}
                    onChange={(e) => setFirmName(e.target.value)}
                    placeholder="Nombre del despacho"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-bar"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Nº de colegiado{" "}
                    <span className="text-[var(--dd-text-muted)]">(opcional)</span>
                  </label>
                  <input
                    id="profile-bar"
                    type="text"
                    value={barNumber}
                    onChange={(e) => setBarNumber(e.target.value)}
                    placeholder="Nº de colegiado"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-bar-assoc"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Colegio de Abogados{" "}
                    <span className="text-[var(--dd-text-muted)]">(opcional)</span>
                  </label>
                  <input
                    id="profile-bar-assoc"
                    type="text"
                    value={barAssociation}
                    onChange={(e) => setBarAssociation(e.target.value)}
                    placeholder="Ej.: ICAM (Madrid)"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-firm-city"
                    className="block text-sm font-medium text-[var(--dd-text-primary)]"
                  >
                    Ciudad del despacho{" "}
                    <span className="text-[var(--dd-text-muted)]">(opcional)</span>
                  </label>
                  <input
                    id="profile-firm-city"
                    type="text"
                    value={firmCity}
                    onChange={(e) => setFirmCity(e.target.value)}
                    placeholder="Ej.: Madrid"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="profile-ccaa"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Comunidad Autónoma{" "}
                  <span className="text-[var(--dd-text-muted)]">
                    (para festivos procesales)
                  </span>
                </label>
                <select
                  id="profile-ccaa"
                  value={autonomousCommunity}
                  onChange={(e) => setAutonomousCommunity(e.target.value)}
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                >
                  <option value="">
                    Sin especificar (solo festivos nacionales)
                  </option>
                  {AUTONOMOUS_COMMUNITIES.map((cc) => (
                    <option key={cc.code} value={cc.code}>
                      {cc.label}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="profile-email"
              className="block text-sm font-medium text-[var(--dd-text-primary)]"
            >
              Correo electrónico
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              disabled
              className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-bg)] px-3.5 py-2.5 text-sm text-[var(--dd-text-muted)]"
            />
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={
                profileLoading ||
                !firstName.trim() ||
                !lastName.trim() ||
                (!portalMode && !firmName.trim())
              }
              aria-busy={profileLoading}
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[42px]"
            >
              {profileLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Guardar cambios</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Columna 2: Seguridad y cambio de contraseña */}
      <section className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-5 space-y-5">
        <div className="flex items-center gap-2.5 border-b border-[var(--dd-border-subtle)] pb-4">
          <KeyRound className="h-4 w-4 text-[var(--dd-primary)]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
              Cambiar contraseña
            </h2>
            <p className="text-xs text-[var(--dd-text-secondary)]">
              Requiere confirmar tu contraseña actual y cumplir los estándares de seguridad.
            </p>
          </div>
        </div>

        {!hasPasswordAuth ? (
          <div className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] p-4 text-sm text-[var(--dd-text-secondary)]">
            Tu cuenta se autentica mediante <strong>Google</strong>. Puedes gestionar
            tu contraseña y seguridad directamente desde tu cuenta de Google.
          </div>
        ) : (
          <>
            {passwordError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3.5 py-3 text-sm text-[var(--dd-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{passwordError}</span>
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-3.5 py-3 text-sm text-[var(--dd-success)]"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor="current-password"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Contraseña actual *
                </label>
                <div className="relative">
                  <input
                    id="current-password"
                    type={showCurrent ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Contraseña actual"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((prev) => !prev)}
                    aria-label={showCurrent ? "Ocultar" : "Mostrar"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                  >
                    {showCurrent ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="new-password"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Nueva contraseña *
                </label>
                <div className="relative">
                  <input
                    id="new-password"
                    type={showNew ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Nueva contraseña"
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 pr-11 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={showNew ? "Ocultar" : "Mostrar"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                  >
                    {showNew ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <PasswordRequirements password={newPassword} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="confirm-password"
                  className="block text-sm font-medium text-[var(--dd-text-primary)]"
                >
                  Confirmar nueva contraseña *
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirmar nueva contraseña"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3.5 py-2.5 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={
                  passwordLoading ||
                  !currentPassword ||
                  !newPassword ||
                  !confirmPassword
                }
                aria-busy={passwordLoading}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-primary-text-on-soft)] transition-[background-color,color,opacity] enabled:hover:bg-[var(--dd-primary)] enabled:hover:text-[var(--dd-text-on-primary)] min-h-[42px]"
              >
                {passwordLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Actualizando contraseña...</span>
                  </>
                ) : (
                  <span>Actualizar contraseña</span>
                )}
              </button>
            </form>
          </>
        )}
      </section>
        </div>
      )}
    </div>
  );
}
