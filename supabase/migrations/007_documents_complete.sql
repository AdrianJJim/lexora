-- =============================================================================
-- Lexora — Migración 007: Módulo completo de Documentos inspirado en Despachator
-- Incluye:
--   1. Ampliación del bucket privado 'documents' a 50 MB y soporte de correos .eml
--   2. Tabla public.document_folders: carpetas anidadas por expediente (hasta 8 niveles)
--   3. Extensión de public.documents: folder_id, content_hash (SHA-256 para detectar
--      duplicados «Ya estaba subido»), is_duplicate, deleted_at (papelera 30 días)
--      y original_modified_at (orden cronológico).
--   4. Preferencias en public.profiles: folder_mode ('numbered' | 'custom') y
--      default_doc_sort ('date_desc' | 'date_asc' | 'name_asc').
--   5. Actualización de RLS en public.documents para excluir archivos en papelera
--      del Portal del Cliente.
-- 100 % idempotente y con RLS estricto. Ejecutar en Supabase → SQL Editor → Run.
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
-- 1. ACTUALIZAR BUCKET 'documents' (50 MB + correos .eml)
-- =============================================================================
update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp',
    'message/rfc822'
  ]
where id = 'documents';

-- =============================================================================
-- 2. DOCUMENT_FOLDERS (Carpetas jerárquicas dentro de cada expediente, máx. 8 niveles)
-- =============================================================================
create table if not exists public.document_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  parent_id uuid references public.document_folders (id) on delete set null,
  name text not null,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_document_folders_matter
  on public.document_folders (matter_id, parent_id, position asc);

drop trigger if exists trg_document_folders_updated_at on public.document_folders;
create trigger trg_document_folders_updated_at
  before update on public.document_folders
  for each row execute function public.set_updated_at();

alter table public.document_folders enable row level security;

drop policy if exists "document_folders_lawyer_all" on public.document_folders;
create policy "document_folders_lawyer_all"
  on public.document_folders for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.document_folders to authenticated;

-- =============================================================================
-- 3. EXTENSIÓN DE PUBLIC.DOCUMENTS
-- =============================================================================
alter table public.documents
  add column if not exists folder text not null default 'General',
  add column if not exists folder_id uuid references public.document_folders (id) on delete set null,
  add column if not exists content_hash text not null default '',
  add column if not exists is_duplicate boolean not null default false,
  add column if not exists deleted_at timestamptz,
  add column if not exists original_modified_at timestamptz;

create index if not exists idx_documents_deleted_at
  on public.documents (user_id, deleted_at);

create index if not exists idx_documents_folder_id
  on public.documents (matter_id, folder_id);

create index if not exists idx_documents_content_hash
  on public.documents (user_id, content_hash)
  where content_hash <> '';

-- =============================================================================
-- 4. PREFERENCIAS DE CARPETAS Y ORDEN EN PROFILES
-- =============================================================================
alter table public.profiles
  add column if not exists folder_mode text not null default 'numbered'
    check (folder_mode in ('numbered', 'custom')),
  add column if not exists default_doc_sort text not null default 'date_desc'
    check (default_doc_sort in ('date_desc', 'date_asc', 'name_asc'));

-- =============================================================================
-- 5. RLS DEL PORTAL: EXCLUIR DOCUMENTOS EN PAPELERA
-- =============================================================================
drop policy if exists "documents_select_portal" on public.documents;
create policy "documents_select_portal"
  on public.documents for select to authenticated
  using (
    shared_with_client = true
    and deleted_at is null
    and (
      exists (
        select 1
        from public.clients c
        where c.id = documents.client_id
          and c.portal_user_id = auth.uid()
          and c.portal_enabled = true
          and c.deleted_at is null
      )
      or exists (
        select 1
        from public.matters m
        join public.clients c on c.id = m.client_id
        where m.id = documents.matter_id
          and m.deleted_at is null
          and c.portal_user_id = auth.uid()
          and c.portal_enabled = true
          and c.deleted_at is null
      )
    )
  );
