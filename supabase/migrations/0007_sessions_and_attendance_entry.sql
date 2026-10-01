-- Store the staff member who delivered each session and issue a readable ID for
-- every learner attendance record.
alter table public.sessions
  add column if not exists facilitator_id uuid references public.staff(id);

alter table public.session_attendance
  add column if not exists attendance_uid text;

update public.session_attendance
set attendance_uid = 'ATT-' || upper(substr(md5(id::text), 1, 12))
where attendance_uid is null;

alter table public.session_attendance
  alter column attendance_uid set not null;

create unique index if not exists session_attendance_attendance_uid_key
  on public.session_attendance(attendance_uid);

alter table public.sessions enable row level security;
alter table public.session_attendance enable row level security;

create policy "active users submit sessions" on public.sessions
  for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());

create policy "active users submit session attendance" on public.session_attendance
  for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());
