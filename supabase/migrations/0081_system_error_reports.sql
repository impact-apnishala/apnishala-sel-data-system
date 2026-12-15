create table if not exists public.system_error_reports (
  id uuid primary key default gen_random_uuid(),
  reported_by uuid not null references auth.users(id),
  reporter_name text not null,
  reporter_email text not null,
  reporter_role text not null,
  page_number text not null,
  page_name text not null,
  page_other text,
  chart_reference text,
  error_type text not null,
  error_type_other text,
  description text not null,
  steps_to_reproduce text not null,
  exact_error_message text,
  impact text not null,
  attempted_workaround text,
  screenshot_link text,
  record_reference text,
  severity text not null check (severity in ('urgent', 'high', 'normal', 'low')),
  escalation_contact text not null check (escalation_contact in ('abhijeet_durve', 'akash_gaikwad')),
  notification_status text not null default 'pending' check (notification_status in ('pending', 'sent', 'failed', 'config_missing')),
  notification_error text,
  notification_message_id text,
  created_at timestamptz not null default now()
);

create index if not exists system_error_reports_created_at_idx
  on public.system_error_reports(created_at desc);
create index if not exists system_error_reports_reported_by_idx
  on public.system_error_reports(reported_by, created_at desc);

alter table public.system_error_reports enable row level security;
grant insert, select on public.system_error_reports to authenticated;
revoke all on public.system_error_reports from anon;

drop policy if exists "users can submit their own error reports" on public.system_error_reports;
create policy "users can submit their own error reports"
  on public.system_error_reports for insert to authenticated
  with check (reported_by = auth.uid() and notification_status = 'pending' and notification_error is null and notification_message_id is null);

drop policy if exists "users can read their own error reports" on public.system_error_reports;
create policy "users can read their own error reports"
  on public.system_error_reports for select to authenticated
  using (
    reported_by = auth.uid()
    or exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
    )
  );
