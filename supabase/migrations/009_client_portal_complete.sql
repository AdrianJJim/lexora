-- =============================================================================
-- Lexora — Migración 009: Portal del Cliente completo (inspirado en Despachator)
-- Incluye:
--   1. Extensión de public.clients: portal_email (único por despacho),
--      portal_connector_token y portal_connector_created_at (Conector Claude/ChatGPT).
--   2. Extensión de public.matter_finance_entries: portal_status
--      ('borrador' | 'emitida' | 'cobrada') + RLS de solo lectura al cliente
--      (los borradores NUNCA salen en el portal).
--   3. Tabla public.signature_requests: Documentos para firmar (presupuestos,
--      hojas de encargo, contratos, autorizaciones) con enlace público sin cuenta
--      (/firmar/[token]) y evidencias eIDAS art. 26 (SHA-256, IP, User-Agent, sello).
--   4. Tablas public.portal_ai_conversations y public.portal_ai_messages:
--      Historial privado del Asistente IA del cliente (RLS aislado del despacho).
--   5. RPCs seguras: revoke_own_portal_access(), get_public_signature_request(),
--      sign_signature_request_by_token() y get_portal_connector_snapshot().
-- 100 % idempotente. Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

-- Asegurar función auxiliar is_lawyer_user()
create or replace function public.is_lawyer_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'client'
  );
$$;

grant execute on function public.is_lawyer_user() to authenticated;

-- =============================================================================
-- 1. EXTENSIÓN DE PUBLIC.CLIENTS (correo de portal único por despacho + conector)
-- =============================================================================
alter table public.clients
  add column if not exists portal_email text not null default '',
  add column if not exists portal_connector_token text,
  add column if not exists portal_connector_created_at timestamptz;

-- Cada correo de portal da acceso a un solo cliente dentro del mismo despacho
create unique index if not exists idx_clients_user_portal_email_unique
  on public.clients (user_id, lower(trim(portal_email)))
  where trim(portal_email) <> '' and deleted_at is null;

create unique index if not exists idx_clients_portal_connector_token
  on public.clients (portal_connector_token)
  where portal_connector_token is not null;

-- RPC para que el propio cliente elimine/revoque su acceso al portal desde «Mi cuenta»
create or replace function public.revoke_own_portal_access()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_client_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'No autenticado.');
  end if;

  update public.clients
  set
    portal_enabled = false,
    portal_user_id = null,
    portal_invite_code = null,
    portal_invite_expires_at = null,
    portal_connector_token = null,
    portal_connector_created_at = null
  where portal_user_id = v_uid
  returning id into v_client_id;

  if v_client_id is null then
    return jsonb_build_object('ok', false, 'error', 'No se encontró un acceso de portal activo.');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.revoke_own_portal_access() to authenticated;

-- RPC para que el cliente genere o revoque su token personal del Conector Claude/ChatGPT
create or replace function public.set_own_portal_connector_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_client_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'No autenticado.');
  end if;

  update public.clients
  set
    portal_connector_token = nullif(trim(coalesce(p_token, '')), ''),
    portal_connector_created_at = case
      when nullif(trim(coalesce(p_token, '')), '') is null then null
      else now()
    end
  where portal_user_id = v_uid
    and portal_enabled = true
    and deleted_at is null
  returning id into v_client_id;

  if v_client_id is null then
    return jsonb_build_object('ok', false, 'error', 'No tienes un acceso de portal activo.');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.set_own_portal_connector_token(text) to authenticated;

-- =============================================================================
-- 2. FACTURAS Y PROVISIONES VISIBLES EN EL PORTAL (NUNCA BORRADORES)
-- =============================================================================
alter table public.matter_finance_entries
  add column if not exists portal_status text not null default 'borrador'
    check (portal_status in ('borrador', 'emitida', 'cobrada'));

-- Las provisiones ya existentes pasan a 'emitida' (pendiente/visible) si no estaban marcadas
update public.matter_finance_entries
set portal_status = case
  when billed = true then 'cobrada'
  else 'emitida'
end
where entry_type = 'provision'
  and portal_status = 'borrador';

-- RLS del cliente en matter_finance_entries: solo ve facturas emitidas/cobradas y provisiones
-- Los borradores ('borrador') NUNCA aparecen en el portal
drop policy if exists "matter_finance_entries_portal_select" on public.matter_finance_entries;
create policy "matter_finance_entries_portal_select"
  on public.matter_finance_entries for select to authenticated
  using (
    portal_status in ('emitida', 'cobrada')
    and (entry_type = 'provision' or billed = true)
    and exists (
      select 1
      from public.matters m
      join public.clients c on c.id = m.client_id
      where m.id = matter_finance_entries.matter_id
        and m.deleted_at is null
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

-- =============================================================================
-- 3. SIGNATURE_REQUESTS (Documentos para firmar — Portal + enlace público sin cuenta)
-- =============================================================================
create table if not exists public.signature_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete set null,
  document_id uuid references public.documents (id) on delete set null,
  title text not null,
  doc_type text not null default 'hoja_encargo'
    check (doc_type in ('presupuesto', 'hoja_encargo', 'contrato', 'autorizacion', 'otro')),
  content_text text not null default '',
  amount_eur numeric(14, 2),
  status text not null default 'pendiente'
    check (status in ('pendiente', 'firmado', 'cancelado')),
  public_token text not null unique,
  signer_name text not null default '',
  signer_tax_id text not null default '',
  signer_email text not null default '',
  signature_data_url text not null default '',
  document_sha256 text not null default '',
  signer_ip text not null default '',
  signer_user_agent text not null default '',
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_signature_requests_user
  on public.signature_requests (user_id, created_at desc);

create index if not exists idx_signature_requests_client
  on public.signature_requests (client_id, status, created_at desc);

create index if not exists idx_signature_requests_matter
  on public.signature_requests (matter_id, created_at desc);

drop trigger if exists trg_signature_requests_updated_at on public.signature_requests;
create trigger trg_signature_requests_updated_at
  before update on public.signature_requests
  for each row execute function public.set_updated_at();

alter table public.signature_requests enable row level security;

drop policy if exists "signature_requests_lawyer_all" on public.signature_requests;
create policy "signature_requests_lawyer_all"
  on public.signature_requests for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "signature_requests_portal_select" on public.signature_requests;
create policy "signature_requests_portal_select"
  on public.signature_requests for select to authenticated
  using (
    status in ('pendiente', 'firmado')
    and exists (
      select 1
      from public.clients c
      where c.id = signature_requests.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

grant select, insert, update, delete on public.signature_requests to authenticated;

-- RPC pública para consultar un documento para firmar por enlace sin necesidad de cuenta
create or replace function public.get_public_signature_request(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req record;
  v_firm_name text;
  v_lawyer_name text;
  v_client_name text;
  v_client_tax_id text;
  v_matter_ref text;
  v_matter_title text;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('found', false);
  end if;

  select sr.*
  into v_req
  from public.signature_requests sr
  where sr.public_token = trim(p_token)
  limit 1;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  select
    coalesce(nullif(trim(p.firm_name), ''), 'Despacho Jurídico'),
    coalesce(nullif(trim(p.full_name), ''), 'Tu abogado')
  into v_firm_name, v_lawyer_name
  from public.profiles p
  where p.id = v_req.user_id;

  select c.full_name, c.tax_id
  into v_client_name, v_client_tax_id
  from public.clients c
  where c.id = v_req.client_id;

  if v_req.matter_id is not null then
    select m.reference_number, m.title
    into v_matter_ref, v_matter_title
    from public.matters m
    where m.id = v_req.matter_id;
  end if;

  return jsonb_build_object(
    'found', true,
    'id', v_req.id,
    'title', v_req.title,
    'doc_type', v_req.doc_type,
    'content_text', v_req.content_text,
    'amount_eur', v_req.amount_eur,
    'status', v_req.status,
    'public_token', v_req.public_token,
    'signer_name', v_req.signer_name,
    'signer_tax_id', v_req.signer_tax_id,
    'signature_data_url', v_req.signature_data_url,
    'document_sha256', v_req.document_sha256,
    'signed_at', v_req.signed_at,
    'created_at', v_req.created_at,
    'firm_name', coalesce(v_firm_name, 'Despacho Jurídico'),
    'lawyer_name', coalesce(v_lawyer_name, 'Tu abogado'),
    'client_name', coalesce(v_client_name, ''),
    'client_tax_id', coalesce(v_client_tax_id, ''),
    'matter_ref', coalesce(v_matter_ref, ''),
    'matter_title', coalesce(v_matter_title, '')
  );
end;
$$;

grant execute on function public.get_public_signature_request(text) to anon, authenticated;

-- RPC segura para registrar la firma electrónica avanzada (art. 26 eIDAS)
create or replace function public.sign_signature_request_by_token(
  p_token text,
  p_signer_name text,
  p_signer_tax_id text,
  p_signer_email text,
  p_signature_data_url text,
  p_document_sha256 text,
  p_signer_ip text,
  p_signer_user_agent text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req record;
  v_now timestamptz := now();
begin
  select *
  into v_req
  from public.signature_requests
  where public_token = trim(coalesce(p_token, ''))
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'No se encontró la solicitud de firma.');
  end if;

  if v_req.status = 'firmado' then
    return jsonb_build_object('ok', false, 'error', 'Este documento ya ha sido firmado anteriormente.');
  end if;

  if v_req.status = 'cancelado' then
    return jsonb_build_object('ok', false, 'error', 'Esta solicitud de firma fue cancelada por el despacho.');
  end if;

  update public.signature_requests
  set
    status = 'firmado',
    signer_name = left(trim(coalesce(p_signer_name, '')), 180),
    signer_tax_id = left(upper(trim(coalesce(p_signer_tax_id, ''))), 32),
    signer_email = left(trim(coalesce(p_signer_email, '')), 180),
    signature_data_url = coalesce(p_signature_data_url, ''),
    document_sha256 = left(trim(coalesce(p_document_sha256, '')), 128),
    signer_ip = left(trim(coalesce(p_signer_ip, '')), 100),
    signer_user_agent = left(trim(coalesce(p_signer_user_agent, '')), 400),
    signed_at = v_now
  where id = v_req.id;

  -- Si era una hoja de encargo vinculada a un expediente, actualizar estado a 'firmada'
  if v_req.matter_id is not null and v_req.doc_type = 'hoja_encargo' then
    update public.matters
    set engagement_status = 'firmada'
    where id = v_req.matter_id
      and user_id = v_req.user_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_req.id,
    'signed_at', v_now,
    'document_sha256', left(trim(coalesce(p_document_sha256, '')), 128)
  );
end;
$$;

grant execute on function public.sign_signature_request_by_token(
  text, text, text, text, text, text, text, text
) to anon, authenticated;

-- =============================================================================
-- 4. ASISTENTE IA DEL PORTAL DEL CLIENTE (aislado del asistente del despacho)
-- =============================================================================
create table if not exists public.portal_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  portal_user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  title text not null default 'Nueva consulta',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_portal_ai_conversations_user
  on public.portal_ai_conversations (portal_user_id, updated_at desc);

drop trigger if exists trg_portal_ai_conversations_updated_at on public.portal_ai_conversations;
create trigger trg_portal_ai_conversations_updated_at
  before update on public.portal_ai_conversations
  for each row execute function public.set_updated_at();

alter table public.portal_ai_conversations enable row level security;

drop policy if exists "portal_ai_conversations_own" on public.portal_ai_conversations;
create policy "portal_ai_conversations_own"
  on public.portal_ai_conversations for all to authenticated
  using (
    auth.uid() = portal_user_id
    and exists (
      select 1
      from public.clients c
      where c.id = portal_ai_conversations.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  )
  with check (
    auth.uid() = portal_user_id
    and exists (
      select 1
      from public.clients c
      where c.id = portal_ai_conversations.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

grant select, insert, update, delete on public.portal_ai_conversations to authenticated;

create table if not exists public.portal_ai_messages (
  id uuid primary key default gen_random_uuid(),
  portal_user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.portal_ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  tool_calls jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_portal_ai_messages_conv
  on public.portal_ai_messages (conversation_id, created_at asc);

alter table public.portal_ai_messages enable row level security;

drop policy if exists "portal_ai_messages_own" on public.portal_ai_messages;
create policy "portal_ai_messages_own"
  on public.portal_ai_messages for all to authenticated
  using (auth.uid() = portal_user_id)
  with check (auth.uid() = portal_user_id);

grant select, insert, update, delete on public.portal_ai_messages to authenticated;

-- =============================================================================
-- 5. CONECTOR CLAUDE / CHATGPT DEL CLIENTE (solo lectura de datos visibles)
-- =============================================================================
create or replace function public.get_portal_connector_snapshot(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client record;
  v_firm_name text;
  v_lawyer_name text;
  v_matters jsonb;
  v_activities jsonb;
  v_deadlines jsonb;
  v_documents jsonb;
  v_finances jsonb;
  v_signatures jsonb;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('ok', false);
  end if;

  select c.*
  into v_client
  from public.clients c
  where c.portal_connector_token = trim(p_token)
    and c.portal_enabled = true
    and c.deleted_at is null
  limit 1;

  if not found then
    return jsonb_build_object('ok', false);
  end if;

  select
    coalesce(nullif(trim(p.firm_name), ''), 'Despacho Jurídico'),
    coalesce(nullif(trim(p.full_name), ''), 'Tu abogado')
  into v_firm_name, v_lawyer_name
  from public.profiles p
  where p.id = v_client.user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'reference_number', m.reference_number,
    'title', m.title,
    'jurisdiction', m.jurisdiction,
    'status', m.status,
    'court', m.court,
    'case_number', m.case_number,
    'procedural_phase', m.procedural_phase,
    'responsible_name', coalesce(nullif(trim(m.responsible_name), ''), v_lawyer_name),
    'description', m.description,
    'updated_at', m.updated_at
  ) order by m.updated_at desc), '[]'::jsonb)
  into v_matters
  from public.matters m
  where m.client_id = v_client.id
    and m.deleted_at is null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'matter_id', a.matter_id,
    'activity_type', a.activity_type,
    'title', a.title,
    'body', a.body,
    'occurred_at', a.occurred_at
  ) order by a.occurred_at desc), '[]'::jsonb)
  into v_activities
  from public.matter_activities a
  join public.matters m on m.id = a.matter_id
  where m.client_id = v_client.id
    and m.deleted_at is null
    and a.visible_to_client = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'matter_id', d.matter_id,
    'title', d.title,
    'item_type', d.item_type,
    'due_date', d.due_date,
    'status', d.status,
    'notes', d.notes
  ) order by d.due_date asc), '[]'::jsonb)
  into v_deadlines
  from public.deadlines d
  join public.matters m on m.id = d.matter_id
  where m.client_id = v_client.id
    and m.deleted_at is null
    and d.visible_to_client = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', doc.id,
    'matter_id', doc.matter_id,
    'name', doc.name,
    'category', doc.category,
    'created_at', doc.created_at,
    'excerpt', left(coalesce(doc.extracted_text, ''), 1200)
  ) order by doc.created_at desc), '[]'::jsonb)
  into v_documents
  from public.documents doc
  left join public.matters m on m.id = doc.matter_id
  where doc.shared_with_client = true
    and doc.deleted_at is null
    and (
      doc.client_id = v_client.id
      or (m.client_id = v_client.id and m.deleted_at is null)
    );

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id,
    'matter_id', f.matter_id,
    'entry_type', f.entry_type,
    'concept', f.concept,
    'entry_date', f.entry_date,
    'minutes', f.minutes,
    'hourly_rate', f.hourly_rate,
    'amount', f.amount,
    'invoice_ref', f.invoice_ref,
    'portal_status', f.portal_status
  ) order by f.entry_date desc), '[]'::jsonb)
  into v_finances
  from public.matter_finance_entries f
  join public.matters m on m.id = f.matter_id
  where m.client_id = v_client.id
    and m.deleted_at is null
    and f.portal_status in ('emitida', 'cobrada')
    and (f.entry_type = 'provision' or f.billed = true);

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sr.id,
    'matter_id', sr.matter_id,
    'title', sr.title,
    'doc_type', sr.doc_type,
    'amount_eur', sr.amount_eur,
    'status', sr.status,
    'signed_at', sr.signed_at,
    'created_at', sr.created_at
  ) order by sr.created_at desc), '[]'::jsonb)
  into v_signatures
  from public.signature_requests sr
  where sr.client_id = v_client.id
    and sr.status in ('pendiente', 'firmado');

  return jsonb_build_object(
    'ok', true,
    'generated_at', now(),
    'notice', 'Datos de solo lectura visibles en el Portal del Cliente. La IA puede equivocarse: revisa plazos y datos antes de actuar.',
    'firm_name', v_firm_name,
    'lawyer_name', v_lawyer_name,
    'client', jsonb_build_object(
      'full_name', v_client.full_name,
      'rgpd_consent', v_client.rgpd_consent
    ),
    'matters', v_matters,
    'activities', v_activities,
    'deadlines', v_deadlines,
    'documents', v_documents,
    'finances', v_finances,
    'signatures', v_signatures
  );
end;
$$;

grant execute on function public.get_portal_connector_snapshot(text) to anon, authenticated;
