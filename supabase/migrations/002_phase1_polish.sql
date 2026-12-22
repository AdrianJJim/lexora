-- =============================================================================
-- Lexora — Migración 002: Perfil completo (nombre/apellidos/avatar),
-- solicitudes de "Agendar llamada" y soporte Google OAuth.
-- Ejecutar en Supabase SQL Editor después de 001_initial_schema.sql.
-- =============================================================================

-- 1. Ampliar tabla profiles con first_name, last_name y avatar_url
alter table public.profiles
  add column if not exists first_name text not null default '',
  add column if not exists last_name text not null default '',
  add column if not exists avatar_url text not null default '';

-- Backfill seguro para perfiles existentes sin first_name
update public.profiles
set
  first_name = case
    when first_name = '' and full_name <> '' then split_part(full_name, ' ', 1)
    else first_name
  end,
  last_name = case
    when last_name = '' and position(' ' in full_name) > 0
      then trim(substring(full_name from position(' ' in full_name) + 1))
    else last_name
  end
where first_name = '';

-- 2. Actualizar trigger handle_new_user para soportar registro separado + Google OAuth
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
begin
  v_full := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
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

  insert into public.profiles (id, first_name, last_name, full_name, firm_name, avatar_url)
  values (
    new.id,
    v_first,
    v_last,
    trim(concat_ws(' ', nullif(v_first, ''), nullif(v_last, ''))),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'firm_name'), ''), 'Despacho Jurídico'),
    v_avatar
  )
  on conflict (id) do update
    set
      avatar_url = case
        when public.profiles.avatar_url = '' then excluded.avatar_url
        else public.profiles.avatar_url
      end;

  return new;
end;
$$;

-- 3. Tabla call_requests para "Agendar llamada" desde la landing pública
create table if not exists public.call_requests (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text not null,
  firm_name text not null default '',
  preferred_date date not null,
  preferred_slot text not null,
  notes text not null default '',
  status text not null default 'pendiente'
    check (status in ('pendiente', 'confirmada', 'completada', 'cancelada')),
  created_at timestamptz not null default now()
);

alter table public.call_requests enable row level security;

-- Cualquier visitante puede enviar una solicitud, pero nadie puede leer las de otros
drop policy if exists "call_requests_insert_public" on public.call_requests;
create policy "call_requests_insert_public"
  on public.call_requests for insert
  to anon, authenticated
  with check (true);

-- 4. Bucket de avatares de perfil (lectura pública, escritura aislada por user_id)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152, -- 2 MB
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

do $$
begin
  drop policy if exists "storage_avatars_public_read" on storage.objects;
  create policy "storage_avatars_public_read"
    on storage.objects for select
    to public
    using (bucket_id = 'avatars');

  drop policy if exists "storage_avatars_insert_own" on storage.objects;
  create policy "storage_avatars_insert_own"
    on storage.objects for insert
    to authenticated
    with check (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "storage_avatars_update_own" on storage.objects;
  create policy "storage_avatars_update_own"
    on storage.objects for update
    to authenticated
    using (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = auth.uid()::text
    );

  drop policy if exists "storage_avatars_delete_own" on storage.objects;
  create policy "storage_avatars_delete_own"
    on storage.objects for delete
    to authenticated
    using (
      bucket_id = 'avatars'
      and (storage.foldername(name))[1] = auth.uid()::text
    );
exception
  when insufficient_privilege then
    raise notice 'Storage avatar policies omitted due to insufficient_privilege; configure them in Supabase Storage UI.';
end;
$$;
