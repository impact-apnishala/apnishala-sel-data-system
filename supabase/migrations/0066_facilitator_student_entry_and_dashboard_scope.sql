-- Keep dashboard visibility organisation-wide, while allowing facilitators to
-- create or amend students only through their assigned Programme Groups.

create or replace function public.create_student_with_enrolment(
  p_student_uid text,
  p_name text,
  p_gender text,
  p_enrollment_year smallint,
  p_status public.student_status,
  p_joining_date date,
  p_leaving_date date,
  p_academic_group_id uuid,
  p_programme_group_id uuid,
  p_academic_year_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student_id uuid;
  v_enrolment_id uuid;
  v_academic_school uuid;
  v_programme_school uuid;
begin
  if auth.uid() is null or not public.can_submit_group(p_programme_group_id)
     or not public.can_submit_group(p_academic_group_id) then
    raise exception 'You do not have data-entry access to this student''s group';
  end if;

  select sgd.school_partner_id into v_academic_school
  from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  where g.id = p_academic_group_id and g.status = 'active' and sgd.academic_year_id = p_academic_year_id;
  select sgd.school_partner_id into v_programme_school
  from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  where g.id = p_programme_group_id and g.status = 'active' and sgd.academic_year_id = p_academic_year_id;
  if v_academic_school is null or v_programme_school is null or v_academic_school <> v_programme_school then
    raise exception 'Academic and Programme Groups must belong to the same active School/Partner and Academic Year';
  end if;

  insert into public.students (student_uid, name, gender, enrollment_year, status, joining_date, leaving_date)
  values (upper(btrim(p_student_uid)), btrim(p_name), lower(btrim(p_gender)), p_enrollment_year, p_status, p_joining_date, p_leaving_date)
  returning id into v_student_id;
  insert into public.student_enrolments (student_id, group_id, programme_group_id, academic_year_id, status)
  values (v_student_id, p_academic_group_id, p_programme_group_id, p_academic_year_id, p_status)
  returning id into v_enrolment_id;
  return jsonb_build_object('student_id', v_student_id, 'enrolment_id', v_enrolment_id);
end;
$$;

revoke all on function public.create_student_with_enrolment(text, text, text, smallint, public.student_status, date, date, uuid, uuid, uuid) from public, anon;
grant execute on function public.create_student_with_enrolment(text, text, text, smallint, public.student_status, date, date, uuid, uuid, uuid) to authenticated;

drop policy if exists "assigned users update students" on public.students;
drop policy if exists "assigned users insert students" on public.students;
create policy "assigned users insert students" on public.students for insert to authenticated
  with check (public.is_active_programme_user());

create policy "assigned users update students" on public.students for update to authenticated
  using (exists (select 1 from public.student_enrolments se where se.student_id = students.id and (public.can_submit_group(se.group_id) or public.can_submit_group(se.programme_group_id))))
  with check (exists (select 1 from public.student_enrolments se where se.student_id = students.id and (public.can_submit_group(se.group_id) or public.can_submit_group(se.programme_group_id))));

drop policy if exists "assigned users delete students" on public.students;
create policy "assigned users delete students" on public.students for delete to authenticated
  using (exists (select 1 from public.student_enrolments se where se.student_id = students.id and (public.can_submit_group(se.group_id) or public.can_submit_group(se.programme_group_id))));

drop policy if exists "assigned users update student enrolments" on public.student_enrolments;
drop policy if exists "assigned users insert student enrolments" on public.student_enrolments;
create policy "assigned users insert student enrolments" on public.student_enrolments for insert to authenticated
  with check (public.can_submit_group(group_id) or public.can_submit_group(programme_group_id));

create policy "assigned users update student enrolments" on public.student_enrolments for update to authenticated
  using (public.can_submit_group(group_id) or public.can_submit_group(programme_group_id))
  with check (public.can_submit_group(group_id) or public.can_submit_group(programme_group_id));

drop policy if exists "assigned users delete student enrolments" on public.student_enrolments;
create policy "assigned users delete student enrolments" on public.student_enrolments for delete to authenticated
  using (public.can_submit_group(group_id) or public.can_submit_group(programme_group_id));
