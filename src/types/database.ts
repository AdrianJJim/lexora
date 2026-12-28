export type ClientType = "individual" | "company";
export type ClientStatus = "active" | "potential" | "inactive";

export type Jurisdiction =
  | "civil"
  | "mercantil"
  | "familia"
  | "penal"
  | "social"
  | "contencioso"
  | "administrativa"
  | "extrajudicial";

export type MatterStatus =
  | "abierto"
  | "en_tramite"
  | "suspendido"
  | "cerrado"
  | "archivado";

export type ActivityType =
  | "nota"
  | "escrito"
  | "notificacion"
  | "resolucion"
  | "llamada"
  | "email"
  | "reunion"
  | "vista"
  | "otro"
  | "actuacion"
  | "ia";

export type MatterFeeType =
  | "fijo"
  | "horas"
  | "cuota_litis"
  | "mixto"
  | "iguala";

export type EngagementStatus =
  | "pendiente"
  | "enviada"
  | "firmada"
  | "no_aplica";

export type MatterAccessLevel = "despacho" | "reservado";

export type MatterPartyRole =
  | "cliente_adicional"
  | "parte_contraria"
  | "abogado_contrario"
  | "procurador"
  | "perito"
  | "notario"
  | "juzgado"
  | "otro";

export type MatterInstanceStage =
  | "primera_instancia"
  | "apelacion"
  | "casacion"
  | "ejecucion"
  | "recurso_suplicacion"
  | "via_administrativa"
  | "otra";

export type MatterFinanceEntryType = "tiempo" | "gasto" | "provision";
export type FinancePortalStatus = "borrador" | "emitida" | "cobrada";

export type SignatureDocType =
  | "presupuesto"
  | "hoja_encargo"
  | "contrato"
  | "autorizacion"
  | "otro";

export type SignatureStatus = "pendiente" | "firmado" | "cancelado";

export type DocumentCategory =
  | "escrito"
  | "resolucion"
  | "notificacion_lexnet"
  | "prueba"
  | "contrato"
  | "hoja_encargo"
  | "otro";

export type DeadlineType = "plazo" | "tarea";
export type Priority = "baja" | "media" | "alta" | "urgente";
export type DeadlineStatus = "pendiente" | "completado";

export type UserRole = "lawyer" | "client";

export type ContactType =
  | "procurador"
  | "perito"
  | "abogado_contrario"
  | "parte_contraria"
  | "juzgado"
  | "notario"
  | "otro";

export type MessageChannel = "portal" | "email" | "whatsapp" | "nota";
export type MessageSenderRole = "lawyer" | "client";
export type CustomFieldType =
  | "text"
  | "number"
  | "date"
  | "select"
  | "boolean";

export type FolderStructureMode = "numbered" | "custom";
export type DocumentSortOption = "date_desc" | "date_asc" | "name_asc";

export type TemplateType =
  | "escrito_tramite"
  | "demanda_contestacion"
  | "recurso"
  | "contrato"
  | "carta_burofax"
  | "hoja_encargo"
  | "otro";

export type TemplateSourceKind = "text" | "docx";

export type LetterheadLogoPosition = "left" | "center" | "right";
export type LetterheadFontFamily =
  | "Georgia"
  | "Times New Roman"
  | "Calibri"
  | "Arial"
  | "Garamond";

export interface LetterheadConfig {
  logo_url: string;
  secondary_logo_url: string;
  logo_position: LetterheadLogoPosition;
  logo_width_px: number;
  header_text: string;
  footer_text: string;
  show_page_numbers: boolean;
  font_family: LetterheadFontFamily;
  font_size_pt: number;
  line_spacing: number;
}

export interface DocumentTemplate {
  id: string;
  user_id: string;
  name: string;
  template_type: TemplateType;
  jurisdiction: Jurisdiction | "";
  description: string;
  source_kind: TemplateSourceKind;
  content: string;
  storage_path: string;
  original_filename: string;
  size_bytes: number;
  variables: string[];
  base_common_key: string;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export type HolidayScope = "local" | "autonomico";

export interface FirmHoliday {
  id: string;
  user_id: string;
  holiday_date: string; // YYYY-MM-DD
  name: string;
  scope: HolidayScope;
  created_at: string;
}

export interface DeadlineReminderConfig {
  morning_digest_enabled: boolean;
  morning_digest_time: string; // HH:MM
  seven_day_alert_enabled: boolean;
  overdue_alert_enabled: boolean;
}

export interface Profile {
  id: string;
  role?: UserRole;
  first_name: string;
  last_name: string;
  full_name: string;
  firm_name: string;
  bar_number: string;
  bar_association?: string;
  firm_city?: string;
  autonomous_community?: string;
  deadline_reminder_config?: Partial<DeadlineReminderConfig> | null;
  avatar_url: string;
  folder_mode?: FolderStructureMode;
  default_doc_sort?: DocumentSortOption;
  letterhead_config?: Partial<LetterheadConfig> | null;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  user_id: string;
  full_name: string;
  client_type: ClientType;
  tax_id: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  status: ClientStatus;
  rgpd_consent: boolean;
  notes: string;
  portal_user_id?: string | null;
  portal_email?: string;
  portal_invite_code?: string | null;
  portal_invite_expires_at?: string | null;
  portal_enabled?: boolean;
  portal_activated_at?: string | null;
  portal_connector_token?: string | null;
  portal_connector_created_at?: string | null;
  referral_source?: string;
  tags?: string[];
  custom_fields?: Record<string, string | number | boolean | null>;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Contact {
  id: string;
  user_id: string;
  contact_type: ContactType;
  full_name: string;
  organization: string;
  bar_number: string;
  tax_id: string;
  email: string;
  phone: string;
  city: string;
  notes: string;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClientMessage {
  id: string;
  user_id: string;
  client_id: string;
  matter_id: string | null;
  sender_role: MessageSenderRole;
  channel: MessageChannel;
  body: string;
  read_by_lawyer: boolean;
  read_by_client: boolean;
  created_at: string;
}

export interface ClientCustomFieldDefinition {
  id: string;
  user_id: string;
  field_key: string;
  label: string;
  field_type: CustomFieldType;
  options: string[];
  position: number;
  created_at: string;
}

export interface ClientSavedFilter {
  id: string;
  user_id: string;
  name: string;
  filter_payload: {
    tab?: "clients" | "potential";
    query?: string;
    statusFilter?: string;
    typeFilter?: string;
    rgpdFilter?: string;
    tagFilter?: string;
    customFieldKey?: string;
    customFieldValue?: string;
  };
  created_at: string;
}

export interface MatterAccessLogEntry {
  actor: string;
  opened_at: string;
}

export interface Matter {
  id: string;
  user_id: string;
  client_id: string;
  reference_number: string;
  title: string;
  jurisdiction: Jurisdiction;
  status: MatterStatus;
  court: string;
  case_number: string;
  nig: string;
  opposing_party: string;
  opposing_counsel: string;
  procurator: string;
  procedural_phase: string;
  description: string;
  subject_area?: string;
  procedure_type?: string;
  client_position?: string;
  claim_amount?: number | null;
  opened_at?: string;
  fee_type?: MatterFeeType;
  fee_amount?: number | null;
  budgeted_hours?: number | null;
  engagement_status?: EngagementStatus;
  responsible_name?: string;
  access_level?: MatterAccessLevel;
  authorized_members?: string[];
  access_log?: MatterAccessLogEntry[];
  ai_facts?: string;
  ai_strategy?: string;
  ai_instructions?: string;
  custom_fields?: Record<string, string | number | boolean | null>;
  dismissed_duplicate_ids?: string[];
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MatterActivity {
  id: string;
  user_id: string;
  matter_id: string;
  activity_type: ActivityType;
  title: string;
  body: string;
  duration_minutes?: number | null;
  created_by_ai: boolean;
  visible_to_client?: boolean;
  occurred_at: string;
  created_at: string;
}

export interface MatterParty {
  id: string;
  user_id: string;
  matter_id: string;
  role: MatterPartyRole;
  full_name: string;
  contact_id: string | null;
  additional_client_id: string | null;
  external_reference: string;
  notes: string;
  created_at: string;
}

export interface MatterInstance {
  id: string;
  user_id: string;
  matter_id: string;
  stage_type: MatterInstanceStage;
  court: string;
  case_number: string;
  is_current: boolean;
  started_at: string;
  ended_at: string | null;
  outcome: string;
  costs_ruling: string;
  is_final: boolean;
  notes: string;
  created_at: string;
}

export interface MatterFinanceEntry {
  id: string;
  user_id: string;
  matter_id: string;
  activity_id: string | null;
  entry_type: MatterFinanceEntryType;
  concept: string;
  entry_date: string;
  minutes: number;
  hourly_rate: number;
  amount: number;
  billable: boolean;
  billed: boolean;
  invoice_ref: string;
  portal_status?: FinancePortalStatus;
  created_at: string;
}

export interface SignatureRequest {
  id: string;
  user_id: string;
  client_id: string;
  matter_id: string | null;
  document_id: string | null;
  title: string;
  doc_type: SignatureDocType;
  content_text: string;
  amount_eur: number | null;
  status: SignatureStatus;
  public_token: string;
  signer_name: string;
  signer_tax_id: string;
  signer_email: string;
  signature_data_url: string;
  document_sha256: string;
  signer_ip: string;
  signer_user_agent: string;
  signed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PortalAiConversation {
  id: string;
  portal_user_id: string;
  client_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface PortalAiMessage {
  id: string;
  portal_user_id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  tool_calls: unknown;
  created_at: string;
}

export interface MatterTeamNote {
  id: string;
  user_id: string;
  matter_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface MatterCustomFieldDefinition {
  id: string;
  user_id: string;
  field_key: string;
  label: string;
  field_type: CustomFieldType;
  options: string[];
  position: number;
  created_at: string;
}

export interface DocumentAiAnalysis {
  summary: string;
  document_type?: string;
  parties?: string[];
  key_dates?: Array<{ label: string; date: string }>;
  suggested_deadlines?: Array<{
    title: string;
    days?: number;
    unit?: "habiles" | "naturales" | "meses";
    due_date?: string;
    notes?: string;
  }>;
  privacy_report?: {
    protected_count: number;
    mode: "pseudonymized" | "visual_direct" | "unprotected";
    summary: string;
  };
  analyzed_at: string;
}

export interface DocumentFolder {
  id: string;
  user_id: string;
  matter_id: string;
  parent_id: string | null;
  name: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentRecord {
  id: string;
  user_id: string;
  client_id: string | null;
  matter_id: string | null;
  name: string;
  category: DocumentCategory;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  extracted_text: string;
  ai_analysis: DocumentAiAnalysis | null;
  folder?: string;
  folder_id?: string | null;
  content_hash?: string;
  is_duplicate?: boolean;
  deleted_at?: string | null;
  original_modified_at?: string | null;
  shared_with_client?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Deadline {
  id: string;
  user_id: string;
  matter_id: string | null;
  title: string;
  item_type: DeadlineType;
  due_date: string;
  grace_date: string | null;
  jurisdiction: string;
  calculation_basis: string;
  priority: Priority;
  status: DeadlineStatus;
  completed_at: string | null;
  notes: string;
  created_by_ai: boolean;
  visible_to_client?: boolean;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type DocumentReviewType =
  | "completa"
  | "datos_coherencia"
  | "redaccion_ortografia"
  | "anexos_documentacion";

export type DocumentReviewSeverity = "critico" | "advertencia" | "info";

export type DocumentReviewCategory =
  | "datos_identificativos"
  | "coherencia_contenido"
  | "cronologia_fechas"
  | "cantidades_economicas"
  | "anexos_documentacion"
  | "redaccion_ortografia"
  | "referencias_juridicas";

export type DocumentReviewIssueStatus =
  | "pendiente"
  | "revisada"
  | "resuelta"
  | "descartada";

export type DocumentReviewOverallStatus =
  | "sin_incidencias"
  | "listo_con_reservas"
  | "requiere_revision"
  | "critico"
  | "error";

export interface DocumentReviewIssue {
  id: string;
  severity: DocumentReviewSeverity;
  category: DocumentReviewCategory;
  title: string;
  description: string;
  excerpt: string;
  page: number;
  location_hint: string;
  detection_reason: string;
  source_reference: string | null;
  suggested_fix: string;
  status: DocumentReviewIssueStatus;
  proposed_correction?: string | null;
  accepted_correction?: string | null;
  engine: "determinista" | "ia" | "mixto";
  legal_verification_pending?: boolean;
}

export interface DocumentReviewStats {
  total: number;
  critical: number;
  warning: number;
  info: number;
  pending: number;
  reviewed: number;
  resolved: number;
  dismissed: number;
}

export interface DocumentReviewRecord {
  id: string;
  user_id: string;
  document_id: string;
  matter_id: string | null;
  document_name: string;
  document_version_hash: string;
  review_type: DocumentReviewType;
  status: "completed" | "failed";
  overall_status: DocumentReviewOverallStatus;
  context_used: boolean;
  source_document_ids: string[];
  page_count: number;
  ocr_used: boolean;
  privacy_mode: string;
  privacy_summary: string;
  model_used: string;
  summary: string;
  stats: DocumentReviewStats;
  issues: DocumentReviewIssue[];
  error_message: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}
