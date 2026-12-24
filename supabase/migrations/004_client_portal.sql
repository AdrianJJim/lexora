-- =============================================================================
-- Lexora — Migración 004: Portal del Cliente (acceso Abogado / Cliente con
-- código de invitación, visibilidad Interno/Compartido y RLS estricto para clientes)
-- Ejecutar en Supabase SQL Editor después de 001, 002 y 003.
-- 100% idempotente.
-- =============================================================================

-- 1. Rol en perfiles ('lawyer' | 'client')
alter table public.profiles
  add column if not exists role text not null default 'lawyer'
    check (role in ('lawyer', 'client'));

-- 2. Campos del portal en clientes (vinculación por invitación de 1 solo uso)
alter table public.clients
  add column if not exists portal_user_id uuid references auth.users (id) on delete set null,
  add column if not exists portal_invite_code text,
  add column if not exists portal_invite_expires_at timestamptz,
  add column if not exists portal_enabled boolean not null default false,
  add column if not exists portal_activated_at timestamptz;

create unique index if not exists idx_clients_portal_invite_code
  on public.clients (portal_invite_code)
  where portal_invite_code is not null;

create unique index if not exists idx_clients_portal_user_id
  on public.clients (portal_user_id)
  where portal_user_id is not null;

-- 3. Visibilidad controlada por el abogado (por defecto todo es Interno del despacho)
alter table public.documents
  add column if not exists shared_with_client boolean not null default false;

alter table public.matter_activities
  add column if not exists visible_to_client boolean not null default false;

alter table public.deadlines
  add column if not exists visible_to_client boolean not null default false;

create index if not exists idx_documents_shared_client
  on public.documents (client_id, matter_id)
  where shared_with_client = true;

create index if not exists idx_activities_visible_client
  on public.matter_activities (matter_id)
  where visible_to_client = true;

create index if not exists idx_deadlines_visible_client
  on public.deadlines (matter_id)
  where visible_to_client = true;

-- 4. Actualizar trigger handle_new_user() para soportar alta de Cliente con código válido
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_first text;
  v_last text;
  v_full text;
  v_avatar text;
  v_invite text;
  v_role text := 'lawyer';
  v_firm_name text;
  v_client_id uuid;
  v_lawyer_id uuid;
  v_client_name text;
begin
  v_invite := upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'invite_code', ''), '[^A-Za-z0-9]', '', 'g'));

  if v_invite <> '' then
    select c.id, c.user_id, c.full_name
    into v_client_id, v_lawyer_id, v_client_name
    from public.clients c
    where upper(regexp_replace(coalesce(c.portal_invite_code, ''), '[^A-Za-z0-9]', '', 'g')) = v_invite
      and c.portal_enabled = true
      and c.portal_user_id is null
      and (c.portal_invite_expires_at is null or c.portal_invite_expires_at > now())
    limit 1
    for update;

    if v_client_id is not null then
      v_role := 'client';
      select p.firm_name
      into v_firm_name
      from public.profiles p
      where p.id = v_lawyer_id;
    end if;
  end if;

  v_full := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(trim(v_client_name), ''),
    split_part(new.email, '@', 1)
  );

  v_first := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'first_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'given_name'), ''),
    split_part(v_full, ' ', 1)
  );

  v_last := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'last_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'family_name'), ''),
    case
      when position(' ' in v_full) > 0
        then trim(substring(v_full from position(' ' in v_full) + 1))
      else ''
    end
  );

  v_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), ''),
    ''
  );

  insert into public.profiles (id, role, first_name, last_name, full_name, firm_name, avatar_url)
  values (
    new.id,
    v_role,
    v_first,
    v_last,
    trim(concat_ws(' ', nullif(v_first, ''), nullif(v_last, ''))),
    coalesce(
      nullif(trim(v_firm_name), ''),
      nullif(trim(new.raw_user_meta_data ->> 'firm_name'), ''),
      'Despacho Jurídico'
    ),
    v_avatar
  )
  on conflict (id) do update
    set
      avatar_url = case
        when public.profiles.avatar_url = '' then excluded.avatar_url
        else public.profiles.avatar_url
      end;

  if v_client_id is not null then
    update public.clients
    set
      portal_user_id = new.id,
      portal_activated_at = now(),
      email = case
        when public.clients.email = '' and coalesce(new.email, '') <> '' then new.email
        else public.clients.email
      end
    where id = v_client_id;
  end if;

  return new;
end;
$$;

-- 5. RPC segura para verificar un código de invitación antes del registro
-- (No expone datos personales del cliente; solo valida estado y nombre del despacho)
create or replace function public.verify_portal_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_norm text;
  v_client record;
  v_firm_name text;
begin
  v_norm := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if length(v_norm) < 6 then
    return jsonb_build_object('valid', false, 'reason', 'missing');
  end if;

  select
    c.id,
    c.user_id,
    c.portal_user_id,
    c.portal_enabled,
    c.portal_invite_expires_at
  into v_client
  from public.clients c
  where upper(regexp_replace(coalesce(c.portal_invite_code, ''), '[^A-Za-z0-9]', '', 'g')) = v_norm
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;

  if v_client.portal_user_id is not null then
    return jsonb_build_object('valid', false, 'reason', 'already_used');
  end if;

  if not v_client.portal_enabled then
    return jsonb_build_object('valid', false, 'reason', 'disabled');
  end if;

  if v_client.portal_invite_expires_at is not null and v_client.portal_invite_expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'expired');
  end if;

  select p.firm_name
  into v_firm_name
  from public.profiles p
  where p.id = v_client.user_id;

  return jsonb_build_object(
    'valid', true,
    'firm_name', coalesce(nullif(trim(v_firm_name), ''), 'Tu despacho jurídico')
  );
end;
$$;

grant execute on function public.verify_portal_invite_code(text) to anon, authenticated;

-- 6. RPC para consultar el nombre del despacho y abogado desde el portal del cliente
create or replace function public.get_client_portal_firm_info()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_info record;
begin
  select
    coalesce(nullif(trim(p.firm_name), ''), 'Despacho Jurídico') as firm_name,
    coalesce(nullif(trim(p.full_name), ''), 'Tu abogado') as lawyer_name
  into v_info
  from public.clients c
  join public.profiles p on p.id = c.user_id
  where c.portal_user_id = auth.uid()
    and c.portal_enabled = true
  limit 1;

  if not found then
    return jsonb_build_object('firm_name', 'Despacho Jurídico', 'lawyer_name', 'Tu abogado');
  end if;

  return jsonb_build_object(
    'firm_name', v_info.firm_name,
    'lawyer_name', v_info.lawyer_name
  );
end;
$$;

grant execute on function public.get_client_portal_firm_info() to authenticated;

-- 7. RPC para que el cliente firme/acepte el RGPD desde su portal
create or replace function public.accept_client_portal_rgpd()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated uuid;
begin
  update public.clients
  set rgpd_consent = true
  where portal_user_id = auth.uid()
    and portal_enabled = true
  returning id into v_updated;

  if v_updated is null then
    return jsonb_build_object('ok', false, 'error', 'No se encontró una ficha de cliente activa.');
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.accept_client_portal_rgpd() to authenticated;

-- 7b. RPC para canjear un código de invitación tras autenticarse (Google OAuth o usuario nuevo)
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

-- 7c. RPC para marcar una cuenta Google recién creada desde la pestaña Cliente
-- como rol 'client' (pendiente de código), impidiendo que entre en /app si es nueva.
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
      select 1 from public.clients where portal_user_id = v_uid and portal_enabled = true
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

  update public.profiles
  set role = 'client'
  where id = v_uid;

  select exists (
    select 1 from public.clients where portal_user_id = v_uid and portal_enabled = true
  ) into v_has_linked_client;

  return jsonb_build_object('ok', true, 'linked', v_has_linked_client);
end;
$$;

grant execute on function public.ensure_pending_client_role() to authenticated;

-- 8. Función auxiliar y políticas RLS para el rol Cliente y bloqueo de escritura al cliente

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

-- Impedir que una cuenta de cliente cree registros propios en tablas del despacho vía API
drop policy if exists "clients_insert_own" on public.clients;
create policy "clients_insert_own"
  on public.clients for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "matters_insert_own" on public.matters;
create policy "matters_insert_own"
  on public.matters for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "activities_insert_own" on public.matter_activities;
create policy "activities_insert_own"
  on public.matter_activities for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "documents_insert_own" on public.documents;
create policy "documents_insert_own"
  on public.documents for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "deadlines_insert_own" on public.deadlines;
create policy "deadlines_insert_own"
  on public.deadlines for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_conversations_insert_own" on public.ai_conversations;
create policy "ai_conversations_insert_own"
  on public.ai_conversations for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

drop policy if exists "ai_messages_insert_own" on public.ai_messages;
create policy "ai_messages_insert_own"
  on public.ai_messages for insert to authenticated
  with check (auth.uid() = user_id and public.is_lawyer_user());

-- CLIENTS: el cliente autenticado solo lee su propia ficha habilitada
drop policy if exists "clients_select_portal" on public.clients;
create policy "clients_select_portal"
  on public.clients for select to authenticated
  using (
    auth.uid() = portal_user_id
    and portal_enabled = true
  );

-- MATTERS: el cliente solo lee expedientes vinculados a su ficha
drop policy if exists "matters_select_portal" on public.matters;
create policy "matters_select_portal"
  on public.matters for select to authenticated
  using (
    exists (
      select 1
      from public.clients c
      where c.id = matters.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
    )
  );

-- MATTER_ACTIVITIES: el cliente solo lee actuaciones marcadas visible_to_client = true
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
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
    )
  );

-- DOCUMENTS: el cliente solo lee documentos marcados shared_with_client = true
drop policy if exists "documents_select_portal" on public.documents;
create policy "documents_select_portal"
  on public.documents for select to authenticated
  using (
    shared_with_client = true
    and (
      exists (
        select 1
        from public.clients c
        where c.id = documents.client_id
          and c.portal_user_id = auth.uid()
          and c.portal_enabled = true
      )
      or exists (
        select 1
        from public.matters m
        join public.clients c on c.id = m.client_id
        where m.id = documents.matter_id
          and c.portal_user_id = auth.uid()
          and c.portal_enabled = true
      )
    )
  );

-- DEADLINES: el cliente solo lee plazos/citas marcados visible_to_client = true
drop policy if exists "deadlines_select_portal" on public.deadlines;
create policy "deadlines_select_portal"
  on public.deadlines for select to authenticated
  using (
    visible_to_client = true
    and exists (
      select 1
      from public.matters m
      join public.clients c on c.id = m.client_id
      where m.id = deadlines.matter_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
    )
  );

-- 9. Storage RLS ("documents"): permitir al cliente leer/descargar solo sus archivos compartidos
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
            and (
              (c1.portal_user_id = auth.uid() and c1.portal_enabled = true)
              or (c2.portal_user_id = auth.uid() and c2.portal_enabled = true)
            )
        )
      )
    );
exception
  when insufficient_privilege then
    raise notice 'Storage portal select policy omitted due to insufficient_privilege; configure it in Supabase Storage UI.';
end;
$$;
