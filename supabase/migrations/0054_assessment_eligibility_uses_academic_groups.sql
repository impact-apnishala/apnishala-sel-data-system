-- Programme Groups determine where a student participates. Assessment eligibility
-- follows the student's Academic Group, allowing mixed-grade Programme Groups.
create or replace function public.validate_assessment_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb; v_row_number integer := 0; v_errors jsonb := '[]'::jsonb; v_row_errors text[];
  v_student_uid text; v_year_label text; v_group_name text; v_assessment_type text; v_assessment_stage text;
  v_date_text text; v_assessment_date date; v_responses jsonb; v_enrolment_id uuid; v_grade integer;
  v_expected_keys text[]; v_key text; v_value text; v_score_min integer; v_score_max integer;
  v_import_key text; v_seen_keys text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import assessment records'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The CSV contains no assessment rows'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Import no more than 5,000 assessment rows at a time'; end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1; v_row_errors := array[]::text[];
    v_student_uid := upper(btrim(coalesce(v_row->>'student_uid', '')));
    v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_group_name := upper(btrim(coalesce(v_row->>'group_name', '')));
    v_assessment_type := lower(btrim(coalesce(v_row->>'assessment_type', '')));
    v_assessment_stage := lower(btrim(coalesce(v_row->>'assessment_stage', '')));
    v_date_text := nullif(btrim(coalesce(v_row->>'assessment_date', '')), '');
    v_assessment_date := null; v_responses := null; v_enrolment_id := null; v_grade := null; v_expected_keys := null;

    if v_student_uid = '' then v_row_errors := array_append(v_row_errors, 'Student UID is required.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_row_errors := array_append(v_row_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_group_name = '' then v_row_errors := array_append(v_row_errors, 'Programme Group name is required.'); end if;
    if v_assessment_type not in ('obs_k_to_3', 'obs_4_to_10', 'sjt', 'sr') then v_row_errors := array_append(v_row_errors, 'Assessment type must be obs_k_to_3, obs_4_to_10, sjt, or sr.'); end if;
    if v_assessment_stage not in ('pre', 'post') then v_row_errors := array_append(v_row_errors, 'Assessment stage must be pre or post.'); end if;
    if v_date_text is null or v_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      v_row_errors := array_append(v_row_errors, 'Assessment date must use YYYY-MM-DD.');
    else begin v_assessment_date := v_date_text::date; exception when others then v_row_errors := array_append(v_row_errors, 'Assessment date must use YYYY-MM-DD.'); end; end if;
    begin v_responses := (v_row->>'item_responses')::jsonb; if jsonb_typeof(v_responses) <> 'object' then v_row_errors := array_append(v_row_errors, 'Item responses must be a JSON object.'); end if; exception when others then v_row_errors := array_append(v_row_errors, 'Item responses must be valid JSON.'); end;

    if v_assessment_type = 'obs_k_to_3' then select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 14) i; v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'obs_4_to_10' then select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 31) i; v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'sr' then select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 29) i; v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'sjt' then select array_agg(n::text || l order by n, l) into v_expected_keys from generate_series(1, 12) n cross join unnest(array['a','b','c','d']) l; v_score_min := 0; v_score_max := 3;
    end if;
    if v_responses is not null and jsonb_typeof(v_responses) = 'object' and v_expected_keys is not null then
      foreach v_key in array v_expected_keys loop if not v_responses ? v_key then v_row_errors := array_append(v_row_errors, 'Item responses are missing key "' || v_key || '".'); end if; end loop;
      for v_key in select key from jsonb_object_keys(v_responses) key loop
        if not v_key = any(v_expected_keys) then v_row_errors := array_append(v_row_errors, 'Item responses include unexpected key "' || v_key || '".');
        else v_value := v_responses->>v_key; if v_value !~ '^[0-9]+$' or v_value::integer not between v_score_min and v_score_max then v_row_errors := array_append(v_row_errors, 'Response for "' || v_key || '" must be a whole-number score from ' || v_score_min || ' to ' || v_score_max || '.'); end if;
        end if;
      end loop;
    end if;

    select se.id, academic_structure.grade into v_enrolment_id, v_grade
    from public.students s join public.student_enrolments se on se.student_id = s.id
    join public.academic_years ay on ay.id = se.academic_year_id
    join public.groups programme_group on programme_group.id = se.programme_group_id
    join public.groups academic_group on academic_group.id = se.group_id
    join public.school_grade_divisions academic_structure on academic_structure.id = academic_group.school_grade_division_id
    where s.student_uid = v_student_uid and s.status = 'active' and ay.label = v_year_label and ay.status = 'active'
      and se.status = 'active' and programme_group.status = 'active' and upper(programme_group.group_name) = v_group_name limit 1;
    if v_enrolment_id is null then v_row_errors := array_append(v_row_errors, 'No active Programme Group matches this student, group, and Academic Year.'); end if;
    if v_grade is not null then
      if v_assessment_type = 'obs_k_to_3' and v_grade not between 1 and 3 then v_row_errors := array_append(v_row_errors, 'OBS (K to 3) is only valid for students in Academic Grades 1 to 3.');
      elsif v_assessment_type = 'obs_4_to_10' and v_grade not between 4 and 10 then v_row_errors := array_append(v_row_errors, 'OBS (4 to 10) is only valid for students in Academic Grades 4 to 10.');
      elsif v_assessment_type in ('sjt', 'sr') and v_grade not between 6 and 10 then v_row_errors := array_append(v_row_errors, upper(v_assessment_type) || ' is only valid for students in Academic Grades 6 to 10.'); end if;
    end if;
    v_import_key := v_student_uid || '|' || v_year_label || '|' || v_group_name || '|' || v_assessment_type || '|' || v_assessment_stage || '|' || coalesce(v_date_text, '');
    if v_import_key = any(v_seen_keys) then v_row_errors := array_append(v_row_errors, 'This student, Programme Group, assessment type, stage, and date appear more than once in this file.'); end if;
    v_seen_keys := array_append(v_seen_keys, v_import_key);
    if cardinality(v_row_errors) > 0 then v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'student_uid', v_student_uid, 'errors', to_jsonb(v_row_errors))); end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

-- Completion denominators and numerators use the same academic-grade rule.
create or replace function public.dashboard_assessment_completion(
  p_academic_year_id uuid, p_school_id uuid default null, p_group_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_metrics jsonb;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  if coalesce(cardinality(p_group_ids), 0) > 0 and exists (select 1 from unnest(p_group_ids) as requested_group(id) where not public.can_access_group(requested_group.id)) then raise exception 'Facilitator View can only include assigned groups'; end if;
  with base_groups as materialized (
    select g.id as group_id, sp.id as school_id, sp.name as school_name from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id
    where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = p_academic_year_id and (p_school_id is null or sp.id = p_school_id) and (coalesce(cardinality(p_group_ids), 0) = 0 or g.id = any(p_group_ids))
  ), school_scopes as (select school_id as id, array_agg(group_id)::uuid[] as group_ids from base_groups group by school_id), group_scopes as (select group_id as id, array[group_id]::uuid[] as group_ids from base_groups), scopes as (select * from group_scopes where coalesce(cardinality(p_group_ids), 0) > 0 union all select * from school_scopes where coalesce(cardinality(p_group_ids), 0) = 0)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', scope.id,
    'eligible', jsonb_build_object(
      'obs_k_to_3', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 1 and 3),
      'obs_4_to_10', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 4 and 10),
      'sjt', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 6 and 10),
      'sr', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 6 and 10)
    ),
    'completed', coalesce((select jsonb_object_agg(assessment_type, assessment_count) from (
      select ar.assessment_type, count(distinct ar.student_enrolment_id)::integer as assessment_count from public.assessment_records ar join public.student_enrolments se on se.id = ar.student_enrolment_id join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id
      where ar.group_id = any(scope.group_ids) and se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and ((ar.assessment_type = 'obs_k_to_3' and academic_structure.grade between 1 and 3) or (ar.assessment_type = 'obs_4_to_10' and academic_structure.grade between 4 and 10) or (ar.assessment_type in ('sjt', 'sr') and academic_structure.grade between 6 and 10)) group by ar.assessment_type
    ) assessment_totals), '{}'::jsonb)
  )), '[]'::jsonb) into v_metrics from scopes scope;
  return v_metrics;
end;
$$;

revoke execute on function public.validate_assessment_csv_import(jsonb) from public, anon;
revoke execute on function public.dashboard_assessment_completion(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.validate_assessment_csv_import(jsonb) to authenticated;
grant execute on function public.dashboard_assessment_completion(uuid, uuid, uuid[]) to authenticated;

create or replace function public.dashboard_metrics_range(
  p_academic_year_id uuid, p_start date, p_end date, p_school_id uuid default null, p_group_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_metrics jsonb;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  if p_start is null or p_end is null or p_end < p_start then raise exception 'A valid reporting period is required'; end if;
  if coalesce(cardinality(p_group_ids), 0) > 0 and exists (select 1 from unnest(p_group_ids) as requested_group(id) where not public.can_access_group(requested_group.id)) then raise exception 'Facilitator View can only include assigned groups'; end if;
  with base_groups as materialized (
    select g.id as group_id, sp.id as school_id, sp.name as school_name from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id
    where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = p_academic_year_id and (p_school_id is null or sp.id = p_school_id) and (coalesce(cardinality(p_group_ids), 0) = 0 or g.id = any(p_group_ids))
  ), school_scopes as (
    select school_id as id, school_id, school_name as name, count(*)::integer as group_count, array_agg(group_id)::uuid[] as group_ids from base_groups group by school_id, school_name
  ), group_scopes as (
    select group_id as id, school_id, school_name as name, 1::integer as group_count, array[group_id]::uuid[] as group_ids from base_groups
  ), scopes as (
    select * from group_scopes where coalesce(cardinality(p_group_ids), 0) > 0 union all select * from school_scopes where coalesce(cardinality(p_group_ids), 0) = 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', scope.id, 'school_id', scope.school_id, 'name', scope.name, 'groups', scope.group_count,
    'students', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'completed_sessions', (select count(*)::integer from public.sessions s where s.group_id = any(scope.group_ids) and s.delivery_status = 'completed' and s.session_date between p_start and p_end),
    'attendance_present', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'P' and s.session_date between p_start and p_end),
    'attendance_absent', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'A' and s.session_date between p_start and p_end),
    'classroom_conversations', (select count(*)::integer from public.classroom_conversations cc where cc.group_id = any(scope.group_ids) and cc.conversation_date between p_start and p_end),
    'one_to_one_conversations', (select count(*)::integer from public.one_to_one_conversations o join public.student_enrolments se on se.id = o.student_enrolment_id join public.students st on st.id = se.student_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'educator_engagements', (select count(*)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and ee.engagement_date between p_start and p_end),
    'educator_participants', (select coalesce(sum(ee.total_participants), 0)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and ee.engagement_date between p_start and p_end),
    'active_educators', (select count(*)::integer from public.educators e where e.school_partner_id = scope.school_id and e.status = 'active'),
    'educator_attendance_present', (select count(*)::integer from public.educator_attendance_records ear join public.educator_attendance_sessions eas on eas.id = ear.attendance_session_id where eas.school_partner_id = scope.school_id and eas.attendance_date between p_start and p_end and ear.status = 'P'),
    'educator_attendance_marked', (select count(*)::integer from public.educator_attendance_records ear join public.educator_attendance_sessions eas on eas.id = ear.attendance_session_id where eas.school_partner_id = scope.school_id and eas.attendance_date between p_start and p_end and ear.status in ('P', 'A')),
    'caregiver_engagements', (select count(*)::integer from public.caregiver_engagements ce where ce.school_partner_id = scope.school_id and ce.engagement_date between p_start and p_end),
    'caregiver_present', (select count(*)::integer from public.caregiver_attendance_records car join public.caregiver_attendance_sessions cas on cas.id = car.attendance_session_id where cas.group_id = any(scope.group_ids) and car.status = 'P' and cas.attendance_date between p_start and p_end),
    'cofacilitated_sessions', (select count(*)::integer from public.cofacilitation_records cr where cr.group_id = any(scope.group_ids) and cr.cofacilitation_date between p_start and p_end),
    'assessment_eligible', jsonb_build_object(
      'obs_k_to_3', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 1 and 3),
      'obs_4_to_10', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 4 and 10),
      'sjt', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 6 and 10),
      'sr', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and academic_structure.grade between 6 and 10)
    ),
    'assessments', coalesce((select jsonb_object_agg(assessment_type, assessment_count) from (
      select ar.assessment_type, count(distinct ar.student_enrolment_id)::integer as assessment_count from public.assessment_records ar join public.student_enrolments se on se.id = ar.student_enrolment_id join public.students st on st.id = se.student_id join public.groups ag on ag.id = se.group_id join public.school_grade_divisions academic_structure on academic_structure.id = ag.school_grade_division_id
      where ar.group_id = any(scope.group_ids) and se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and ((ar.assessment_type = 'obs_k_to_3' and academic_structure.grade between 1 and 3) or (ar.assessment_type = 'obs_4_to_10' and academic_structure.grade between 4 and 10) or (ar.assessment_type in ('sjt', 'sr') and academic_structure.grade between 6 and 10)) group by ar.assessment_type
    ) assessment_totals), '{}'::jsonb)
  )), '[]'::jsonb) into v_metrics from scopes scope;
  return v_metrics;
end;
$$;

revoke execute on function public.dashboard_metrics_range(uuid, date, date, uuid, uuid[]) from public, anon;
grant execute on function public.dashboard_metrics_range(uuid, date, date, uuid, uuid[]) to authenticated;
