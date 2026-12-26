-- =============================================================================
-- Lexora — Migración 009: Plantillas de escritos y Membrete del despacho
-- Inspirado en Despachator (https://despachator.com/ayuda/plantillas-y-escritos)
-- Incluye:
--   1. Tabla public.document_templates: plantillas propias de texto y Word (.docx)
--      con soporte de archivado, duplicación de modelos comunes y variables cacheadas.
--   2. Extensión de public.profiles: bar_association (colegio), firm_city (ciudad
--      del despacho) y letterhead_config (membrete: logotipos, posición, ancho,
--      cabecera, pie, numeración de páginas, tipografía, tamaño e interlineado).
-- 100 % idempotente y con RLS estricto. Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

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
-- 1. DOCUMENT_TEMPLATES (Plantillas propias del despacho: texto y Word .docx)
-- =============================================================================
create table if not exists public.document_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  template_type text not null default 'escrito_tramite'
    check (
      template_type in (
        'escrito_tramite',
        'demanda_contestacion',
        'recurso',
        'contrato',
        'carta_burofax',
        'hoja_encargo',
        'otro'
      )
    ),
  jurisdiction text not null default '',
  description text not null default '',
  source_kind text not null default 'text'
    check (source_kind in ('text', 'docx')),
  content text not null default '',
  storage_path text not null default '',
  original_filename text not null default '',
  size_bytes bigint not null default 0,
  variables text[] not null default '{}',
  base_common_key text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_document_templates_user
  on public.document_templates (user_id, archived_at, updated_at desc);

create index if not exists idx_document_templates_common_key
  on public.document_templates (user_id, base_common_key)
  where base_common_key <> '';

drop trigger if exists trg_document_templates_updated_at on public.document_templates;
create trigger trg_document_templates_updated_at
  before update on public.document_templates
  for each row execute function public.set_updated_at();

alter table public.document_templates enable row level security;

drop policy if exists "document_templates_lawyer_all" on public.document_templates;
create policy "document_templates_lawyer_all"
  on public.document_templates for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.document_templates to authenticated;

-- =============================================================================
-- 2. PERFIL DEL DESPACHO: COLEGIO, CIUDAD Y MEMBRETE
-- =============================================================================
alter table public.profiles
  add column if not exists bar_association text not null default '',
  add column if not exists firm_city text not null default '',
  add column if not exists letterhead_config jsonb not null default '{}'::jsonb;
