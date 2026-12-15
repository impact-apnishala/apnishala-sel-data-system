alter table public.system_error_reports
  drop constraint if exists system_error_reports_escalation_contact_check;

alter table public.system_error_reports
  add constraint system_error_reports_escalation_contact_check
  check (escalation_contact in ('abhijeet_durve', 'akash_gaikwad', 'anand_goalkeep'));

alter table public.system_error_reports
  add column if not exists incident_status text not null default 'new'
    check (incident_status in ('new', 'in_progress', 'completed')),
  add column if not exists status_updated_at timestamptz not null default now(),
  add column if not exists status_updated_by uuid references auth.users(id);

create index if not exists system_error_reports_incident_status_idx
  on public.system_error_reports(incident_status, created_at desc);

grant update on public.system_error_reports to authenticated;

drop policy if exists "admins can update error report status" on public.system_error_reports;
create policy "admins can update error report status"
  on public.system_error_reports for update to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
    )
  );
