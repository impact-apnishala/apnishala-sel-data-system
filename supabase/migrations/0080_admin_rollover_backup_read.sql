-- Allow the complete data export to include rollover history while keeping
-- these records readable only by active Admin accounts.
grant select on public.academic_year_rollover_runs to authenticated;
grant select on public.academic_year_rollover_run_students to authenticated;

drop policy if exists "active admins can read rollover runs" on public.academic_year_rollover_runs;
create policy "active admins can read rollover runs"
  on public.academic_year_rollover_runs
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );

drop policy if exists "active admins can read rollover run students" on public.academic_year_rollover_run_students;
create policy "active admins can read rollover run students"
  on public.academic_year_rollover_run_students
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'admin'
        and p.status = 'active'
    )
  );
