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
  | "actuacion"
  | "llamada"
  | "escrito"
  | "notificacion"
  | "ia";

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

export interface Profile {
  id: string;
  role?: UserRole;
  first_name: string;
  last_name: string;
  full_name: string;
  firm_name: string;
  bar_number: string;
  avatar_url: string;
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
  portal_invite_code?: string | null;
  portal_invite_expires_at?: string | null;
  portal_enabled?: boolean;
  portal_activated_at?: string | null;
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
  created_by_ai: boolean;
  visible_to_client?: boolean;
  occurred_at: string;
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
  created_at: string;
  updated_at: string;
}
