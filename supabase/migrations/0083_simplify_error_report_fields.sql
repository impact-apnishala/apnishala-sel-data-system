alter table public.system_error_reports
  alter column steps_to_reproduce drop not null,
  alter column impact drop not null;
