-- =============================================================================
-- Lexora — Migración 010: Módulo completo de Plazos Procesales, Festivos y Papelera
-- Inspirado en Despachator (https://despachator.com/ayuda/plazos)
-- Incluye:
--   1. public.deadlines.deleted_at (papelera recuperable durante 30 días).
--   2. public.firm_holidays (festivos locales y autonómicos del despacho con RLS).
--   3. public.profiles.autonomous_community (CCAA del despacho para precarga de
--      festivos autonómicos) y deadline_reminder_config (preferencias de avisos).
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
-- 1. DEADLINES: PAPELERA (SOFT DELETE 30 DÍAS)
-- =============================================================================
alter table public.deadlines
  add column if not exists deleted_at timestamptz;

create index if not exists idx_deadlines_user_deleted
  on public.deadlines (user_id, deleted_at, due_date asc);

-- =============================================================================
-- 2. FIRM_HOLIDAYS (Calendario procesal: festivos locales y autonómicos)
-- =============================================================================
create table if not exists public.firm_holidays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  holiday_date date not null,
  name text not null,
  scope text not null default 'local'
    check (scope in ('local', 'autonomico')),
  created_at timestamptz not null default now(),
  unique (user_id, holiday_date)
);

create index if not exists idx_firm_holidays_user_date
  on public.firm_holidays (user_id, holiday_date asc);

alter table public.firm_holidays enable row level security;

drop policy if exists "firm_holidays_lawyer_all" on public.firm_holidays;
create policy "firm_holidays_lawyer_all"
  on public.firm_holidays for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.firm_holidays to authenticated;

-- =============================================================================
-- 3. PERFIL DEL DESPACHO: COMUNIDAD AUTÓNOMA Y RECORDATORIOS DE PLAZOS
-- =============================================================================
alter table public.profiles
  add column if not exists autonomous_community text not null default '',
  add column if not exists deadline_reminder_config jsonb not null default '{}'::jsonb;
