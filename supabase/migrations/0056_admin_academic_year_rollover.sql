-- Creates or corrects next-year enrolments in one admin-only operation.
-- Historical enrolments remain intact because each student has one enrolment per academic year.
create or replace function public.rollover_student_enrolments(
  p_target_academic_year_id uuid,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Only Admin users can complete an academic year rollover.';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Select at least one student for rollover.';
  end if;

  if not exists (select 1 from public.academic_years where id = p_target_academic_year_id and status = 'active') then
    raise exception 'The selected next academic year is not active.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_rows) as row_data(student_id uuid, group_id uuid, programme_group_id uuid)
    left join public.groups academic_group on academic_group.id = row_data.group_id
    left join public.school_grade_divisions academic_structure on academic_structure.id = academic_group.school_grade_division_id
    left join public.groups programme_group on programme_group.id = row_data.programme_group_id
    left join public.school_grade_divisions programme_structure on programme_structure.id = programme_group.school_grade_division_id
    where academic_group.id is null
      or programme_group.id is null
      or academic_group.status <> 'active'
      or programme_group.status <> 'active'
      or academic_structure.academic_year_id <> p_target_academic_year_id
      or programme_structure.academic_year_id <> p_target_academic_year_id
      or academic_structure.school_partner_id <> programme_structure.school_partner_id
  ) then
    raise exception 'Every proposed academic and programme group must be active, from the selected next academic year, and belong to the same School/Partner.';
  end if;

  insert into public.student_enrolments (student_id, academic_year_id, group_id, programme_group_id, status)
  select row_data.student_id, p_target_academic_year_id, row_data.group_id, row_data.programme_group_id, 'active'::public.student_status
  from jsonb_to_recordset(p_rows) as row_data(student_id uuid, group_id uuid, programme_group_id uuid)
  on conflict (student_id, academic_year_id) do update
    set group_id = excluded.group_id,
        programme_group_id = excluded.programme_group_id,
        status = 'active'::public.student_status;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.rollover_student_enrolments(uuid, jsonb) from public, anon;
grant execute on function public.rollover_student_enrolments(uuid, jsonb) to authenticated;
