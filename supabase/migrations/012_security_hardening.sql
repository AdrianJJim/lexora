-- =============================================================================
-- Lexora — Migración 012: Endurecimiento integral de seguridad (RLS + RPCs)
-- Corrige:
--   1. Escalada de privilegios client -> lawyer en public.profiles (trigger +
--      política RLS WITH CHECK que impide alterar profiles.role vía PostgREST).
--   2. Exposición de registros en papelera (deleted_at) en RLS del Portal del
--      Cliente (deadlines, matter_activities y bucket Storage 'documents').
--   3. Validación de pertenencia de matter_id en client_messages_portal_insert
--      y de conversation_id/portal_enabled en portal_ai_messages_own.
--   4. Defensa en profundidad (public.is_lawyer_user()) en UPDATE/DELETE de
--      tablas principales del despacho.
--   5. Validación criptográfica y de integridad en SQL para
--      sign_signature_request_by_token (SHA-256 calculado en servidor PostgreSQL
--      + validación estricta de data:image/png;base64 y tamaño) y entropía mínima
--      en set_own_portal_connector_token.
-- 100 % idempotente. Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

create extension if not exists pgcrypto;

-- Garantizar columnas base necesarias para que esta migración sea 100 % autónoma e idempotente
-- incluso si alguna migración intermedia (p. ej. 010_plazos_complete.sql) aún no se ha aplicado.
alter table public.clients
  add column if not exists deleted_at timestamptz,
  add column if not exists portal_connector_token text,
  add column if not exists portal_connector_created_at timestamptz;

alter table public.matters
  add column if not exists deleted_at timestamptz;

alter table public.documents
  add column if not exists deleted_at timestamptz;

alter table public.deadlines
  add column if not exists deleted_at timestamptz;

create index if not exists idx_deadlines_user_deleted
  on public.deadlines (user_id, deleted_at, due_date asc);

-- Asegurar helper is_lawyer_user()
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
-- 1. PROTECCIÓN ESTRICTA DE public.profiles.role (ANTI-ESCALADA DE PRIVILEGIOS)
-- =============================================================================
create or replace function public.profiles_protect_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.role is distinct from old.role then
    if auth.uid() is not null
       and current_setting('lexora.allow_role_change', true) is distinct from '1' then
      raise exception 'No está permitido modificar el rol del perfil directamente.'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null
       and current_setting('lexora.allow_role_change', true) is distinct from '1' then
      if exists (
        select 1
        from public.clients c
        where c.portal_user_id = auth.uid()
      ) then
        new.role := 'client';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_role on public.profiles;
create trigger trg_profiles_protect_role
  before insert or update on public.profiles
  for each row execute function public.profiles_protect_role();

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

-- Actualizar RPCs autorizadas para marcar el flag transaccional antes de cambiar role
create or replace function public.redeem_portal_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text;
  v_client record;
  v_firm_name text;
  v_user_email text;
  v_has_lawyer_data boolean;
  v_existing_client_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  select (
    exists (select 1 from public.clients where user_id = v_uid)
    or exists (select 1 from public.matters where user_id = v_uid)
    or exists (select 1 from public.documents where user_id = v_uid)
    or exists (select 1 from public.deadlines where user_id = v_uid)
  ) into v_has_lawyer_data;

  if v_has_lawyer_data then
    return jsonb_build_object('ok', false, 'reason', 'lawyer_account');
  end if;

  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if length(v_norm) < 6 then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  select id into v_existing_client_id
  from public.clients
  where portal_user_id = v_uid
  limit 1;

  select
    c.id,
    c.user_id,
    c.portal_user_id,
    c.portal_enabled,
    c.portal_invite_expires_at
  into v_client
  from public.clients c
  where upper(regexp_replace(coalesce(c.portal_invite_code, ''), '[^A-Za-z0-9]', '', 'g')) = v_norm
    and c.deleted_at is null
  limit 1
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if v_client.portal_user_id is not null and v_client.portal_user_id <> v_uid then
    return jsonb_build_object('ok', false, 'reason', 'already_used');
  end if;

  if v_existing_client_id is not null and v_existing_client_id <> v_client.id then
    return jsonb_build_object('ok', false, 'reason', 'already_linked_other');
  end if;

  if not v_client.portal_enabled then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;

  if v_client.portal_invite_expires_at is not null and v_client.portal_invite_expires_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;

  select p.firm_name into v_firm_name
  from public.profiles p
  where p.id = v_client.user_id;

  select email into v_user_email
  from auth.users
  where id = v_uid;

  perform set_config('lexora.allow_role_change', '1', true);

  update public.profiles
  set
    role = 'client',
    firm_name = coalesce(nullif(trim(v_firm_name), ''), public.profiles.firm_name)
  where id = v_uid;

  update public.clients
  set
    portal_user_id = v_uid,
    portal_activated_at = coalesce(portal_activated_at, now()),
    email = case
      when public.clients.email = '' and coalesce(v_user_email, '') <> '' then v_user_email
      else public.clients.email
    end
  where id = v_client.id;

  return jsonb_build_object(
    'ok', true,
    'firm_name', coalesce(nullif(trim(v_firm_name), ''), 'Despacho Jurídico')
  );
end;
$$;

grant execute on function public.redeem_portal_invite_code(text) to authenticated;

create or replace function public.ensure_pending_client_role()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_has_lawyer_data boolean;
  v_has_linked_client boolean;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  select role into v_role
  from public.profiles
  where id = v_uid;

  if v_role = 'client' then
    return jsonb_build_object('ok', true, 'linked', exists (
      select 1 from public.clients
      where portal_user_id = v_uid and portal_enabled = true and deleted_at is null
    ));
  end if;

  select (
    exists (select 1 from public.clients where user_id = v_uid)
    or exists (select 1 from public.matters where user_id = v_uid)
    or exists (select 1 from public.documents where user_id = v_uid)
    or exists (select 1 from public.deadlines where user_id = v_uid)
  ) into v_has_lawyer_data;

  if v_has_lawyer_data then
    return jsonb_build_object('ok', false, 'reason', 'lawyer_account');
  end if;

  perform set_config('lexora.allow_role_change', '1', true);

  update public.profiles
  set role = 'client'
  where id = v_uid;

  select exists (
    select 1 from public.clients
    where portal_user_id = v_uid and portal_enabled = true and deleted_at is null
  ) into v_has_linked_client;

  return jsonb_build_object('ok', true, 'linked', v_has_linked_client);
end;
$$;

grant execute on function public.ensure_pending_client_role() to authenticated;

-- =============================================================================
-- 2. DEFENSA EN PROFUNDIDAD: EXIGIR is_lawyer_user() EN UPDATE/DELETE DEL DESPACHO
-- =============================================================================
drop policy if exists "clients_update_own" on public.clients;
create policy "clients_update_own"
  on public.clients for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "clients_delete_own" on public.clients;
create policy "clients_delete_own"
  on public.clients for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "matters_update_own" on public.matters;
create policy "matters_update_own"
  on public.matters for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "matters_delete_own" on public.matters;
create policy "matters_delete_own"
  on public.matters for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "activities_update_own" on public.matter_activities;
create policy "activities_update_own"
  on public.matter_activities for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "activities_delete_own" on public.matter_activities;
create policy "activities_delete_own"
  on public.matter_activities for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "documents_update_own" on public.documents;
create policy "documents_update_own"
  on public.documents for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "documents_delete_own" on public.documents;
create policy "documents_delete_own"
  on public.documents for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "deadlines_update_own" on public.deadlines;
create policy "deadlines_update_own"
  on public.deadlines for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "deadlines_delete_own" on public.deadlines;
create policy "deadlines_delete_own"
  on public.deadlines for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_conversations_update_own" on public.ai_conversations;
create policy "ai_conversations_update_own"
  on public.ai_conversations for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_conversations_delete_own" on public.ai_conversations;
create policy "ai_conversations_delete_own"
  on public.ai_conversations for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_messages_update_own" on public.ai_messages;
create policy "ai_messages_update_own"
  on public.ai_messages for update to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_messages_delete_own" on public.ai_messages;
create policy "ai_messages_delete_own"
  on public.ai_messages for delete to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user());

-- =============================================================================
-- 3. EXCLUIR ELEMENTOS EN PAPELERA (deleted_at) EN RLS DEL PORTAL Y STORAGE
-- =============================================================================
drop policy if exists "activities_select_portal" on public.matter_activities;
create policy "activities_select_portal"
  on public.matter_activities for select to authenticated
  using (
    visible_to_client = true
    and exists (
      select 1
      from public.matters m
      join public.clients c on c.id = m.client_id
      where m.id = matter_activities.matter_id
        and m.deleted_at is null
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

drop policy if exists "deadlines_select_portal" on public.deadlines;
create policy "deadlines_select_portal"
  on public.deadlines for select to authenticated
  using (
    visible_to_client = true
    and deleted_at is null
    and exists (
      select 1
      from public.matters m
      join public.clients c on c.id = m.client_id
      where m.id = deadlines.matter_id
        and m.deleted_at is null
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

do $$
begin
  drop policy if exists "storage_documents_select_own" on storage.objects;
  create policy "storage_documents_select_own"
    on storage.objects for select
    to authenticated
    using (
      bucket_id = 'documents'
      and (
        (storage.foldername(storage.objects.name))[1] = auth.uid()::text
        or exists (
          select 1
          from public.documents d
          left join public.clients c1 on c1.id = d.client_id
          left join public.matters m on m.id = d.matter_id
          left join public.clients c2 on c2.id = m.client_id
          where d.storage_path = storage.objects.name
            and d.shared_with_client = true
            and d.deleted_at is null
            and (
              (
                c1.portal_user_id = auth.uid()
                and c1.portal_enabled = true
                and c1.deleted_at is null
              )
              or (
                m.deleted_at is null
                and c2.portal_user_id = auth.uid()
                and c2.portal_enabled = true
                and c2.deleted_at is null
              )
            )
        )
      )
    );
exception
  when insufficient_privilege then
    raise notice 'Storage portal select policy omitted due to insufficient_privilege; configure it in Supabase Storage UI.';
end;
$$;

-- =============================================================================
-- 4. AISLAMIENTO ESTRICTO DE matter_id EN MENSAJES Y CONVERSACIONES DEL PORTAL
-- =============================================================================
drop policy if exists "client_messages_portal_insert" on public.client_messages;
create policy "client_messages_portal_insert"
  on public.client_messages for insert to authenticated
  with check (
    sender_role = 'client'
    and channel = 'portal'
    and exists (
      select 1
      from public.clients c
      where c.id = client_messages.client_id
        and c.user_id = client_messages.user_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
    and (
      client_messages.matter_id is null
      or exists (
        select 1
        from public.matters m
        where m.id = client_messages.matter_id
          and m.client_id = client_messages.client_id
          and m.deleted_at is null
      )
    )
  );

drop policy if exists "portal_ai_messages_own" on public.portal_ai_messages;
create policy "portal_ai_messages_own"
  on public.portal_ai_messages for all to authenticated
  using (
    auth.uid() = portal_user_id
    and exists (
      select 1
      from public.portal_ai_conversations conv
      join public.clients c on c.id = conv.client_id
      where conv.id = portal_ai_messages.conversation_id
        and conv.portal_user_id = auth.uid()
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  )
  with check (
    auth.uid() = portal_user_id
    and exists (
      select 1
      from public.portal_ai_conversations conv
      join public.clients c on c.id = conv.client_id
      where conv.id = portal_ai_messages.conversation_id
        and conv.portal_user_id = auth.uid()
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

-- =============================================================================
-- 5. ENDURECER RPCs PÚBLICAS: CONECTOR Y FIRMA ELECTRÓNICA (eIDAS art. 26)
-- =============================================================================
create or replace function public.set_own_portal_connector_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := nullif(trim(coalesce(p_token, '')), '');
  v_client_id uuid;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'No autenticado.');
  end if;

  -- Exigir formato de alta entropía al crear token (NULL revoca el conector)
  if v_clean is not null and v_clean !~ '^lx_pt_[0-9a-f]{32,128}$' then
    return jsonb_build_object('ok', false, 'error', 'El formato del token de conector no cumple los requisitos de seguridad.');
  end if;

  update public.clients
  set
    portal_connector_token = v_clean,
    portal_connector_created_at = case
      when v_clean is null then null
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

-- Excluir plazos borrados del snapshot del conector
create or replace function public.get_portal_connector_snapshot(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text := trim(coalesce(p_token, ''));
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
  if length(v_clean) < 24 then
    return jsonb_build_object('ok', false);
  end if;

  select c.*
  into v_client
  from public.clients c
  where c.portal_connector_token = v_clean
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
    and d.deleted_at is null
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

-- Firma electrónica: calcula SHA-256 autoritativamente dentro de PostgreSQL y
-- valida estrictamente firma PNG base64 y cabeceras HTTP del gateway.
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
set search_path = public, extensions
as $$
declare
  v_req record;
  v_now timestamptz := now();
  v_firm_name text;
  v_clean_name text := left(trim(coalesce(p_signer_name, '')), 180);
  v_clean_sig text := trim(coalesce(p_signature_data_url, ''));
  v_headers jsonb;
  v_gw_ip text;
  v_gw_ua text;
  v_final_ip text;
  v_final_ua text;
  v_canonical text;
  v_computed_sha256 text;
begin
  if length(trim(coalesce(p_token, ''))) < 20 then
    return jsonb_build_object('ok', false, 'error', 'Token de firma no válido.');
  end if;

  if length(v_clean_name) < 2 then
    return jsonb_build_object('ok', false, 'error', 'Introduce tu nombre completo para firmar.');
  end if;

  if length(v_clean_sig) < 200
     or length(v_clean_sig) > 350000
     or v_clean_sig !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' then
    return jsonb_build_object('ok', false, 'error', 'La imagen de firma manuscrita no es válida.');
  end if;

  select *
  into v_req
  from public.signature_requests
  where public_token = trim(p_token)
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

  select coalesce(nullif(trim(p.firm_name), ''), 'Despacho Jurídico')
  into v_firm_name
  from public.profiles p
  where p.id = v_req.user_id;

  -- Huella criptográfica SHA-256 calculada exclusivamente en servidor (no falsificable)
  v_canonical := json_build_object(
    'id', v_req.id,
    'title', v_req.title,
    'doc_type', v_req.doc_type,
    'amount_eur', v_req.amount_eur,
    'content_text', v_req.content_text,
    'firm_name', coalesce(v_firm_name, 'Despacho Jurídico')
  )::text;
  v_computed_sha256 := encode(digest(convert_to(v_canonical, 'UTF8'), 'sha256'), 'hex');

  begin
    v_headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  exception when others then
    v_headers := '{}'::jsonb;
  end;

  v_gw_ip := split_part(coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'x-real-ip', ''), ',', 1);
  v_gw_ua := coalesce(v_headers ->> 'user-agent', '');

  v_final_ip := left(
    trim(coalesce(nullif(trim(coalesce(p_signer_ip, '')), ''), nullif(trim(v_gw_ip), ''), 'ip-no-disponible')),
    100
  );
  v_final_ua := left(
    trim(coalesce(nullif(trim(coalesce(p_signer_user_agent, '')), ''), nullif(trim(v_gw_ua), ''), 'navegador-desconocido')),
    400
  );

  update public.signature_requests
  set
    status = 'firmado',
    signer_name = v_clean_name,
    signer_tax_id = left(upper(trim(coalesce(p_signer_tax_id, ''))), 32),
    signer_email = left(trim(coalesce(p_signer_email, '')), 180),
    signature_data_url = v_clean_sig,
    document_sha256 = v_computed_sha256,
    signer_ip = v_final_ip,
    signer_user_agent = v_final_ua,
    signed_at = v_now
  where id = v_req.id;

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
    'document_sha256', v_computed_sha256
  );
end;
$$;

grant execute on function public.sign_signature_request_by_token(
  text, text, text, text, text, text, text, text
) to anon, authenticated;
