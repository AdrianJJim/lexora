-- =============================================================================
-- Lexora — Migración 011: Revisor inteligente de escritos (historial y RLS)
-- Almacena los informes estructurados de revisión documental vinculados a
-- public.documents (sin duplicar binarios) y opcionalmente a public.matters.
-- 100 % idempotente y con aislamiento RLS estricto por user_id + rol abogado.
-- Ejecutar en Supabase → SQL Editor → Run.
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

create table if not exists public.document_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  matter_id uuid references public.matters (id) on delete set null,
  document_name text not null,
  document_version_hash text not null default '',
  review_type text not null default 'completa'
    check (review_type in ('completa', 'datos_coherencia', 'redaccion_ortografia', 'anexos_documentacion')),
  status text not null default 'completed'
    check (status in ('completed', 'failed')),
  overall_status text not null default 'con_observaciones'
    check (overall_status in ('sin_incidencias', 'listo_con_reservas', 'requiere_revision', 'critico', 'error')),
  context_used boolean not null default false,
  source_document_ids uuid[] not null default '{}',
  page_count integer not null default 1,
  ocr_used boolean not null default false,
  privacy_mode text not null default 'pseudonymized',
  privacy_summary text not null default '',
  model_used text not null default '',
  summary text not null default '',
  stats jsonb not null default '{}'::jsonb,
  issues jsonb not null default '[]'::jsonb,
  error_message text not null default '',
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_document_reviews_user_matter
  on public.document_reviews (user_id, matter_id, created_at desc);

create index if not exists idx_document_reviews_user_document
  on public.document_reviews (user_id, document_id, created_at desc);

create index if not exists idx_document_reviews_user_created
  on public.document_reviews (user_id, created_at desc);

alter table public.document_reviews enable row level security;

drop policy if exists "document_reviews_lawyer_all" on public.document_reviews;
create policy "document_reviews_lawyer_all"
  on public.document_reviews for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.document_reviews to authenticated;
