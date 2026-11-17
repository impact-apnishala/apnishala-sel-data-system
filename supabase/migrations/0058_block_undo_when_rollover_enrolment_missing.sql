-- A missing target enrolment means the rollover was changed outside this audit trail.
-- Treat it as a blocker rather than marking a partial rollback as complete.
create or replace function public.undo_academic_year_rollover(p_rollover_run_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run public.academic_year_rollover_runs%rowtype;
  v_item record;
  v_blocked integer;
  v_count integer := 0;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  ) then
    raise exception 'Only Admin users can undo an academic year rollover.';
  end if;

  select * into v_run
  from public.academic_year_rollover_runs
  where id = p_rollover_run_id
  for update;

  if v_run.id is null then
    raise exception 'This rollover record was not found.';
  end if;
  if v_run.status = 'rolled_back' then
    raise exception 'This rollover has already been undone.';
  end if;

  select count(*) into v_blocked
  from public.academic_year_rollover_run_students items
  left join public.student_enrolments enrolment on enrolment.id = items.target_enrolment_id
  where items.rollover_run_id = p_rollover_run_id
    and (
      enrolment.id is null
      or enrolment.group_id <> items.applied_group_id
      or enrolment.programme_group_id <> items.applied_programme_group_id
      or enrolment.status <> items.applied_status
      or exists (select 1 from public.session_attendance where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.assessment_records where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.one_to_one_conversations where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.caregiver_attendance_records where student_enrolment_id = enrolment.id)
    );

  if v_blocked > 0 then
    raise exception 'This rollover cannot be undone because % student enrolment(s) have been changed, removed, or now have linked programme records.', v_blocked;
  end if;

  for v_item in
    select * from public.academic_year_rollover_run_students
    where rollover_run_id = p_rollover_run_id
  loop
    if v_item.had_existing_enrolment then
      update public.student_enrolments
      set group_id = v_item.previous_group_id,
          programme_group_id = v_item.previous_programme_group_id,
          status = v_item.previous_status
      where id = v_item.target_enrolment_id;
    else
      delete from public.student_enrolments
      where id = v_item.target_enrolment_id;
    end if;
    v_count := v_count + 1;
  end loop;

  update public.academic_year_rollover_runs
  set status = 'rolled_back', rolled_back_at = now(), rolled_back_by = auth.uid()
  where id = p_rollover_run_id;

  return v_count;
end;
$$;

revoke all on function public.undo_academic_year_rollover(uuid) from public, anon;
grant execute on function public.undo_academic_year_rollover(uuid) to authenticated;
