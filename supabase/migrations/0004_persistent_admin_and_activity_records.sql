-- Persistent storage used by the first release while the individual
-- collection workflows are progressively normalised into their core tables.
create table public.admin_records (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  display_name text not null,
  status public.record_status not null default 'active',
  fields jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.programme_activity_records (
  id uuid primary key default gen_random_uuid(),
  activity_type text not null check (activity_type in ('attendance', 'conversation', 'educator', 'caregiver', 'cofacilitation', 'assessment')),
  payload jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.admin_records enable row level security;
alter table public.programme_activity_records enable row level security;

create or replace function public.can_submit_programme_data()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active');
$$;

create policy "directory managers admin records" on public.admin_records
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "active users submit programme activities" on public.programme_activity_records
  for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());
