alter table public.system_error_reports
  drop constraint if exists system_error_reports_incident_status_check;

update public.system_error_reports
set incident_status = 'resolved'
where incident_status = 'completed';

alter table public.system_error_reports
  add constraint system_error_reports_incident_status_check
  check (incident_status in ('new', 'in_progress', 'resolved'));
