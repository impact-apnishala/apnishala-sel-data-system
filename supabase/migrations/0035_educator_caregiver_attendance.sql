-- Link attendance to a recorded engagement and record educator participation.
alter table public.caregiver_attendance_sessions
  add column if not exists engagement_id uuid references public.caregiver_engagements(id);

create table if not exists public.educator_attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  attendance_date date not null,
  school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id),
  engagement_id uuid not null references public.educator_engagements(id),
  facilitator_ids uuid[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.educator_attendance_records (
  id uuid primary key default gen_random_uuid(),
  attendance_session_id uuid not null references public.educator_attendance_sessions(id) on delete cascade,
  educator_id uuid not null references public.educators(id),
  status public.attendance_status not null,
  unique(attendance_session_id, educator_id)
);

alter table public.educator_attendance_sessions enable row level security;
alter table public.educator_attendance_records enable row level security;

drop policy if exists "active users submit educator attendance sessions" on public.educator_attendance_sessions;
create policy "active users submit educator attendance sessions" on public.educator_attendance_sessions
  for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());

drop policy if exists "active users submit educator attendance records" on public.educator_attendance_records;
create policy "active users submit educator attendance records" on public.educator_attendance_records
  for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());

grant select, insert, update, delete on public.educator_attendance_sessions to authenticated;
grant select, insert, update, delete on public.educator_attendance_records to authenticated;
