-- =============================================================================
-- Lexora — Esquema inicial de PostgreSQL + RLS + Storage (Supabase)
-- Ejecutar en el SQL Editor de Supabase (idempotente donde es posible).
-- =============================================================================

-- Extensión para búsquedas sin tildes (ej. "gomez" encuentra "Gómez")
create extension if not exists unaccent;

-- Función auxiliar para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. PROFILES (perfil del abogado/despacho vinculado a auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  firm_name text not null default 'Mi Despacho',
  bar_number text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Crear perfil automáticamente al registrarse un usuario en auth.users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, firm_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data ->> 'firm_name', 'Despacho Jurídico')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

-- =============================================================================
-- 2. CLIENTS (clientes del despacho)
-- =============================================================================
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null,
  client_type text not null default 'individual'
    check (client_type in ('individual', 'company')),
  tax_id text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',
  city text not null default '',
  status text not null default 'active'
    check (status in ('active', 'potential', 'inactive')),
  rgpd_consent boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clients_user_id on public.clients (user_id);
create index if not exists idx_clients_status on public.clients (user_id, status);

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at
  before update on public.clients
  for each row execute function public.set_updated_at();

alter table public.clients enable row level security;

drop policy if exists "clients_all_own" on public.clients;
create policy "clients_all_own"
  on public.clients for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 3. MATTERS (expedientes o asuntos vinculados a clientes)
-- =============================================================================
create table if not exists public.matters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  reference_number text not null,
  title text not null,
  jurisdiction text not null default 'civil'
    check (jurisdiction in (
      'civil', 'mercantil', 'familia', 'penal',
      'social', 'contencioso', 'administrativa', 'extrajudicial'
    )),
  status text not null default 'abierto'
    check (status in ('abierto', 'en_tramite', 'suspendido', 'cerrado', 'archivado')),
  court text not null default '',
  case_number text not null default '',
  nig text not null default '',
  opposing_party text not null default '',
  opposing_counsel text not null default '',
  procurator text not null default '',
  procedural_phase text not null default '',
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, reference_number)
);

create index if not exists idx_matters_user_id on public.matters (user_id);
create index if not exists idx_matters_client_id on public.matters (client_id);
create index if not exists idx_matters_status on public.matters (user_id, status);

drop trigger if exists trg_matters_updated_at on public.matters;
create trigger trg_matters_updated_at
  before update on public.matters
  for each row execute function public.set_updated_at();

alter table public.matters enable row level security;

drop policy if exists "matters_all_own" on public.matters;
create policy "matters_all_own"
  on public.matters for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 4. MATTER_ACTIVITIES (bitácora cronológica de actuaciones)
-- =============================================================================
create table if not exists public.matter_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  activity_type text not null default 'actuacion'
    check (activity_type in ('nota', 'actuacion', 'llamada', 'escrito', 'notificacion', 'ia')),
  title text not null,
  body text not null default '',
  created_by_ai boolean not null default false,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_activities_matter_id
  on public.matter_activities (matter_id, occurred_at desc);

alter table public.matter_activities enable row level security;

drop policy if exists "activities_all_own" on public.matter_activities;
create policy "activities_all_own"
  on public.matter_activities for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 5. DOCUMENTS (archivos con texto extraído e índice full-text en español)
-- =============================================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid references public.clients (id) on delete set null,
  matter_id uuid references public.matters (id) on delete set null,
  name text not null,
  category text not null default 'otro'
    check (category in (
      'escrito', 'resolucion', 'notificacion_lexnet',
      'prueba', 'contrato', 'hoja_encargo', 'otro'
    )),
  storage_path text not null,
  mime_type text not null default 'application/octet-stream',
  size_bytes bigint not null default 0,
  extracted_text text not null default '',
  ai_analysis jsonb,
  search_vector tsvector generated always as (
    setweight(to_tsvector('spanish', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(extracted_text, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_documents_user_id on public.documents (user_id);
create index if not exists idx_documents_matter_id on public.documents (matter_id);
create index if not exists idx_documents_client_id on public.documents (client_id);
create index if not exists idx_documents_search_vector on public.documents using gin (search_vector);

drop trigger if exists trg_documents_updated_at on public.documents;
create trigger trg_documents_updated_at
  before update on public.documents
  for each row execute function public.set_updated_at();

alter table public.documents enable row level security;

drop policy if exists "documents_all_own" on public.documents;
create policy "documents_all_own"
  on public.documents for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 6. DEADLINES (plazos procesales LEC y tareas del despacho)
-- =============================================================================
create table if not exists public.deadlines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete set null,
  title text not null,
  item_type text not null default 'plazo'
    check (item_type in ('plazo', 'tarea')),
  due_date date not null,
  grace_date date,
  jurisdiction text not null default 'civil',
  calculation_basis text not null default '',
  priority text not null default 'media'
    check (priority in ('baja', 'media', 'alta', 'urgente')),
  status text not null default 'pendiente'
    check (status in ('pendiente', 'completado')),
  completed_at timestamptz,
  notes text not null default '',
  created_by_ai boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deadlines_user_due
  on public.deadlines (user_id, status, due_date asc);
create index if not exists idx_deadlines_matter_id on public.deadlines (matter_id);

drop trigger if exists trg_deadlines_updated_at on public.deadlines;
create trigger trg_deadlines_updated_at
  before update on public.deadlines
  for each row execute function public.set_updated_at();

alter table public.deadlines enable row level security;

drop policy if exists "deadlines_all_own" on public.deadlines;
create policy "deadlines_all_own"
  on public.deadlines for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 7. AI_CONVERSATIONS & AI_MESSAGES (historial y trazabilidad del asistente)
-- =============================================================================
create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete set null,
  title text not null default 'Nueva consulta',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ai_conversations_user
  on public.ai_conversations (user_id, updated_at desc);

drop trigger if exists trg_ai_conversations_updated_at on public.ai_conversations;
create trigger trg_ai_conversations_updated_at
  before update on public.ai_conversations
  for each row execute function public.set_updated_at();

alter table public.ai_conversations enable row level security;

drop policy if exists "ai_conversations_all_own" on public.ai_conversations;
create policy "ai_conversations_all_own"
  on public.ai_conversations for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'tool')),
  content text not null default '',
  tool_calls jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_messages_conversation
  on public.ai_messages (conversation_id, created_at asc);

alter table public.ai_messages enable row level security;

drop policy if exists "ai_messages_all_own" on public.ai_messages;
create policy "ai_messages_all_own"
  on public.ai_messages for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =============================================================================
-- 8. SUPABASE STORAGE BUCKET ("documents", privado y aislado por user_id)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  26214400, -- 25 MB
  array[
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]
)
on conflict (id) do nothing;

do $$
begin
  drop policy if exists "storage_documents_select_own" on storage.objects;
  create policy "storage_documents_select_own"
    on storage.objects for select
    to authenticated
    using (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "storage_documents_insert_own" on storage.objects;
  create policy "storage_documents_insert_own"
    on storage.objects for insert
    to authenticated
    with check (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "storage_documents_update_own" on storage.objects;
  create policy "storage_documents_update_own"
    on storage.objects for update
    to authenticated
    using (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "storage_documents_delete_own" on storage.objects;
  create policy "storage_documents_delete_own"
    on storage.objects for delete
    to authenticated
    using (
      bucket_id = 'documents'
      and (storage.foldername(name))[1] = auth.uid()::text
    );
exception
  when insufficient_privilege then
    raise notice 'Storage policies omitted due to insufficient_privilege; configure them in Supabase Storage UI.';
end;
$$;
