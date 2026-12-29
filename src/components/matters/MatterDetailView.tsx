"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarArrowDown,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileSearch,
  History,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  User,
  UserCheck,
} from "lucide-react";
import type {
  ActivityType,
  Client,
  ClientMessage,
  Contact,
  Deadline,
  DocumentCategory,
  DocumentFolder,
  DocumentRecord,
  DocumentSortOption,
  DocumentTemplate,
  FirmHoliday,
  Matter,
  MatterActivity,
  MatterCustomFieldDefinition,
  MatterFinanceEntry,
  MatterInstance,
  MatterParty,
  MatterStatus,
  MatterTeamNote,
  Priority,
  Profile,
  SignatureRequest,
} from "@/types/database";
import {
  ACTIVITY_TYPE_LABELS,
  DESPACHATOR_ACTIVITY_TYPES,
  formatDateTime,
  formatShortDate,
  JURISDICTION_LABELS,
  MATTER_STATUS_LABELS,
} from "@/lib/crm/constants";
import {
  ActivityTypeBadge,
  Badge,
  MatterHealthBadge,
  MatterStatusBadge,
} from "@/components/ui/StatusBadge";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalTabStrip } from "@/components/ui/HorizontalTabStrip";
import { MatterFormDrawer } from "@/components/matters/MatterFormDrawer";
import { MatterSummaryTab } from "@/components/matters/MatterSummaryTab";
import { MatterHealthPanel } from "@/components/matters/MatterHealthPanel";
import { RequestDocumentModal } from "@/components/matters/RequestDocumentModal";
import { MatterMemoryAndDraftsTab } from "@/components/matters/MatterMemoryAndDraftsTab";
import { MatterBillingTab } from "@/components/matters/MatterBillingTab";
import { MatterMessagesTab } from "@/components/matters/MatterMessagesTab";
import { MatterDocumentsExplorer } from "@/components/documents/MatterDocumentsExplorer";
import { DocumentViewerModal } from "@/components/documents/DocumentViewerModal";
import {
  DocumentUploadModal,
  type SimpleClientOption,
} from "@/components/documents/DocumentUploadModal";
import { DeadlineFormDrawer } from "@/components/deadlines/DeadlineFormDrawer";
import { LecCalculatorCard } from "@/components/deadlines/LecCalculatorCard";
import { MatterLexnetNotificationCard } from "@/components/deadlines/MatterLexnetNotificationCard";
import {
  addMatterActivityAction,
  deleteMatterAction,
  deleteMatterActivityAction,
  restoreMatterAction,
  trashMatterAction,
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
import { evaluateMatterHealth } from "@/lib/legal/matter-health";
import { buildDeadlinesCalendarIcs, downloadIcsContent } from "@/lib/legal/ics";

interface MatterDetailViewProps {
  matter: Matter;
  client: Client | null;
  clients: SimpleClientOption[];
  contacts: Contact[];
  profile: Pick<
    Profile,
    | "full_name"
    | "firm_name"
    | "bar_number"
    | "bar_association"
    | "firm_city"
    | "letterhead_config"
  > | null;
  firmTemplates?: DocumentTemplate[];
  activities: MatterActivity[];
  documents: DocumentRecord[];
  documentFolders?: DocumentFolder[];
  initialTab?: string;
  initialFolderId?: string | null;
  defaultDocSort?: DocumentSortOption;
  autonomousCommunity?: string;
  firmHolidays?: FirmHoliday[];
  deadlines: Deadline[];
  signatureRequests?: SignatureRequest[];
  todayIso?: string;
  parties: MatterParty[];
  instances: MatterInstance[];
  financeEntries: MatterFinanceEntry[];
  teamNotes: MatterTeamNote[];
  messages: ClientMessage[];
  customFieldDefs: MatterCustomFieldDefinition[];
}

type TabId =
  | "resumen"
  | "memoria"
  | "plazos"
  | "actuaciones"
  | "documentos"
  | "facturacion"
  | "mensajes";

const VALID_TABS: TabId[] = [
  "resumen",
  "memoria",
  "plazos",
  "actuaciones",
  "documentos",
  "facturacion",
  "mensajes",
];

export function MatterDetailView({
  matter,
  client,
  clients,
  contacts,
  profile,
  firmTemplates = [],
  activities,
  documents,
  documentFolders = [],
  initialTab,
  initialFolderId = null,
  defaultDocSort = "date_desc",
  autonomousCommunity = "",
  firmHolidays = [],
  deadlines,
  signatureRequests = [],
  todayIso,
  parties,
  instances,
  financeEntries,
  teamNotes,
  messages,
  customFieldDefs,
}: MatterDetailViewProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>(
    initialTab && VALID_TABS.includes(initialTab as TabId)
      ? (initialTab as TabId)
      : "resumen"
  );
  const [editOpen, setEditOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaults, setUploadDefaults] = useState<{
    category: DocumentCategory;
    folder: string;
    folderId: string | null;
  }>({ category: "escrito", folder: "General", folderId: null });
  const [viewingDoc, setViewingDoc] = useState<DocumentRecord | null>(null);
  const [trashMatterOpen, setTrashMatterOpen] = useState(false);
  const [permanentDeleteOpen, setPermanentDeleteOpen] = useState(false);
  const [deletingMatter, setDeletingMatter] = useState(false);
  const [restoringMatter, setRestoringMatter] = useState(false);
  const [deadlineDrawerOpen, setDeadlineDrawerOpen] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<Deadline | null>(null);
  const [deadlinePreset, setDeadlinePreset] = useState<{
    title?: string;
    priority?: Priority;
    dueDate?: string;
    notes?: string;
  } | null>(null);
  const [requestDocOpen, setRequestDocOpen] = useState(false);
  const [healthExpanded, setHealthExpanded] = useState(false);
  const [messageDraft, setMessageDraft] = useState<string | null>(null);
  const [deletingDeadline, setDeletingDeadline] = useState<Deadline | null>(
    null
  );
  const [deletingDeadlineBusy, setDeletingDeadlineBusy] = useState(false);
  const [togglingDeadlineId, setTogglingDeadlineId] = useState<string | null>(
    null
  );

  // Estado rápido
  const [statusBusy, setStatusBusy] = useState(false);

  // Nueva actuación en bitácora (9 tipos + tiempo dedicado + compartir con cliente)
  const [activityType, setActivityType] = useState<ActivityType>("nota");
  const [activityTitle, setActivityTitle] = useState("");
  const [activityBody, setActivityBody] = useState("");
  const [activityDate, setActivityDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [activityMinutes, setActivityMinutes] = useState("");
  const [activityVisibleToClient, setActivityVisibleToClient] = useState(false);
  const [activityBusy, setActivityBusy] = useState(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [portalToggleError, setPortalToggleError] = useState<string | null>(
    null
  );
  const [togglingPortalKey, setTogglingPortalKey] = useState<string | null>(
    null
  );

  const nextDeadline = useMemo(
    () => deadlines.find((d) => d.status === "pendiente") ?? null,
    [deadlines]
  );

  const healthDiagnosis = useMemo(
    () =>
      evaluateMatterHealth({
        matter,
        clientName: client?.full_name ?? "Cliente",
        deadlines,
        activities,
        documents,
        signatureRequests,
        messages: messages.filter((m) => m.matter_id === matter.id),
        options: {
          ownerUserId: matter.user_id,
          todayIso,
          autonomousCommunity,
          firmHolidays,
        },
      }),
    [
      matter,
      client?.full_name,
      deadlines,
      activities,
      documents,
      signatureRequests,
      messages,
      todayIso,
      autonomousCommunity,
      firmHolidays,
    ]
  );

  const additionalClients = useMemo(
    () => parties.filter((p) => p.role === "cliente_adicional"),
    [parties]
  );

  const notificationDocs = useMemo(
    () =>
      documents.filter(
        (d) =>
          d.category === "notificacion_lexnet" || d.category === "resolucion"
      ),
    [documents]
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
        durationMinutes: activityMinutes ? Number(activityMinutes) : null,
        visibleToClient: activityVisibleToClient,
      });

      if (!result.ok) {
        setActivityError(result.error ?? "No se pudo anotar la actuación.");
        return;
      }

      setActivityTitle("");
      setActivityBody("");
      setActivityMinutes("");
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

  async function handleConfirmTrashMatter() {
    setDeletingMatter(true);
    try {
      const result = await trashMatterAction(matter.id);
      if (result.ok) {
        router.push("/app/expedientes");
        router.refresh();
      }
    } finally {
      setDeletingMatter(false);
    }
  }

  async function handleRestoreMatter() {
    setRestoringMatter(true);
    try {
      const res = await restoreMatterAction(matter.id);
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setRestoringMatter(false);
    }
  }

  async function handleConfirmPermanentDelete() {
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

  const tabs: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "resumen", label: "Resumen" },
    { id: "memoria", label: "Memoria y escritos" },
    { id: "plazos", label: "Plazos y agenda", count: deadlines.length },
    { id: "actuaciones", label: "Actuaciones", count: activities.length },
    { id: "documentos", label: "Documentos", count: documents.length },
    {
      id: "facturacion",
      label: "Horas y facturación",
      count: financeEntries.length,
    },
    { id: "mensajes", label: "Mensajes al cliente", count: messages.length },
  ];

  const isTrashed = Boolean(matter.deleted_at);

  return (
    <div className="space-y-6">
      {/* Banner si está en papelera */}
      {isTrashed && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--dd-radius-lg)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-4 py-3 text-sm text-[var(--dd-warning)]"
        >
          <span>
            Este expediente está en la <strong>Papelera (30 días)</strong>.
            Puedes restaurarlo o eliminarlo definitivamente.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={restoringMatter}
              onClick={handleRestoreMatter}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] bg-[var(--dd-success)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restaurar expediente</span>
            </button>
            <button
              type="button"
              onClick={() => setPermanentDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dd-danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Borrar definitivo</span>
            </button>
          </div>
        </div>
      )}

      {/* Breadcrumb + Cabecera completa */}
      <div className="space-y-4">
        <Link
          href="/app/expedientes"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--dd-text-secondary)] hover:text-[var(--dd-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Volver a expedientes</span>
        </Link>

        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
                {matter.reference_number}
              </span>
              <MatterStatusBadge status={matter.status} />
              {healthDiagnosis && (
                <button
                  type="button"
                  onClick={() => {
                    setHealthExpanded((prev) => !prev);
                    setTimeout(() => {
                      document
                        .getElementById("matter-health-diagnosis")
                        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }, 30);
                  }}
                  title="Ver diagnóstico de salud del expediente"
                  className="rounded-[var(--dd-radius-full)] transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dd-primary)]"
                >
                  <MatterHealthBadge status={healthDiagnosis.status} />
                </button>
              )}
              <Badge tone="neutral">
                {JURISDICTION_LABELS[matter.jurisdiction]}
              </Badge>
              {matter.procedural_phase && (
                <Badge tone="info">{matter.procedural_phase}</Badge>
              )}
              {matter.access_level === "reservado" && (
                <Badge tone="warning">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Reservado
                  </span>
                </Badge>
              )}
            </div>

            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[var(--dd-text-primary)]">
              {matter.title}
            </h1>

            {/* Línea de metadatos clave bajo el título: órgano, autos, cliente, responsable y próximo vencimiento */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--dd-text-secondary)]">
              {(matter.court || matter.case_number) && (
                <span className="inline-flex items-center gap-1.5">
                  <Building2
                    className="h-3.5 w-3.5 text-[var(--dd-text-muted)]"
                    aria-hidden="true"
                  />
                  <span>
                    {matter.court || "Órgano sin indicar"}
                    {matter.case_number && (
                      <>
                        {" "}
                        <strong className="ml-1 font-mono text-[var(--dd-text-primary)] tabular-nums">
                          · Autos {matter.case_number}
                        </strong>
                      </>
                    )}
                  </span>
                </span>
              )}

              {client && (
                <Link
                  href={`/app/clientes/${client.id}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--dd-text-primary)] hover:text-[var(--dd-primary)]"
                >
                  <User
                    className="h-3.5 w-3.5 text-[var(--dd-primary)]"
                    aria-hidden="true"
                  />
                  <span>
                    {client.full_name}
                    {additionalClients.length > 0
                      ? ` (+${additionalClients.length})`
                      : ""}
                  </span>
                </Link>
              )}

              {(matter.responsible_name || profile?.full_name) && (
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck
                    className="h-3.5 w-3.5 text-[var(--dd-text-muted)]"
                    aria-hidden="true"
                  />
                  <span>
                    Resp.: {matter.responsible_name || profile?.full_name}
                  </span>
                </span>
              )}

              {nextDeadline && (
                <button
                  type="button"
                  onClick={() => setTab("plazos")}
                  className="inline-flex items-center gap-1.5 rounded-[var(--dd-radius-full)] border border-[var(--dd-warning-border)] bg-[var(--dd-warning-soft)] px-2.5 py-0.5 font-medium text-[var(--dd-warning)] tabular-nums hover:opacity-90"
                >
                  <Clock className="h-3 w-3" />
                  <span>
                    Próx. vencimiento: {formatShortDate(nextDeadline.due_date)} (
                    {nextDeadline.title})
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Controles de cabecera */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center xl:shrink-0 xl:flex-nowrap">
            <select
              value={matter.status}
              disabled={statusBusy}
              onChange={(e) => handleStatusChange(e.target.value as MatterStatus)}
              aria-label="Cambiar estado del expediente"
              className="col-span-2 sm:col-span-1 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-semibold text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none min-h-[42px] sm:min-h-[40px]"
            >
              {Object.entries(MATTER_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setUploadDefaults({
                  category: "escrito",
                  folder: "General",
                  folderId: null,
                });
                setUploadOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-on-primary)] hover:bg-[var(--dd-primary-hover)] min-h-[42px] sm:min-h-[40px]"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Subir archivo</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[42px] sm:min-h-[40px]"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Editar</span>
              </button>

              {!isTrashed && (
                <button
                  type="button"
                  onClick={() => setTrashMatterOpen(true)}
                  aria-label="Enviar expediente a papelera"
                  title="Enviar a papelera (30 días)"
                  className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-2 text-[var(--dd-text-muted)] hover:border-[var(--dd-danger-border)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)] min-h-[42px] min-w-[42px] sm:min-h-[40px] sm:min-w-[40px]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {portalToggleError && (
        <div
          role="alert"
          className="rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-3 text-sm text-[var(--dd-danger)]"
        >
          {portalToggleError}
        </div>
      )}

      {/* Semáforo y diagnóstico de salud del expediente */}
      {healthDiagnosis && (tab === "resumen" || healthExpanded) && (
        <MatterHealthPanel
          diagnosis={healthDiagnosis}
          expanded={healthExpanded}
          onToggleExpanded={() => setHealthExpanded((prev) => !prev)}
          hasDocuments={documents.length > 0}
          hasClient={Boolean(client)}
          onGoToTab={(targetTab) => {
            setHealthExpanded(false);
            setTab(targetTab);
          }}
          onCreateTask={(preset) => {
            setEditingDeadline(null);
            setDeadlinePreset(preset ?? null);
            setDeadlineDrawerOpen(true);
          }}
          onRequestDocument={() => setRequestDocOpen(true)}
          onContactClient={(draft) => {
            if (draft) setMessageDraft(draft);
            setHealthExpanded(false);
            setTab("mensajes");
            setTimeout(() => {
              const el = document.getElementById("matter-msg-body");
              el?.scrollIntoView({ behavior: "smooth", block: "center" });
              el?.focus();
            }, 60);
          }}
          onLogActivity={() => {
            setHealthExpanded(false);
            setTab("actuaciones");
            setTimeout(() => {
              const el = document.getElementById("act-title");
              el?.scrollIntoView({ behavior: "smooth", block: "center" });
              el?.focus();
            }, 60);
          }}
          onConsultDeadline={(deadlineId) => {
            if (deadlineId) {
              const found = deadlines.find((d) => d.id === deadlineId);
              if (found) {
                setEditingDeadline(found);
                setDeadlinePreset(null);
                setDeadlineDrawerOpen(true);
                return;
              }
            }
            setHealthExpanded(false);
            setTab("plazos");
          }}
          onViewDocuments={() => {
            if (documents.length === 1) {
              setViewingDoc(documents[0]);
            } else {
              setHealthExpanded(false);
              setTab("documentos");
            }
          }}
          onCompleteDeadline={async (deadlineId) => {
            await toggleDeadlineStatusAction(deadlineId, "completado", matter.id);
            router.refresh();
          }}
        />
      )}

      {/* Pestañas */}
      <HorizontalTabStrip
        ariaLabel="Secciones del expediente"
        listClassName="gap-1 border-b border-[var(--dd-border)]"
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
              className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors ${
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
      </HorizontalTabStrip>

      {/* 1. RESUMEN */}
      {tab === "resumen" && (
        <MatterSummaryTab
          matter={matter}
          client={client}
          clients={clients}
          contacts={contacts}
          profile={profile}
          parties={parties}
          instances={instances}
          deadlines={deadlines}
          financeEntries={financeEntries}
          teamNotes={teamNotes}
          customFieldDefs={customFieldDefs}
          onEditMatter={() => setEditOpen(true)}
          onGoToTab={setTab}
        />
      )}

      {/* 2. MEMORIA Y ESCRITOS */}
      {tab === "memoria" && (
        <MatterMemoryAndDraftsTab
          matter={matter}
          client={client}
          profile={profile}
          firmTemplates={firmTemplates}
          onOpenDocument={(doc) => setViewingDoc(doc)}
        />
      )}

      {/* 3. PLAZOS Y AGENDA */}
      {tab === "plazos" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Izquierda: Plazos del expediente (pendientes y cumplidos con cómputo) */}
          <div className="min-w-0 lg:col-span-7 space-y-4">
            <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--dd-border-subtle)] px-4 py-4 sm:px-5">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[var(--dd-primary)] shrink-0" />
                  <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                    Plazos del expediente
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingDeadline(null);
                    setDeadlineDrawerOpen(true);
                  }}
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 sm:py-1.5 text-xs font-semibold text-[var(--dd-text-primary)] hover:bg-[var(--dd-surface-hover)] min-h-[40px] sm:min-h-0"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--dd-primary)]" />
                  <span>Añadir tarea / plazo manual</span>
                </button>
              </div>

              {notificationDocs.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] bg-[var(--dd-surface-raised)]/60 px-5 py-2.5 text-xs">
                  <span className="text-[var(--dd-text-secondary)]">
                    Notificaciones subidas en este expediente:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {notificationDocs.slice(0, 3).map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 font-semibold text-[var(--dd-primary-text-on-soft)]"
                      >
                        <FileSearch className="h-3 w-3" />
                        <span className="max-w-[180px] truncate">
                          {doc.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {deadlines.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-[var(--dd-text-primary)]">
                    Este expediente no tiene plazos ni tareas asignados
                  </p>
                  <p className="text-xs text-[var(--dd-text-secondary)]">
                    Sube una notificación de LexNET a la derecha para extraer vencimientos con IA o calcula un plazo nuevo.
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
                        className="flex flex-col gap-3.5 px-4 py-4 sm:px-5 hover:bg-[var(--dd-surface-hover)]/40 xl:flex-row xl:items-start xl:justify-between"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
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
                            aria-label={
                              isDone ? "Reabrir" : "Marcar como cumplido"
                            }
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] border transition-colors ${
                              isDone
                                ? "border-[var(--dd-success)] bg-[var(--dd-success)] text-white"
                                : "border-[var(--dd-border-strong)] bg-[var(--dd-surface-raised)] hover:border-[var(--dd-primary)]"
                            }`}
                          >
                            {isDone && <Check className="h-3.5 w-3.5" />}
                          </button>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={`text-sm font-semibold leading-snug break-words ${
                                  isDone
                                    ? "line-through text-[var(--dd-text-muted)]"
                                    : "text-[var(--dd-text-primary)]"
                                }`}
                              >
                                {item.title}
                              </p>
                              <Badge
                                tone={
                                  item.item_type === "plazo" ? "info" : "neutral"
                                }
                              >
                                {item.item_type === "plazo" ? "Plazo" : "Tarea"}
                              </Badge>
                              {isDone ? (
                                <Badge tone="success">Cumplido</Badge>
                              ) : delta < 0 ? (
                                <Badge tone="danger">
                                  Vencido hace {Math.abs(delta)}{" "}
                                  {Math.abs(delta) === 1 ? "día" : "días"}
                                </Badge>
                              ) : delta === 0 ? (
                                <Badge tone="danger">Vence hoy</Badge>
                              ) : delta <= 7 ? (
                                <Badge tone="warning">
                                  En {delta} {delta === 1 ? "día" : "días"}
                                </Badge>
                              ) : (
                                <Badge tone="neutral">En {delta} días</Badge>
                              )}
                            </div>
                            <p className="text-xs text-[var(--dd-text-muted)] tabular-nums">
                              Vence: {formatShortDate(item.due_date)}
                              {item.grace_date
                                ? ` · Gracia 15:00: ${formatShortDate(
                                    item.grace_date
                                  )}`
                                : ""}
                            </p>
                            {item.calculation_basis && (
                              <p className="text-[11px] text-[var(--dd-text-muted)] leading-relaxed break-words">
                                {item.calculation_basis}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--dd-border-subtle)] pt-3 xl:border-t-0 xl:pt-0 xl:justify-end shrink-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {!isDone && (
                              <button
                                type="button"
                                disabled={togglingDeadlineId === item.id}
                                onClick={async () => {
                                  setTogglingDeadlineId(item.id);
                                  try {
                                    await toggleDeadlineStatusAction(
                                      item.id,
                                      "completado",
                                      matter.id
                                    );
                                    router.refresh();
                                  } finally {
                                    setTogglingDeadlineId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-success)] hover:opacity-90 min-h-[34px]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Cumplido</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={togglingPortalKey === `dl-${item.id}`}
                              onClick={() => handleToggleDeadlineVisibility(item)}
                              title={
                                item.visible_to_client
                                  ? "Visible en el portal del cliente (clic para pasar a interno)"
                                  : "Solo interno del despacho (clic para compartir en el portal)"
                              }
                              className={`inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border px-2.5 py-1.5 text-xs font-medium transition-colors min-h-[34px] ${
                                item.visible_to_client
                                  ? "border-[var(--dd-success-border)] bg-[var(--dd-success-soft)] text-[var(--dd-success)]"
                                  : "border-[var(--dd-border)] bg-[var(--dd-surface-raised)] text-[var(--dd-text-muted)] hover:text-[var(--dd-text-primary)]"
                              }`}
                            >
                              {item.visible_to_client ? (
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
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                downloadIcsContent(
                                  `lexora-${matter.reference_number.replace(
                                    "/",
                                    "-"
                                  )}-${item.due_date}`,
                                  buildDeadlinesCalendarIcs([
                                    {
                                      ...item,
                                      matter_ref: matter.reference_number,
                                      matter_title: matter.title,
                                    },
                                  ])
                                )
                              }
                              title="Descargar archivo de calendario (.ics)"
                              aria-label={`Descargar calendario (.ics) de ${item.title}`}
                              className="inline-flex items-center gap-1 rounded-[var(--dd-radius-sm)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dd-text-secondary)] hover:border-[var(--dd-primary-border)] hover:text-[var(--dd-primary)] min-h-[34px]"
                            >
                              <CalendarArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--dd-primary)]" />
                              <span>.ics</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDeadline(item);
                                setDeadlineDrawerOpen(true);
                              }}
                              aria-label={`Editar ${item.title}`}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-surface-raised)] hover:text-[var(--dd-text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingDeadline(item)}
                              aria-label={`Eliminar ${item.title}`}
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--dd-radius-sm)] text-[var(--dd-text-muted)] hover:bg-[var(--dd-danger-soft)] hover:text-[var(--dd-danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Derecha: Notificación de LexNET + Nuevo plazo calculado */}
          <div className="min-w-0 lg:col-span-5 space-y-5">
            <MatterLexnetNotificationCard
              matterId={matter.id}
              clientId={matter.client_id}
              jurisdiction={matter.jurisdiction}
              autonomousCommunity={autonomousCommunity}
              firmHolidays={firmHolidays}
              onUpdated={() => router.refresh()}
            />

            <LecCalculatorCard
              matters={[
                {
                  id: matter.id,
                  reference_number: matter.reference_number,
                  title: matter.title,
                  client_id: matter.client_id,
                },
              ]}
              defaultMatterId={matter.id}
              defaultJurisdiction={matter.jurisdiction}
              autonomousCommunity={autonomousCommunity}
              firmHolidays={firmHolidays}
              embeddedMatterMode
              onSaved={() => router.refresh()}
            />
          </div>
        </div>
      )}

      {/* 4. ACTUACIONES (Bitácora izquierda + Formulario derecha con 9 tipos y tiempo en minutos) */}
      {tab === "actuaciones" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Izquierda: bitácora más reciente a más antigua */}
          <div className="rounded-[var(--dd-radius-lg)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-5 lg:col-span-7">
            <div className="mb-4 flex items-center gap-2">
              <History className="h-4 w-4 text-[var(--dd-primary)]" />
              <h2 className="text-base font-semibold text-[var(--dd-text-primary)]">
                Bitácora de actuaciones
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
                        {item.duration_minutes && item.duration_minutes > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dd-primary-text-on-soft)] tabular-nums">
                            <Clock className="h-3 w-3" />
                            <span>{item.duration_minutes} min</span>
                          </span>
                        )}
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
                            <span>Visible al cliente</span>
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

          {/* Derecha: formulario Anotar actuación */}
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
                    onChange={(e) =>
                      setActivityType(e.target.value as ActivityType)
                    }
                    className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] focus:border-[var(--dd-primary)] focus:outline-none"
                  >
                    {DESPACHATOR_ACTIVITY_TYPES.map((key) => (
                      <option key={key} value={key}>
                        {ACTIVITY_TYPE_LABELS[key]}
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
                  Título *
                </label>
                <input
                  id="act-title"
                  type="text"
                  required
                  value={activityTitle}
                  onChange={(e) => setActivityTitle(e.target.value)}
                  placeholder="Resumen de la actuación, llamada o resolución"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="act-minutes"
                  className="block text-xs font-medium text-[var(--dd-text-secondary)]"
                >
                  Tiempo dedicado (minutos){" "}
                  <span className="text-[var(--dd-text-muted)]">
                    (opcional · pasa a Horas)
                  </span>
                </label>
                <input
                  id="act-minutes"
                  type="number"
                  min="1"
                  max="14400"
                  value={activityMinutes}
                  onChange={(e) => setActivityMinutes(e.target.value)}
                  placeholder="Ej.: 15"
                  className="w-full rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-3 py-2 text-sm text-[var(--dd-text-primary)] tabular-nums placeholder:text-[var(--dd-text-muted)] focus:border-[var(--dd-primary)] focus:outline-none"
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
                <span>Compartir con el cliente (visible en su portal)</span>
              </label>

              <button
                type="submit"
                disabled={activityBusy || !activityTitle.trim()}
                aria-busy={activityBusy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] bg-[var(--dd-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--dd-text-on-primary)] transition-[background-color,opacity] enabled:hover:bg-[var(--dd-primary-hover)] min-h-[40px]"
              >
                {activityBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Anotando...</span>
                  </>
                ) : (
                  <span>Anotar</span>
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 5. DOCUMENTOS (Explorador de carpetas anidadas + ZIP + drag & drop + búsqueda interna) */}
      {tab === "documentos" && (
        <MatterDocumentsExplorer
          matterId={matter.id}
          matterRef={matter.reference_number}
          documents={documents}
          folders={documentFolders}
          initialFolderId={initialFolderId}
          defaultSort={defaultDocSort}
          onOpenUpload={({ folderId, folderLabel }) => {
            setUploadDefaults({
              category: "escrito",
              folder: folderLabel,
              folderId,
            });
            setUploadOpen(true);
          }}
          onOpenViewer={(doc) => setViewingDoc(doc)}
          onToggleShare={handleToggleDocVisibility}
          togglingPortalKey={togglingPortalKey}
        />
      )}

      {/* 6. HORAS Y FACTURACIÓN */}
      {tab === "facturacion" && (
        <MatterBillingTab
          matter={matter}
          client={client}
          profile={profile}
          entries={financeEntries}
        />
      )}

      {/* 7. MENSAJES AL CLIENTE */}
      {tab === "mensajes" && (
        <MatterMessagesTab
          matter={matter}
          client={client}
          messages={messages}
          draftBody={messageDraft}
          onDraftConsumed={() => setMessageDraft(null)}
        />
      )}

      {/* Modales y drawers */}
      <MatterFormDrawer
        open={editOpen}
        matter={matter}
        clients={clients}
        defaultResponsibleName={profile?.full_name || ""}
        customFieldDefs={customFieldDefs}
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
        defaultCategory={uploadDefaults.category}
        defaultFolder={uploadDefaults.folder}
        defaultFolderId={uploadDefaults.folderId}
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
        defaultType="tarea"
        defaultTitle={deadlinePreset?.title}
        defaultPriority={deadlinePreset?.priority}
        defaultDueDate={deadlinePreset?.dueDate}
        defaultNotes={deadlinePreset?.notes}
        onClose={() => {
          setDeadlineDrawerOpen(false);
          setDeadlinePreset(null);
        }}
        onSaved={() => router.refresh()}
      />

      <RequestDocumentModal
        open={requestDocOpen}
        matter={matter}
        client={client}
        onClose={() => setRequestDocOpen(false)}
        onSaved={() => router.refresh()}
      />

      <DocumentViewerModal
        document={viewingDoc}
        onClose={() => setViewingDoc(null)}
        firmProfile={profile}
      />

      <ConfirmDialog
        open={trashMatterOpen}
        title={`¿Enviar el expediente ${matter.reference_number} a la papelera?`}
        description="El expediente y toda su documentación se moverán a la Papelera. Podrás recuperarlo durante 30 días."
        confirmLabel="Enviar a papelera"
        loading={deletingMatter}
        onConfirm={handleConfirmTrashMatter}
        onCancel={() => setTrashMatterOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deletingDeadline)}
        title={`¿Enviar "${deletingDeadline?.title ?? "este plazo"}" a la papelera?`}
        description="Si ya presentaste el escrito, no lo elimines: márcalo como «Cumplido». Si lo envías a la papelera, podrás recuperarlo durante 30 días desde Plazos."
        confirmLabel="Enviar a la papelera"
        loading={deletingDeadlineBusy}
        onConfirm={async () => {
          if (!deletingDeadline) return;
          setDeletingDeadlineBusy(true);
          try {
            const res = await deleteDeadlineAction(
              deletingDeadline.id,
              matter.id
            );
            if (res.ok) {
              setDeletingDeadline(null);
              router.refresh();
            }
          } finally {
            setDeletingDeadlineBusy(false);
          }
        }}
        onCancel={() => setDeletingDeadline(null)}
      />

      <ConfirmDialog
        open={permanentDeleteOpen}
        title={`¿Eliminar definitivamente ${matter.reference_number}?`}
        description="Se borrará permanentemente el expediente y su bitácora. Esta acción no se puede deshacer."
        confirmLabel="Sí, borrar definitivamente"
        loading={deletingMatter}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={() => setPermanentDeleteOpen(false)}
      />
    </div>
  );
}
