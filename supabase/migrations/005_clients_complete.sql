-- =============================================================================
-- Lexora — Migración 005: Módulo completo de Clientes inspirado en Despachator
-- Incluye:
--   1. Extensión de public.clients: referral_source («Cómo nos conoció»),
--      tags (etiquetas), custom_fields (campos propios JSONB) y deleted_at (papelera 30 días).
--   2. Tabla public.contacts: Procuradores, Peritos, Abogados contrarios,
--      Partes contrarias, Juzgados, Notarios y Otros (con papelera 30 días).
--   3. Tabla public.client_messages: Historial de mensajes y conversación
--      bidireccional Abogado <-> Portal del Cliente con RLS estricto.
--   4. Tabla public.client_custom_fields: Campos propios del despacho (hasta 40).
--   5. Tabla public.client_saved_filters: Filtros guardados a un clic.
-- 100 % idempotente. Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

-- 1. EXTENSIÓN DE PUBLIC.CLIENTS
alter table public.clients
  add column if not exists referral_source text not null default '',
  add column if not exists tags text[] not null default '{}',
  add column if not exists custom_fields jsonb not null default '{}'::jsonb,
  add column if not exists deleted_at timestamptz;

create index if not exists idx_clients_deleted_at
  on public.clients (user_id, deleted_at);

create index if not exists idx_clients_tags
  on public.clients using gin (tags);

-- Asegurar función auxiliar is_lawyer_user() por si 004 no se ejecutó antes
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

-- No mostrar fichas enviadas a la papelera dentro del Portal del Cliente
drop policy if exists "clients_select_portal" on public.clients;
create policy "clients_select_portal"
  on public.clients for select to authenticated
  using (
    auth.uid() = portal_user_id
    and portal_enabled = true
    and deleted_at is null
  );

-- =============================================================================
-- 2. CONTACTS (Procuradores, Peritos, Abogados contrarios, Partes contrarias,
--    Juzgados, Notarios y Otros contactos del despacho)
-- =============================================================================
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contact_type text not null default 'otro'
    check (contact_type in (
      'procurador',
      'perito',
      'abogado_contrario',
      'parte_contraria',
      'juzgado',
      'notario',
      'otro'
    )),
  full_name text not null,
  organization text not null default '',
  bar_number text not null default '',
  tax_id text not null default '',
  email text not null default '',
  phone text not null default '',
  city text not null default '',
  notes text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contacts_user_id
  on public.contacts (user_id, deleted_at);

create index if not exists idx_contacts_type
  on public.contacts (user_id, contact_type);

drop trigger if exists trg_contacts_updated_at on public.contacts;
create trigger trg_contacts_updated_at
  before update on public.contacts
  for each row execute function public.set_updated_at();

alter table public.contacts enable row level security;

drop policy if exists "contacts_all_own" on public.contacts;
create policy "contacts_all_own"
  on public.contacts for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.contacts to authenticated;

-- =============================================================================
-- 3. CLIENT_MESSAGES (Conversación del portal e historial de comunicaciones)
-- =============================================================================
create table if not exists public.client_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete set null,
  sender_role text not null default 'lawyer'
    check (sender_role in ('lawyer', 'client')),
  channel text not null default 'portal'
    check (channel in ('portal', 'email', 'whatsapp', 'nota')),
  body text not null,
  read_by_lawyer boolean not null default false,
  read_by_client boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_client_messages_client
  on public.client_messages (client_id, created_at asc);

create index if not exists idx_client_messages_user_unread
  on public.client_messages (user_id, read_by_lawyer)
  where read_by_lawyer = false;

alter table public.client_messages enable row level security;

-- El abogado del despacho tiene control total sobre los mensajes de sus clientes
drop policy if exists "client_messages_lawyer_all" on public.client_messages;
create policy "client_messages_lawyer_all"
  on public.client_messages for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

-- El cliente del portal solo lee mensajes de canal 'portal' de su propia ficha activa
drop policy if exists "client_messages_portal_select" on public.client_messages;
create policy "client_messages_portal_select"
  on public.client_messages for select to authenticated
  using (
    channel = 'portal'
    and exists (
      select 1
      from public.clients c
      where c.id = client_messages.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

-- El cliente del portal solo puede insertar mensajes propios por canal 'portal' hacia su despacho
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
  );

grant select, insert, update, delete on public.client_messages to authenticated;

-- RPC segura para que el cliente marque como leídos los mensajes del abogado en su portal
create or replace function public.mark_portal_messages_read_by_client()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client_id uuid;
begin
  select id into v_client_id
  from public.clients
  where portal_user_id = auth.uid()
    and portal_enabled = true
    and deleted_at is null
  limit 1;

  if v_client_id is null then
    return jsonb_build_object('ok', false);
  end if;

  update public.client_messages
  set read_by_client = true
  where client_id = v_client_id
    and channel = 'portal'
    and read_by_client = false;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.mark_portal_messages_read_by_client() to authenticated;

-- =============================================================================
-- 4. CLIENT_CUSTOM_FIELDS (Campos propios del despacho para fichas de cliente)
-- =============================================================================
create table if not exists public.client_custom_fields (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  field_key text not null,
  label text not null,
  field_type text not null default 'text'
    check (field_type in ('text', 'number', 'date', 'select', 'boolean')),
  options text[] not null default '{}',
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, field_key)
);

create index if not exists idx_client_custom_fields_user
  on public.client_custom_fields (user_id, position asc);

alter table public.client_custom_fields enable row level security;

drop policy if exists "client_custom_fields_lawyer_all" on public.client_custom_fields;
create policy "client_custom_fields_lawyer_all"
  on public.client_custom_fields for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.client_custom_fields to authenticated;

-- =============================================================================
-- 5. CLIENT_SAVED_FILTERS (Filtros guardados a 1 clic en la lista de clientes)
-- =============================================================================
create table if not exists public.client_saved_filters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  filter_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_client_saved_filters_user
  on public.client_saved_filters (user_id, created_at asc);

alter table public.client_saved_filters enable row level security;

drop policy if exists "client_saved_filters_lawyer_all" on public.client_saved_filters;
create policy "client_saved_filters_lawyer_all"
  on public.client_saved_filters for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.client_saved_filters to authenticated;
