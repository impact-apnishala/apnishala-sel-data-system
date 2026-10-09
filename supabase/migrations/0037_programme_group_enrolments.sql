-- Academic Group is a child's formal grade/division placement. Programme Group
-- is the delivery cohort used for attendance and programme activities. They are
-- the same for historic enrolments but can differ for mixed-grade cohorts.
alter table public.student_enrolments
  add column if not exists programme_group_id uuid references public.groups(id);

update public.student_enrolments
set programme_group_id = group_id
where programme_group_id is null;

alter table public.student_enrolments
  alter column programme_group_id set not null;

create index if not exists student_enrolments_programme_group_status_idx
  on public.student_enrolments(programme_group_id, status);

-- A facilitator assigned to a delivery cohort must be able to read the
-- corresponding student enrolments and student records, including mixed grades.
drop policy if exists "assigned users read student enrolments" on public.student_enrolments;
create policy "assigned users read student enrolments"
on public.student_enrolments for select to authenticated
using (public.can_access_group(group_id) or public.can_access_group(programme_group_id));

drop policy if exists "assigned users read students" on public.students;
create policy "assigned users read students"
on public.students for select to authenticated
using (
  exists (
    select 1 from public.student_enrolments se
    where se.student_id = students.id
      and (public.can_access_group(se.group_id) or public.can_access_group(se.programme_group_id))
  )
);

-- Student CSV validation/import now explicitly receives an Academic Group and
-- a Programme Group. The latter can be any active group in the same
-- School/Partner and Academic Year, allowing mixed-grade programme cohorts.
create or replace function public.validate_student_csv_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb; v_row_number integer := 0; v_errors jsonb := '[]'::jsonb; v_row_errors text[];
  v_uid text; v_name text; v_gender text; v_code text; v_grade_text text; v_grade integer; v_division text; v_group_name text; v_programme_group_name text; v_year_label text; v_status text; v_joining_date text; v_leaving_date text;
  v_school_id uuid; v_year_id uuid; v_group_id uuid; v_programme_group_id uuid; v_seen_uids text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import students'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'The CSV data must be an array of rows'; end if;
  if jsonb_array_length(p_rows) = 0 then raise exception 'The CSV contains no student rows'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Import no more than 1,000 students at a time'; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1; v_row_errors := array[]::text[]; v_grade := null;
    v_uid := upper(btrim(coalesce(v_row->>'student_uid', ''))); v_name := btrim(coalesce(v_row->>'student_name', '')); v_gender := lower(btrim(coalesce(v_row->>'gender', ''))); v_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_grade_text := btrim(coalesce(v_row->>'grade', '')); v_division := upper(btrim(coalesce(v_row->>'division', ''))); v_group_name := upper(btrim(coalesce(v_row->>'group_name', ''))); v_programme_group_name := upper(btrim(coalesce(v_row->>'programme_group_name', ''))); v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_status := lower(replace(replace(btrim(coalesce(v_row->>'enrolment_status', '')), ' ', '_'), '-', '_')); v_joining_date := nullif(btrim(coalesce(v_row->>'joining_date', '')), ''); v_leaving_date := nullif(btrim(coalesce(v_row->>'leaving_date', '')), '');
    v_school_id := null; v_year_id := null; v_group_id := null; v_programme_group_id := null;
    if v_uid !~ '^[A-Z0-9]{3}-[0-9]{2}-[0-9]{4}-[0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'Student UID must use XXX-GG-YYYY-NNN format.'); end if;
    if v_name = '' then v_row_errors := array_append(v_row_errors, 'Student name is required.'); end if;
    if v_gender not in ('female', 'male', 'other') then v_row_errors := array_append(v_row_errors, 'Gender must be Female, Male, or Other.'); end if;
    if v_code !~ '^[A-Z0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.'); end if;
    if v_grade_text !~ '^[0-9]{1,2}$' or v_grade_text::integer not between 1 and 10 then v_row_errors := array_append(v_row_errors, 'Grade must be a number from 01 to 10.'); else v_grade := v_grade_text::integer; end if;
    if v_division = '' then v_row_errors := array_append(v_row_errors, 'Division is required.'); end if;
    if v_group_name = '' then v_row_errors := array_append(v_row_errors, 'Academic group name is required.'); end if;
    if v_programme_group_name = '' then v_row_errors := array_append(v_row_errors, 'Programme group name is required.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_row_errors := array_append(v_row_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_status = 'passed_out' then v_status := 'pass_out'; end if;
    if v_status not in ('active', 'pass_out', 'dropout') then v_row_errors := array_append(v_row_errors, 'Enrolment status must be Active, Passed out, or Dropout.'); end if;
    if v_joining_date is null then v_row_errors := array_append(v_row_errors, 'Joining date is required.'); elsif v_joining_date !~ '^\d{4}-\d{2}-\d{2}$' then v_row_errors := array_append(v_row_errors, 'Joining date must use YYYY-MM-DD.'); else begin perform v_joining_date::date; exception when others then v_row_errors := array_append(v_row_errors, 'Joining date must use YYYY-MM-DD.'); end; end if;
    if v_leaving_date is not null and v_leaving_date !~ '^\d{4}-\d{2}-\d{2}$' then v_row_errors := array_append(v_row_errors, 'Leaving date must use YYYY-MM-DD.'); end if;
    select id into v_school_id from public.schools_partners where assigned_code = v_code and status = 'active'; if v_school_id is null then v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.'); end if;
    select id into v_year_id from public.academic_years where label = v_year_label and status = 'active'; if v_year_id is null then v_row_errors := array_append(v_row_errors, 'Academic year is not configured or active.'); end if;
    if v_school_id is not null and v_year_id is not null and v_grade is not null then
      select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and sgd.grade = v_grade and sgd.division = v_division and g.group_name = v_group_name and g.status = 'active';
      if v_group_id is null then v_row_errors := array_append(v_row_errors, 'No active Academic Group matches this School/Partner, Grade, Division, and Academic Year.'); end if;
      select g.id into v_programme_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and g.group_name = v_programme_group_name and g.status = 'active';
      if v_programme_group_id is null then v_row_errors := array_append(v_row_errors, 'No active Programme Group matches this School/Partner and Academic Year.'); end if;
    end if;
    if v_uid = any(v_seen_uids) then v_row_errors := array_append(v_row_errors, 'Student UID appears more than once in this file.'); end if; v_seen_uids := array_append(v_seen_uids, v_uid);
    if exists (select 1 from public.students where student_uid = v_uid) then v_row_errors := array_append(v_row_errors, 'Student UID already exists in the database.'); end if;
    if v_uid ~ '^[A-Z0-9]{3}-[0-9]{2}-[0-9]{4}-[0-9]{3}$' then
      if substring(v_uid from 1 for 3) <> v_code then v_row_errors := array_append(v_row_errors, 'Student UID School/Partner code does not match the row.'); end if;
      if v_joining_date ~ '^\d{4}-\d{2}-\d{2}$' and substring(v_uid from 8 for 4) <> substring(v_joining_date from 1 for 4) then v_row_errors := array_append(v_row_errors, 'Student UID enrolment year does not match the Joining Date.'); end if;
    end if;
    if coalesce(array_length(v_row_errors, 1), 0) > 0 then v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'student_uid', v_uid, 'student_name', v_name, 'errors', to_jsonb(v_row_errors))); end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

create or replace function public.import_students_csv(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_validation jsonb; v_row jsonb; v_student_id uuid; v_school_id uuid; v_year_id uuid; v_group_id uuid; v_programme_group_id uuid; v_grade integer; v_status public.student_status; v_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import students'; end if;
  v_validation := public.validate_student_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then raise exception 'Student import validation failed' using detail = v_validation::text; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_grade := btrim(v_row->>'grade')::integer;
    v_status := case lower(replace(replace(btrim(v_row->>'enrolment_status'), ' ', '_'), '-', '_')) when 'passed_out' then 'pass_out'::public.student_status else lower(replace(replace(btrim(v_row->>'enrolment_status'), ' ', '_'), '-', '_'))::public.student_status end;
    select id into v_school_id from public.schools_partners where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';
    select id into v_year_id from public.academic_years where label = btrim(v_row->>'academic_year') and status = 'active';
    select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and sgd.grade = v_grade and sgd.division = upper(btrim(v_row->>'division')) and g.group_name = upper(btrim(v_row->>'group_name')) and g.status = 'active';
    select g.id into v_programme_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and g.group_name = upper(btrim(v_row->>'programme_group_name')) and g.status = 'active';
    insert into public.students (student_uid, name, gender, enrollment_year, status, joining_date, leaving_date) values (upper(btrim(v_row->>'student_uid')), btrim(v_row->>'student_name'), lower(btrim(v_row->>'gender')), substring(upper(btrim(v_row->>'student_uid')) from 8 for 4)::smallint, v_status, btrim(v_row->>'joining_date')::date, nullif(btrim(v_row->>'leaving_date'), '')::date) returning id into v_student_id;
    insert into public.student_enrolments (student_id, group_id, programme_group_id, academic_year_id, status) values (v_student_id, v_group_id, v_programme_group_id, v_year_id, v_status);
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, after_data) values (auth.uid(), 'import', 'students', jsonb_build_object('imported_rows', v_imported));
  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

-- Dashboard counts and one-to-one completion are scoped to Programme Group.
create or replace function public.dashboard_metrics(
  p_academic_year_id uuid, p_month date default null, p_school_id uuid default null, p_group_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_metrics jsonb; v_start date; v_end date;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  select start_date, coalesce(end_date, current_date) into v_start, v_end from public.academic_years where id = p_academic_year_id;
  if v_start is null then raise exception 'Academic year not found'; end if;
  if coalesce(cardinality(p_group_ids), 0) > 0 and exists (select 1 from unnest(p_group_ids) as requested_group(id) where not public.can_access_group(requested_group.id)) then raise exception 'Facilitator View can only include assigned groups'; end if;
  with base_groups as materialized (
    select g.id as group_id, g.group_name, sp.id as school_id, sp.name as school_name from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = p_academic_year_id and (p_school_id is null or sp.id = p_school_id) and (coalesce(cardinality(p_group_ids), 0) = 0 or g.id = any(p_group_ids))
  ), school_scopes as (
    select school_id as id, school_id, school_name as name, count(*)::integer as group_count, array_agg(group_id)::uuid[] as group_ids from base_groups group by school_id, school_name
  ), group_scopes as (
    select group_id as id, school_id, school_name || ' · ' || group_name as name, 1::integer as group_count, array[group_id]::uuid[] as group_ids from base_groups
  ), scopes as (
    select * from group_scopes where coalesce(cardinality(p_group_ids), 0) > 0 union all select * from school_scopes where coalesce(cardinality(p_group_ids), 0) = 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', scope.id, 'school_id', scope.school_id, 'name', scope.name, 'groups', scope.group_count,
    'students', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'completed_sessions', (select count(*)::integer from public.sessions s where s.group_id = any(scope.group_ids) and s.delivery_status = 'completed' and s.session_date between v_start and v_end and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'attendance_present', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'P' and s.session_date between v_start and v_end and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'attendance_absent', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'A' and s.session_date between v_start and v_end and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'classroom_conversations', (select count(*)::integer from public.classroom_conversations cc where cc.group_id = any(scope.group_ids) and cc.conversation_date between v_start and v_end and (p_month is null or date_trunc('month', cc.conversation_date) = date_trunc('month', p_month))),
    'one_to_one_conversations', (select count(*)::integer from public.one_to_one_conversations o join public.student_enrolments se on se.id = o.student_enrolment_id join public.students st on st.id = se.student_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'educator_engagements', (select count(*)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and ee.engagement_date between v_start and v_end and (p_month is null or date_trunc('month', ee.engagement_date) = date_trunc('month', p_month))),
    'educator_participants', (select coalesce(sum(ee.total_participants), 0)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and ee.engagement_date between v_start and v_end and (p_month is null or date_trunc('month', ee.engagement_date) = date_trunc('month', p_month))),
    'active_educators', (select count(*)::integer from public.educators e where e.school_partner_id = scope.school_id and e.status = 'active'),
    'caregiver_engagements', (select count(*)::integer from public.caregiver_engagements ce where ce.school_partner_id = scope.school_id and ce.engagement_date between v_start and v_end and (p_month is null or date_trunc('month', ce.engagement_date) = date_trunc('month', p_month))),
    'caregiver_present', (select count(*)::integer from public.caregiver_attendance_records car join public.caregiver_attendance_sessions cas on cas.id = car.attendance_session_id where cas.group_id = any(scope.group_ids) and car.status = 'P' and cas.attendance_date between v_start and v_end and (p_month is null or date_trunc('month', cas.attendance_date) = date_trunc('month', p_month))),
    'cofacilitated_sessions', (select count(*)::integer from public.cofacilitation_records cr where cr.group_id = any(scope.group_ids) and cr.cofacilitation_date between v_start and v_end and (p_month is null or date_trunc('month', cr.cofacilitation_date) = date_trunc('month', p_month))),
    'assessments', coalesce((select jsonb_object_agg(assessment_type, assessment_count) from (select ar.assessment_type, count(*)::integer as assessment_count from public.assessment_records ar where ar.group_id = any(scope.group_ids) group by ar.assessment_type) assessment_totals), '{}'::jsonb)
  )), '[]'::jsonb) into v_metrics from scopes scope;
  return v_metrics;
end;
$$;

revoke execute on function public.dashboard_metrics(uuid, date, uuid, uuid[]) from public, anon;
grant execute on function public.dashboard_metrics(uuid, date, uuid, uuid[]) to authenticated;
