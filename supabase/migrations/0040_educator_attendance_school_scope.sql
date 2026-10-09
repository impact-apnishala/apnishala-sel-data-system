-- Educator attendance belongs to a School/Partner, not an individual group.
alter table public.educator_attendance_sessions
  alter column group_id drop not null;
