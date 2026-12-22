-- =============================================================================
-- Lexora — Migración 003: Reparación completa de permisos GRANT y políticas RLS
-- Ejecutar en Supabase SQL Editor si aparece el error 42501 al crear/editar datos.
-- 100% idempotente (se puede ejecutar varias veces sin peligro).
-- =============================================================================

-- 1. Garantizar permisos de esquema y tabla para el rol authenticated (y anon para call_requests)
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.clients,
  public.matters,
  public.matter_activities,
  public.documents,
  public.deadlines,
  public.ai_conversations,
  public.ai_messages
to authenticated;

grant insert on table public.call_requests to anon, authenticated;

-- 2. Reafirmar RLS y políticas explícitas TO authenticated en todas las tablas del CRM

-- PROFILES
alter table public.profiles enable row level security;
drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (auth.uid() = id);
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- CLIENTS
alter table public.clients enable row level security;
drop policy if exists "clients_all_own" on public.clients;
drop policy if exists "clients_select_own" on public.clients;
drop policy if exists "clients_insert_own" on public.clients;
drop policy if exists "clients_update_own" on public.clients;
drop policy if exists "clients_delete_own" on public.clients;

create policy "clients_select_own"
  on public.clients for select to authenticated
  using (auth.uid() = user_id);
create policy "clients_insert_own"
  on public.clients for insert to authenticated
  with check (auth.uid() = user_id);
create policy "clients_update_own"
  on public.clients for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "clients_delete_own"
  on public.clients for delete to authenticated
  using (auth.uid() = user_id);

-- MATTERS
alter table public.matters enable row level security;
drop policy if exists "matters_all_own" on public.matters;
drop policy if exists "matters_select_own" on public.matters;
drop policy if exists "matters_insert_own" on public.matters;
drop policy if exists "matters_update_own" on public.matters;
drop policy if exists "matters_delete_own" on public.matters;

create policy "matters_select_own"
  on public.matters for select to authenticated
  using (auth.uid() = user_id);
create policy "matters_insert_own"
  on public.matters for insert to authenticated
  with check (auth.uid() = user_id);
create policy "matters_update_own"
  on public.matters for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "matters_delete_own"
  on public.matters for delete to authenticated
  using (auth.uid() = user_id);

-- MATTER_ACTIVITIES
alter table public.matter_activities enable row level security;
drop policy if exists "activities_all_own" on public.matter_activities;
drop policy if exists "activities_select_own" on public.matter_activities;
drop policy if exists "activities_insert_own" on public.matter_activities;
drop policy if exists "activities_update_own" on public.matter_activities;
drop policy if exists "activities_delete_own" on public.matter_activities;

create policy "activities_select_own"
  on public.matter_activities for select to authenticated
  using (auth.uid() = user_id);
create policy "activities_insert_own"
  on public.matter_activities for insert to authenticated
  with check (auth.uid() = user_id);
create policy "activities_update_own"
  on public.matter_activities for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "activities_delete_own"
  on public.matter_activities for delete to authenticated
  using (auth.uid() = user_id);

-- DOCUMENTS
alter table public.documents enable row level security;
drop policy if exists "documents_all_own" on public.documents;
drop policy if exists "documents_select_own" on public.documents;
drop policy if exists "documents_insert_own" on public.documents;
drop policy if exists "documents_update_own" on public.documents;
drop policy if exists "documents_delete_own" on public.documents;

create policy "documents_select_own"
  on public.documents for select to authenticated
  using (auth.uid() = user_id);
create policy "documents_insert_own"
  on public.documents for insert to authenticated
  with check (auth.uid() = user_id);
create policy "documents_update_own"
  on public.documents for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "documents_delete_own"
  on public.documents for delete to authenticated
  using (auth.uid() = user_id);

-- DEADLINES
alter table public.deadlines enable row level security;
drop policy if exists "deadlines_all_own" on public.deadlines;
drop policy if exists "deadlines_select_own" on public.deadlines;
drop policy if exists "deadlines_insert_own" on public.deadlines;
drop policy if exists "deadlines_update_own" on public.deadlines;
drop policy if exists "deadlines_delete_own" on public.deadlines;

create policy "deadlines_select_own"
  on public.deadlines for select to authenticated
  using (auth.uid() = user_id);
create policy "deadlines_insert_own"
  on public.deadlines for insert to authenticated
  with check (auth.uid() = user_id);
create policy "deadlines_update_own"
  on public.deadlines for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "deadlines_delete_own"
  on public.deadlines for delete to authenticated
  using (auth.uid() = user_id);

-- AI_CONVERSATIONS
alter table public.ai_conversations enable row level security;
drop policy if exists "ai_conversations_all_own" on public.ai_conversations;
drop policy if exists "ai_conversations_select_own" on public.ai_conversations;
drop policy if exists "ai_conversations_insert_own" on public.ai_conversations;
drop policy if exists "ai_conversations_update_own" on public.ai_conversations;
drop policy if exists "ai_conversations_delete_own" on public.ai_conversations;

create policy "ai_conversations_select_own"
  on public.ai_conversations for select to authenticated
  using (auth.uid() = user_id);
create policy "ai_conversations_insert_own"
  on public.ai_conversations for insert to authenticated
  with check (auth.uid() = user_id);
create policy "ai_conversations_update_own"
  on public.ai_conversations for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "ai_conversations_delete_own"
  on public.ai_conversations for delete to authenticated
  using (auth.uid() = user_id);

-- AI_MESSAGES
alter table public.ai_messages enable row level security;
drop policy if exists "ai_messages_all_own" on public.ai_messages;
drop policy if exists "ai_messages_select_own" on public.ai_messages;
drop policy if exists "ai_messages_insert_own" on public.ai_messages;
drop policy if exists "ai_messages_update_own" on public.ai_messages;
drop policy if exists "ai_messages_delete_own" on public.ai_messages;

create policy "ai_messages_select_own"
  on public.ai_messages for select to authenticated
  using (auth.uid() = user_id);
create policy "ai_messages_insert_own"
  on public.ai_messages for insert to authenticated
  with check (auth.uid() = user_id);
create policy "ai_messages_update_own"
  on public.ai_messages for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "ai_messages_delete_own"
  on public.ai_messages for delete to authenticated
  using (auth.uid() = user_id);

-- CALL_REQUESTS (inserción pública para la landing)
alter table public.call_requests enable row level security;
drop policy if exists "call_requests_insert_public" on public.call_requests;
create policy "call_requests_insert_public"
  on public.call_requests for insert to anon, authenticated
  with check (true);
