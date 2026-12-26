-- =============================================================================
-- Lexora — Migración 006: Módulo completo de Expedientes inspirado en Despachator
-- Incluye:
--   1. Extensión de public.matters: materia (subject_area), procedimiento
--      (procedure_type), posición (client_position), cuantía (claim_amount),
--      fecha de apertura (opened_at), honorarios (fee_type, fee_amount,
--      budgeted_hours), hoja de encargo (engagement_status), responsable
--      (responsible_name), acceso («Quién puede verlo»: access_level,
--      authorized_members, access_log), Memoria IA (ai_facts, ai_strategy,
--      ai_instructions), campos propios (custom_fields), duplicados descartados
--      (dismissed_duplicate_ids) y papelera de 30 días (deleted_at).
--   2. Extensión de public.matter_activities: 9 tipos de actuación de Despachator
--      + duration_minutes («Tiempo dedicado (minutos)»).
--   3. Extensión de public.documents: folder (organización por carpetas).
--   4. Tabla public.matter_parties: partes del asunto enlazadas con Contactos y
--      clientes adicionales en el mismo expediente.
--   5. Tabla public.matter_instances: instancias procesales (una sola en curso y
--      anteriores archivadas con resultado, costas y firmeza).
--   6. Tabla public.matter_finance_entries: horas, gastos/suplidos y provisiones
--      de fondos con «Facturar lo pendiente».
--   7. Tabla public.matter_team_notes: «Conversación del equipo» (100 % interna).
--   8. Tabla public.matter_custom_fields: campos propios del despacho (hasta 40).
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
-- 1. EXTENSIÓN DE PUBLIC.MATTERS
-- =============================================================================
alter table public.matters
  add column if not exists subject_area text not null default '',
  add column if not exists procedure_type text not null default '',
  add column if not exists client_position text not null default '',
  add column if not exists claim_amount numeric(14, 2),
  add column if not exists opened_at date not null default current_date,
  add column if not exists fee_type text not null default 'fijo'
    check (fee_type in ('fijo', 'horas', 'cuota_litis', 'mixto', 'iguala')),
  add column if not exists fee_amount numeric(14, 2),
  add column if not exists budgeted_hours numeric(10, 2),
  add column if not exists engagement_status text not null default 'pendiente'
    check (engagement_status in ('pendiente', 'enviada', 'firmada', 'no_aplica')),
  add column if not exists responsible_name text not null default '',
  add column if not exists access_level text not null default 'despacho'
    check (access_level in ('despacho', 'reservado')),
  add column if not exists authorized_members text[] not null default '{}',
  add column if not exists access_log jsonb not null default '[]'::jsonb,
  add column if not exists ai_facts text not null default '',
  add column if not exists ai_strategy text not null default '',
  add column if not exists ai_instructions text not null default '',
  add column if not exists custom_fields jsonb not null default '{}'::jsonb,
  add column if not exists dismissed_duplicate_ids uuid[] not null default '{}',
  add column if not exists deleted_at timestamptz;

create index if not exists idx_matters_deleted_at
  on public.matters (user_id, deleted_at);

-- No mostrar expedientes enviados a la papelera dentro del Portal del Cliente
-- (y un cliente adicional todavía no ve el asunto en su portal: solo client_id titular)
drop policy if exists "matters_select_portal" on public.matters;
create policy "matters_select_portal"
  on public.matters for select to authenticated
  using (
    deleted_at is null
    and exists (
      select 1
      from public.clients c
      where c.id = matters.client_id
        and c.portal_user_id = auth.uid()
        and c.portal_enabled = true
        and c.deleted_at is null
    )
  );

-- =============================================================================
-- 2. EXTENSIÓN DE PUBLIC.MATTER_ACTIVITIES (9 tipos + tiempo dedicado en minutos)
-- =============================================================================
alter table public.matter_activities
  add column if not exists duration_minutes int
    check (duration_minutes is null or duration_minutes >= 0);

do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.matter_activities'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%activity_type%'
  loop
    execute format('alter table public.matter_activities drop constraint if exists %I', v_con.conname);
  end loop;
end;
$$;

alter table public.matter_activities
  add constraint matter_activities_activity_type_check
  check (activity_type in (
    'nota',
    'escrito',
    'notificacion',
    'resolucion',
    'llamada',
    'email',
    'reunion',
    'vista',
    'otro',
    'actuacion',
    'ia'
  ));

-- =============================================================================
-- 3. EXTENSIÓN DE PUBLIC.DOCUMENTS (Carpetas del expediente)
-- =============================================================================
alter table public.documents
  add column if not exists folder text not null default 'General';

create index if not exists idx_documents_matter_folder
  on public.documents (matter_id, folder);

-- =============================================================================
-- 4. MATTER_PARTIES (Partes enlazadas con Contactos y clientes adicionales)
-- =============================================================================
create table if not exists public.matter_parties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  role text not null default 'otro'
    check (role in (
      'cliente_adicional',
      'parte_contraria',
      'abogado_contrario',
      'procurador',
      'perito',
      'notario',
      'juzgado',
      'otro'
    )),
  full_name text not null,
  contact_id uuid references public.contacts (id) on delete set null,
  additional_client_id uuid references public.clients (id) on delete set null,
  external_reference text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_matter_parties_matter
  on public.matter_parties (matter_id, created_at asc);

alter table public.matter_parties enable row level security;

drop policy if exists "matter_parties_lawyer_all" on public.matter_parties;
create policy "matter_parties_lawyer_all"
  on public.matter_parties for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.matter_parties to authenticated;

-- =============================================================================
-- 5. MATTER_INSTANCES (Instancia en curso e instancias anteriores archivadas)
-- =============================================================================
create table if not exists public.matter_instances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  stage_type text not null default 'primera_instancia'
    check (stage_type in (
      'primera_instancia',
      'apelacion',
      'casacion',
      'ejecucion',
      'recurso_suplicacion',
      'via_administrativa',
      'otra'
    )),
  court text not null default '',
  case_number text not null default '',
  is_current boolean not null default true,
  started_at date not null default current_date,
  ended_at date,
  outcome text not null default '',
  costs_ruling text not null default '',
  is_final boolean not null default false,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_matter_instances_matter
  on public.matter_instances (matter_id, created_at desc);

create unique index if not exists idx_matter_instances_one_current
  on public.matter_instances (matter_id)
  where is_current = true;

alter table public.matter_instances enable row level security;

drop policy if exists "matter_instances_lawyer_all" on public.matter_instances;
create policy "matter_instances_lawyer_all"
  on public.matter_instances for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.matter_instances to authenticated;

-- =============================================================================
-- 6. MATTER_FINANCE_ENTRIES (Horas, suplidos/gastos y provisiones de fondos)
-- =============================================================================
create table if not exists public.matter_finance_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  activity_id uuid references public.matter_activities (id) on delete set null,
  entry_type text not null
    check (entry_type in ('tiempo', 'gasto', 'provision')),
  concept text not null,
  entry_date date not null default current_date,
  minutes int not null default 0 check (minutes >= 0),
  hourly_rate numeric(12, 2) not null default 0,
  amount numeric(14, 2) not null default 0,
  billable boolean not null default true,
  billed boolean not null default false,
  invoice_ref text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_matter_finance_matter
  on public.matter_finance_entries (matter_id, entry_date desc);

alter table public.matter_finance_entries enable row level security;

drop policy if exists "matter_finance_entries_lawyer_all" on public.matter_finance_entries;
create policy "matter_finance_entries_lawyer_all"
  on public.matter_finance_entries for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.matter_finance_entries to authenticated;

-- =============================================================================
-- 7. MATTER_TEAM_NOTES (Conversación interna del equipo en el expediente)
-- =============================================================================
create table if not exists public.matter_team_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  matter_id uuid not null references public.matters (id) on delete cascade,
  author_name text not null default '',
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_matter_team_notes_matter
  on public.matter_team_notes (matter_id, created_at asc);

alter table public.matter_team_notes enable row level security;

drop policy if exists "matter_team_notes_lawyer_all" on public.matter_team_notes;
create policy "matter_team_notes_lawyer_all"
  on public.matter_team_notes for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.matter_team_notes to authenticated;

-- =============================================================================
-- 8. MATTER_CUSTOM_FIELDS (Campos propios del despacho para expedientes, máx 40)
-- =============================================================================
create table if not exists public.matter_custom_fields (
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

create index if not exists idx_matter_custom_fields_user
  on public.matter_custom_fields (user_id, position asc);

alter table public.matter_custom_fields enable row level security;

drop policy if exists "matter_custom_fields_lawyer_all" on public.matter_custom_fields;
create policy "matter_custom_fields_lawyer_all"
  on public.matter_custom_fields for all to authenticated
  using (auth.uid() = user_id and public.is_lawyer_user())
  with check (auth.uid() = user_id and public.is_lawyer_user());

grant select, insert, update, delete on public.matter_custom_fields to authenticated;
