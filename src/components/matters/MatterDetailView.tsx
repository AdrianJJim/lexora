"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CalendarPlus,
  Check,
  Clock,
  Eye,
  FileText,
  History,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Upload,
  User,
} from "lucide-react";
import type {
  ActivityType,
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
  MatterStatus,
} from "@/types/database";
import {
  ACTIVITY_TYPE_LABELS,
  formatBytes,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
} from "@/lib/crm/constants";
import {
  ActivityTypeBadge,
  Badge,
  DocumentCategoryBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import {
  DocumentUploadModal,
  type SimpleClientOption,
} from "@/components/documents/DocumentUploadModal";
import { DeadlineFormDrawer } from "@/components/deadlines/DeadlineFormDrawer";
import { MatterAiDraftTab } from "@/components/matters/MatterAiDraftTab";
import {
  addMatterActivityAction,
  deleteMatterAction,
  deleteMatterActivityAction,
  updateMatterStatusAction,
} from "@/app/actions/matters";
import {
  deleteDeadlineAction,
  toggleDeadlineStatusAction,
} from "@/app/actions/deadlines";
import {
  toggleActivityVisibilityAction,
  toggleDeadlineVisibilityAction,
  toggleDocumentShareAction,
} from "@/app/actions/portal";
import { daysUntilDate } from "@/lib/legal/deadlines";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";

interface MatterDetailViewProps {
  matter: Matter;
  client: Client | null;
  clients: SimpleClientOption[];
  activities: MatterActivity[];
  documents: DocumentRecord[];
  deadlines: Deadline[];
}

type TabId = "resumen" | "bitacora" | "documentos" | "plazos" | "borradores";

export function MatterDetailView({
  matter,
  client,
  clients,
  activities,
  documents,
  deadlines,
}: MatterDetailViewProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("resumen");
  const [editOpen, setEditOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [deleteMatterOpen, setDeleteMatterOpen] = useState(false);
  const [deletingMatter, setDeletingMatter] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<DocumentRecord | null>(null);
  const [deletingDocBusy, setDeletingDocBusy] = useState(false);
  const [deadlineDrawerOpen, setDeadlineDrawerOpen] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<Deadline | null>(null);
  const [togglingDeadlineId, setTogglingDeadlineId] = useState<string | null>(null);

  // Estado rápido
  const [statusBusy, setStatusBusy] = useState(false);

  // Nueva actuación en bitácora
  const [activityType, setActivityType] = useState<ActivityType>("actuacion");
  const [activityTitle, setActivityTitle] = useState("");
  const [activityBody, setActivityBody] = useState("");
  const [activityDate, setActivityDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [activityVisibleToClient, setActivityVisibleToClient] = useState(false);
  const [activityBusy, setActivityBusy] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [portalToggleError, setPortalToggleError] = useState<string | null>(
    null
  );
  const [togglingPortalKey, setTogglingPortalKey] = useState<string | null>(
    null
  );

  async function handleStatusChange(nextStatus: MatterStatus) {
    setStatusBusy(true);
    try {
      await updateMatterStatusAction(matter.id, nextStatus);
      router.refresh();
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleAddActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActivityError(null);
    if (activityTitle.trim().length < 2) {
      setActivityError("Introduce un título breve para la actuación.");
      return;
    }

    setActivityBusy(true);
    try {
      const result = await addMatterActivityAction({
        matterId: matter.id,
        activityType,
        title: activityTitle.trim(),
        body: activityBody.trim(),
        occurredAt: activityDate ? `${activityDate}T12:00:00` : undefined,
        visibleToClient: activityVisibleToClient,
      });

      if (!result.ok) {
        setActivityError(result.error ?? "No se pudo anotar la actuación.");
        return;
      }

      setActivityTitle("");
      setActivityBody("");
      setActivityVisibleToClient(false);
      router.refresh();
    } finally {
      setActivityBusy(false);
    }
  }

  async function handleToggleActivityVisibility(item: MatterActivity) {
    setTogglingPortalKey(`act-${item.id}`);
    setPortalToggleError(null);
    try {
      const res = await toggleActivityVisibilityAction(
        item.id,
        !Boolean(item.visible_to_client),
        matter.id
      );
      if (!res.ok) {
        setPortalToggleError(res.error ?? "No se pudo cambiar la visibilidad.");
        return;
      }
      router.refresh();
    } finally {
      setTogglingPortalKey(null);
    }
  }

  async function handleToggleDocVisibility(doc: DocumentRecord) {
    setTogglingPortalKey(`doc-${doc.id}`);
    setPortalToggleError(null);
    try {
      const res = await toggleDocumentShareAction(
        doc.id,
        !Boolean(doc.shared_with_client),
        matter.id,
        matter.client_id
      );
      if (!res.ok) {
        setPortalToggleError(res.error ?? "No se pudo cambiar la visibilidad.");
        return;
      }
      router.refresh();
    } finally {
      setTogglingPortalKey(null);
    }
  }

  async function handleToggleDeadlineVisibility(item: Deadline) {
    setTogglingPortalKey(`dl-${item.id}`);
    setPortalToggleError(null);
    try {
      const res = await toggleDeadlineVisibilityAction(
        item.id,
        !Boolean(item.visible_to_client),
        matter.id
      );
      if (!res.ok) {
        setPortalToggleError(res.error ?? "No se pudo cambiar la visibilidad.");
        return;
      }
      router.refresh();
    } finally {
      setTogglingPortalKey(null);
    }
  }

  async function handleDeleteActivity(activityId: string) {
    await deleteMatterActivityAction(activityId, matter.id);
    router.refresh();
  }

  async function handleConfirmDeleteMatter() {
    setDeletingMatter(true);
    try {
      const result = await deleteMatterAction(matter.id);
      if (result.ok) {
        router.push("/app/expedientes");
        router.refresh();
      }
    } finally {
      setDeletingMatter(false);
    }
  }

  async function handleConfirmDeleteDoc() {
    if (!deletingDoc) return;
    setDeletingDocBusy(true);
    try {
      const res = await fetch(`/api/documents/${deletingDoc.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeletingDoc(null);
        router.refresh();
      }
    } finally {
      setDeletingDocBusy(false);
    }
  }

  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "resumen", label: "Resumen" },
    { id: "bitacora", label: "Bitácora", count: activities.length },
    { id: "documentos", label: "Documentos", count: documents.length },
    { id: "plazos", label: "Plazos y tareas", count: deadlines.length },
    { id: "borradores", label: "Borradores IA" },
  ];

  return (
    <div className="space-y-6">
      {/* Breadcrumb + Cabecera */}
      <div className="space-y-4">
        <Link
          href="/app/expedientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a expedientes</span>
        </Link>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
                {matter.reference_number}
              </span>
              <MatterStatusBadge status={matter.status} />
              <span className="text-xs text-[var(--dd-text-muted)]">
                {JURISDICTION_LABELS[matter.jurisdiction]}
              </span>
            </div>

            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              {matter.title}
            </h1>

            {client && (
              <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--dd-text-secondary)]">
                <Link
                  href={`/app/clientes/${client.id}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
                >
                  <User className="h-4 w-4 text-[var(--dd-primary)]" aria-hidden="true" />
                  <span>{client.full_name}</span>
                </Link>
                {client.phone && (
                  <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                    Tel. {client.phone}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={matter.status}
              disabled={statusBusy}
              onChange={(e) => handleStatusChange(e.target.value as MatterStatus)}
              aria-label="Cambiar estado del expediente"
              className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[38px]"
            >
              {Object.entries(MATTER_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[38px]"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Subir archivo</span>
            </button>

            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[38px]"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteMatterOpen(true)}
              aria-label="Eliminar expediente"
              className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-2 text-[var(--dd-text-muted)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[38px]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Error de visibilidad portal (global a cualquier pestaña) */}
      {portalToggleError && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {portalToggleError}
        </div>
      )}

      {/* Pestañas */}
      <div
        role="tablist"
        aria-label="Secciones del expediente"
        className="flex flex-wrap items-center gap-1 border-b border-[var(--dd-border)]"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
                active
                  ? "border-[var(--dd-primary)] text-[var(--dd-text-primary)]"
                  : "border-transparent text-[var(--dd-text-secondary)] hover:text-[var(--dd-text-primary)]"
              }`}
            >
              <span>{item.label}</span>
              {typeof item.count === "number" && (
                <span className="rounded-[var(--dd-radius-full)] bg-[var(--dd-surface-raised)] px-2 py-0.5 text-xs text-[var(--dd-text-muted)] tabular-nums">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Contenido de pestaña: Resumen */}
      {tab === "resumen" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 lg:col-span-8 space-y-6">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Datos procesales
              </h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2 text-sm">
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Jurisdicción</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {JURISDICTION_LABELS[matter.jurisdiction]}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Órgano judicial</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {matter.court || "No indicado"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Número de autos</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
                    {matter.case_number || "No indicado"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">NIG</dt>
                  <dd className="mt-0.5 font-mono text-xs text-[var(--dd-text-primary)] tabular-nums">
                    {matter.nig || "No indicado"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Fase procesal</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {matter.procedural_phase || "Sin especificar"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Parte contraria</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {matter.opposing_party || "No indicada"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Letrado contrario</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {matter.opposing_counsel || "No indicado"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Procurador</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)]">
                    {matter.procurator || "No indicado"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--dd-text-muted)]">Última actualización</dt>
                  <dd className="mt-0.5 font-medium text-[var(--dd-text-primary)] tabular-nums">
                    {formatDateTime(matter.updated_at)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="border-t border-[var(--dd-border-subtle)] pt-5">
              <h2 className="text-sm font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
                Descripción y antecedentes
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[var(--dd-text-secondary)]">
                {matter.description ||
                  "No hay antecedentes redactados todavía. Pulsa «Editar» para añadir un resumen del encargo."}
              </p>
            </div>
          </div>

          {/* Columna lateral rápida */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Última actuación
                </h3>
                <button
                  type="button"
                  onClick={() => setTab("bitacora")}
                  className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                >
                  Ver bitácora
                </button>
              </div>
              {activities[0] ? (
                <div className="space-y-1.5">
                  <ActivityTypeBadge type={activities[0].activity_type} />
                  <p className="text-sm font-medium text-[var(--dd-text-primary)]">
                    {activities[0].title}
                  </p>
                  {activities[0].body && (
                    <p className="text-xs text-[var(--dd-text-secondary)] line-clamp-3">
                      {activities[0].body}
                    </p>
                  )}
                  <p className="text-[11px] text-[var(--dd-text-muted)] tabular-nums">
                    {formatDateTime(activities[0].occurred_at)}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[var(--dd-text-muted)]">
                  Sin actuaciones anotadas aún.
                </p>
              )}
            </div>

            <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--dd-text-primary)]">
                  Documentos recientes
                </h3>
                <button
                  type="button"
                  onClick={() => setTab("documentos")}
                  className="text-xs font-semibold text-[var(--dd-primary)] hover:underline"
                >
                  Ver todos ({documents.length})
                </button>
              </div>
              {documents.length === 0 ? (
                <p className="text-xs text-[var(--dd-text-muted)]">
                  No hay archivos subidos en este expediente.
                </p>
              ) : (
                <ul className="space-y-2">
                  {documents.slice(0, 4).map((doc) => (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="flex w-full items-center justify-between gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)] px-3 py-2 text-left text-xs hover:border-[var(--dd-primary-border)]"
                      >
                        <span className="truncate font-medium text-[var(--dd-text-primary)]">
                          {doc.name}
                        </span>
                        <Eye className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Contenido de pestaña: Bitácora */}
      {tab === "bitacora" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-5 h-fit space-y-4">
            <div className="flex items-center gap-2">
              <Plus className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Anotar actuación
              </h2>
            </div>

            {activityError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-2.5 text-xs text-[var(--dd-danger)]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{activityError}</span>
              </div>
            )}

            <form onSubmit={handleAddActivity} className="space-y-3" noValidate>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="act-type"
                    className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                  >
                    Tipo
                  </label>
                  <select
                    id="act-type"
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as ActivityType)}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    {Object.entries(ACTIVITY_TYPE_LABELS)
                      .filter(([key]) => key !== "ia")
                      .map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="act-date"
                    className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                  >
                    Fecha
                  </label>
                  <input
                    id="act-date"
                    type="date"
                    value={activityDate}
                    onChange={(e) => setActivityDate(e.target.value)}
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums focus:border-[var(--dd-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="act-title"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Resumen *
                </label>
                <input
                  id="act-title"
                  type="text"
                  required
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder="Resumen de la actuación o llamada"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="act-body"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Detalle
                </label>
                <textarea
                  id="act-body"
                  rows={3}
                  value={activityBody}
                  onChange={(e) => setActivityBody(e.target.value)}
                  placeholder="Detalles adicionales, acuerdos o próximos pasos"
                  className="w-full resize-none rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <label
                htmlFor="act-visible-portal"
                className="inline-flex items-center gap-2 text-xs text-[var(--dd-text-secondary)] cursor-pointer select-none"
              >
                <input
                  id="act-visible-portal"
                  type="checkbox"
                  checked={activityVisibleToClient}
                  onChange={(e) => setActivityVisibleToClient(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--dd-border)] accent-[var(--dd-primary)] cursor-pointer"
                />
                <span>Visible en el portal del cliente</span>
              </label>

              <button
                type="submit"
                disabled={activityBusy}
                aria-busy={activityBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
              >
                {activityBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <span>Añadir a la bitácora</span>
                )}
              </button>
            </form>
          </div>

          <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center gap-2">
              <History className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Historial de actuaciones
              </h2>
            </div>

            {activities.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--dd-text-muted)]">
                Aún no hay actuaciones registradas en este expediente.
              </p>
            ) : (
              <ol className="divide-y divide-[var(--dd-border-subtle)]">
                {activities.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <ActivityTypeBadge type={item.activity_type} />
                        <span className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                          {formatDateTime(item.occurred_at)}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                        {item.title}
                      </p>
                      {item.body && (
                        <p className="whitespace-pre-wrap text-sm text-[var(--dd-text-secondary)]">
                          {item.body}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={togglingPortalKey === `act-${item.id}`}
                        onClick={() => handleToggleActivityVisibility(item)}
                        title={
                          item.visible_to_client
                            ? "Visible para el cliente en su portal (clic para ocultar)"
                            : "Solo interna del despacho (clic para mostrar en el portal)"
                        }
                        className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          item.visible_to_client
                            ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                            : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {item.visible_to_client ? (
                          <>
                            <Eye className="h-3 w-3" />
                            <span>En portal</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" />
                            <span>Interna</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteActivity(item.id)}
                        aria-label="Eliminar entrada de bitácora"
                        className="shrink-0 rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}

      {/* Contenido de pestaña: Documentos */}
      {tab === "documentos" && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Documentos del expediente
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Subir archivo</span>
            </button>
          </div>

          {documents.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Este expediente aún no tiene documentos
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Sube demandas, resoluciones o pruebas para tenerlos siempre a mano.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--dd-border-subtle)]">
              {documents.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[var(--dd-surface-hover)]/50"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="text-sm font-semibold text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
                      >
                        {doc.name}
                      </button>
                      <DocumentCategoryBadge category={doc.category} />
                    </div>
                    <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                      {formatShortDate(doc.created_at)} · {formatBytes(doc.size_bytes)}
                      {doc.extracted_text.length > 0 ? " · Texto indexado" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={togglingPortalKey === `doc-${doc.id}`}
                      onClick={() => handleToggleDocVisibility(doc)}
                      title={
                        doc.shared_with_client
                          ? "Visible en el portal del cliente (clic para pasar a interno)"
                          : "Solo visible para el despacho (clic para compartir en el portal)"
                      }
                      className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-md)] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        doc.shared_with_client
                          ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                          : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                      }`}
                    >
                      {doc.shared_with_client ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>En portal</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          <span>Interno</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingDoc(doc)}
                      className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
                    >
                      <Eye className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                      <span>Abrir</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingDoc(doc)}
                      aria-label={`Eliminar ${doc.name}`}
                      className="rounded-[var(--dd-radius-md)] p-2 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Contenido de pestaña: Plazos y tareas */}
      {tab === "plazos" && (
        <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-5 py-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Plazos y tareas del expediente
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/app/plazos"
                className="rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)]"
              >
                Calculadora LEC
              </Link>
              <button
                type="button"
                onClick={() => {
                  setEditingDeadline(null);
                  setDeadlineDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Añadir plazo / tarea</span>
              </button>
            </div>
          </div>

          {deadlines.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                Este expediente no tiene plazos ni tareas asignados
              </p>
              <p className="text-xs text-[var(--dd-text-secondary)]">
                Añade una tarea rápida aquí o calcula un plazo procesal en la calculadora LEC.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--dd-border-subtle)]">
              {deadlines.map((item) => {
                const isDone = item.status === "completado";
                const delta = daysUntilDate(item.due_date);
                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-5 py-3.5 hover:bg-[var(--dd-surface-hover)]/40"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        disabled={togglingDeadlineId === item.id}
                        onClick={async () => {
                          setTogglingDeadlineId(item.id);
                          try {
                            await toggleDeadlineStatusAction(
                              item.id,
                              isDone ? "pendiente" : "completado",
                              matter.id
                            );
                            router.refresh();
                          } finally {
                            setTogglingDeadlineId(null);
                          }
                        }}
                        aria-label={isDone ? "Reabrir" : "Marcar como cumplido"}
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] border transition-colors ${
                          isDone
                            ? "border-[var(--dd-success)] bg-[var(--dd-success)] text-white"
                            : "border-[var(--dd-border-strong)] bg-[var(--dd-surface-raised)] hover:border-[var(--dd-primary)]"
                        }`}
                      >
                        {isDone && <Check className="h-3.5 w-3.5" />}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p
                            className={`text-sm font-semibold ${
                              isDone
                                ? "line-through text-[var(--dd-text-muted)]"
                                : "text-[var(--dd-text-primary)]"
                            }`}
                          >
                            {item.title}
                          </p>
                          <Badge tone={item.item_type === "plazo" ? "info" : "neutral"}>
                            {item.item_type === "plazo" ? "Plazo" : "Tarea"}
                          </Badge>
                          {!isDone && delta < 0 && <Badge tone="danger">Vencido</Badge>}
                          {!isDone && delta === 0 && <Badge tone="danger">Hoy</Badge>}
                          {!isDone && delta > 0 && delta <= 7 && (
                            <Badge tone="warning">En {delta} d</Badge>
                          )}
                        </div>
                        <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                          Vence: {formatShortDate(item.due_date)}
                          {item.grace_date
                            ? ` · Gracia 15:00: ${formatShortDate(item.grace_date)}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          downloadIcsContent(
                            `lexora-${matter.reference_number.replace("/", "-")}-${item.due_date}`,
                            buildDeadlinesCalendarIcs([
                              {
                                ...item,
                                matter_ref: matter.reference_number,
                                matter_title: matter.title,
                              },
                            ])
                          )
                        }
                        title="Descargar evento para calendario (.ics)"
                        aria-label={`Exportar ${item.title} (.ics)`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-primary)]"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={togglingPortalKey === `dl-${item.id}`}
                        onClick={() => handleToggleDeadlineVisibility(item)}
                        title={
                          item.visible_to_client
                            ? "Visible en el portal del cliente (clic para pasar a interno)"
                            : "Solo interno del despacho (clic para compartir en el portal)"
                        }
                        className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          item.visible_to_client
                            ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                            : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                        }`}
                      >
                        {item.visible_to_client ? (
                          <>
                            <Eye className="h-3 w-3" />
                            <span>En portal</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" />
                            <span>Interno</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeadline(item);
                          setDeadlineDrawerOpen(true);
                        }}
                        aria-label={`Editar ${item.title}`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteDeadlineAction(item.id, matter.id);
                          router.refresh();
                        }}
                        aria-label={`Eliminar ${item.title}`}
                        className="rounded-[var(--dd-radius-sm)] p-1.5 text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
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
      )}

      {/* Contenido de pestaña: Borradores IA */}
      {tab === "borradores" && (
        <MatterAiDraftTab
          matterId={matter.id}
          matterRef={matter.reference_number}
        />
      )}

      <MatterFormDrawer
        open={editOpen}
        matter={matter}
        clients={clients}
        onClose={() => setEditOpen(false)}
        onSaved={() => router.refresh()}
      />

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => router.refresh()}
        clients={clients}
        matters={[
          {
            id: matter.id,
            reference_number: matter.reference_number,
            title: matter.title,
            client_id: matter.client_id,
          },
        ]}
        defaultClientId={matter.client_id}
        defaultMatterId={matter.id}
      />

      <DeadlineFormDrawer
        open={deadlineDrawerOpen}
        deadline={editingDeadline}
        matters={[
          {
            id: matter.id,
            reference_number: matter.reference_number,
            title: matter.title,
            client_id: matter.client_id,
          },
        ]}
        defaultMatterId={matter.id}
        onClose={() => setDeadlineDrawerOpen(false)}
        onSaved={() => router.refresh()}
      />

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
      />

      <ConfirmDialog
        open={deleteMatterOpen}
        title={`¿Eliminar el expediente ${matter.reference_number}?`}
        description="Se eliminará el expediente y su bitácora de actuaciones. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar"
        loading={deletingMatter}
        onConfirm={handleConfirmDeleteMatter}
        onCancel={() => setDeleteMatterOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        title={`¿Eliminar "${deletingDoc?.name ?? "este documento"}"?`}
        description="El archivo se borrará definitivamente del almacenamiento del despacho."
        confirmLabel="Sí, eliminar"
        loading={deletingDocBusy}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => setDeletingDoc(null)}
      />
    </div>
  );
}
