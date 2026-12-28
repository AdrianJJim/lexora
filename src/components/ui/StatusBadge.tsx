import type {
  ActivityType,
  ClientStatus,
  DocumentCategory,
  MatterStatus,
} from "@/types/database";
import {
  ACTIVITY_TYPE_LABELS,
  CLIENT_STATUS_LABELS,
  DOCUMENT_CATEGORY_LABELS,
  MATTER_STATUS_LABELS,
} from "@/lib/crm/constants";
import {
  HEALTH_STATUS_LABELS,
  HEALTH_STATUS_SHORT_LABELS,
  type MatterHealthStatus,
} from "@/lib/legal/matter-health";

type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

const TONE_CLASSES: Record<Tone, string> = {
  neutral:
    "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-secondary)]",
  primary:
    "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)]",
  success:
    "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]",
  warning:
    "border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] text-[var(--dd-warning)]",
  danger:
    "border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]",
  info: "border-[var(--dd-info-border)] bg-[var(--dd-info-soft)] text-[var(--dd-info)]",
};

export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: Tone;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-[var(--dd-radius-full)] border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  const tone: Tone =
    status === "active"
      ? "success"
      : status === "potential"
      ? "warning"
      : "neutral";
  return <Badge tone={tone}>{CLIENT_STATUS_LABELS[status]}</Badge>;
}

export function MatterStatusBadge({ status }: { status: MatterStatus }) {
  const tone: Tone =
    status === "en_tramite"
      ? "primary"
      : status === "abierto"
      ? "info"
      : status === "suspendido"
      ? "warning"
      : status === "cerrado"
      ? "success"
      : "neutral";
  return <Badge tone={tone}>{MATTER_STATUS_LABELS[status]}</Badge>;
}

export function DocumentCategoryBadge({
  category,
}: {
  category: DocumentCategory;
}) {
  const tone: Tone =
    category === "notificacion_lexnet"
      ? "warning"
      : category === "resolucion"
      ? "info"
      : category === "escrito"
      ? "primary"
      : category === "hoja_encargo" || category === "contrato"
      ? "success"
      : "neutral";
  return <Badge tone={tone}>{DOCUMENT_CATEGORY_LABELS[category]}</Badge>;
}

export function ActivityTypeBadge({ type }: { type: ActivityType }) {
  const tone: Tone =
    type === "notificacion" || type === "vista"
      ? "warning"
      : type === "ia"
      ? "primary"
      : type === "escrito" || type === "resolucion" || type === "email"
      ? "info"
      : type === "llamada" || type === "reunion"
      ? "success"
      : "neutral";
  return <Badge tone={tone}>{ACTIVITY_TYPE_LABELS[type] ?? type}</Badge>;
}

const HEALTH_DOT_CLASSES: Record<MatterHealthStatus, string> = {
  red: "bg-[var(--dd-danger)]",
  yellow: "bg-[var(--dd-warning)]",
  green: "bg-[var(--dd-success)]",
  neutral: "bg-[var(--dd-text-muted)]",
};

const HEALTH_TONE: Record<MatterHealthStatus, Tone> = {
  red: "danger",
  yellow: "warning",
  green: "success",
  neutral: "neutral",
};

export function MatterHealthBadge({
  status,
  compact = false,
}: {
  status: MatterHealthStatus;
  compact?: boolean;
}) {
  const label = compact
    ? HEALTH_STATUS_SHORT_LABELS[status]
    : HEALTH_STATUS_LABELS[status];
  return (
    <Badge tone={HEALTH_TONE[status]}>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${HEALTH_DOT_CLASSES[status]}`}
        />
        <span>{label}</span>
      </span>
    </Badge>
  );
}
