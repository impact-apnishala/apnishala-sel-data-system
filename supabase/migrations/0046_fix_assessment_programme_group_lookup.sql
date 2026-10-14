-- Validate assessment imports against the student's active Programme Group.
-- This deliberately uses student_enrolments.programme_group_id rather than
-- reconstructing the relationship from school/grade structures.

create or replace function public.validate_assessment_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_row_number integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_student_uid text;
  v_year_label text;
  v_group_name text;
  v_assessment_type text;
  v_assessment_stage text;
  v_date_text text;
  v_assessment_date date;
  v_responses jsonb;
  v_enrolment_id uuid;
  v_grade integer;
  v_expected_keys text[];
  v_key text;
  v_value text;
  v_score_min integer;
  v_score_max integer;
  v_import_key text;
  v_seen_keys text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import assessment records';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The CSV contains no assessment rows';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import no more than 5,000 assessment rows at a time';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    v_student_uid := upper(btrim(coalesce(v_row->>'student_uid', '')));
    v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_group_name := upper(btrim(coalesce(v_row->>'group_name', '')));
    v_assessment_type := lower(btrim(coalesce(v_row->>'assessment_type', '')));
    v_assessment_stage := lower(btrim(coalesce(v_row->>'assessment_stage', '')));
    v_date_text := nullif(btrim(coalesce(v_row->>'assessment_date', '')), '');
    v_assessment_date := null;
    v_responses := null;
    v_enrolment_id := null;
    v_grade := null;
    v_expected_keys := null;

    if v_student_uid = '' then v_row_errors := array_append(v_row_errors, 'Student UID is required.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_row_errors := array_append(v_row_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_group_name = '' then v_row_errors := array_append(v_row_errors, 'Programme Group name is required.'); end if;
    if v_assessment_type not in ('obs_k_to_3', 'obs_4_to_10', 'sjt', 'sr') then v_row_errors := array_append(v_row_errors, 'Assessment type must be obs_k_to_3, obs_4_to_10, sjt, or sr.'); end if;
    if v_assessment_stage not in ('pre', 'post') then v_row_errors := array_append(v_row_errors, 'Assessment stage must be pre or post.'); end if;
    if v_date_text is null or v_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      v_row_errors := array_append(v_row_errors, 'Assessment date must use YYYY-MM-DD.');
    else
      begin v_assessment_date := v_date_text::date;
      exception when others then v_row_errors := array_append(v_row_errors, 'Assessment date must use YYYY-MM-DD.');
      end;
    end if;
    begin
      v_responses := (v_row->>'item_responses')::jsonb;
      if jsonb_typeof(v_responses) <> 'object' then v_row_errors := array_append(v_row_errors, 'Item responses must be a JSON object.'); end if;
    exception when others then v_row_errors := array_append(v_row_errors, 'Item responses must be valid JSON.');
    end;

    if v_assessment_type = 'obs_k_to_3' then
      select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 14) i;
      v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'obs_4_to_10' then
      select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 31) i;
      v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'sr' then
      select array_agg(i::text order by i) into v_expected_keys from generate_series(0, 29) i;
      v_score_min := 1; v_score_max := 4;
    elsif v_assessment_type = 'sjt' then
      select array_agg(n::text || l order by n, l) into v_expected_keys
      from generate_series(1, 12) n cross join unnest(array['a','b','c','d']) l;
      v_score_min := 0; v_score_max := 3;
    end if;

    if v_responses is not null and jsonb_typeof(v_responses) = 'object' and v_expected_keys is not null then
      foreach v_key in array v_expected_keys loop
        if not v_responses ? v_key then v_row_errors := array_append(v_row_errors, 'Item responses are missing key "' || v_key || '".'); end if;
      end loop;
      for v_key in select key from jsonb_object_keys(v_responses) key loop
        if not v_key = any(v_expected_keys) then
          v_row_errors := array_append(v_row_errors, 'Item responses include unexpected key "' || v_key || '".');
        else
          v_value := v_responses->>v_key;
          if v_value !~ '^[0-9]+$' or v_value::integer not between v_score_min and v_score_max then
            v_row_errors := array_append(v_row_errors, 'Response for "' || v_key || '" must be a whole-number score from ' || v_score_min || ' to ' || v_score_max || '.');
          end if;
        end if;
      end loop;
    end if;

    select se.id, academic_structure.grade
    into v_enrolment_id, v_grade
    from public.students s
    join public.student_enrolments se on se.student_id = s.id
    join public.academic_years ay on ay.id = se.academic_year_id
    join public.groups programme_group on programme_group.id = se.programme_group_id
    join public.groups academic_group on academic_group.id = se.group_id
    join public.school_grade_divisions academic_structure on academic_structure.id = academic_group.school_grade_division_id
    where s.student_uid = v_student_uid
      and s.status = 'active'
      and ay.label = v_year_label
      and ay.status = 'active'
      and se.status = 'active'
      and programme_group.status = 'active'
      and upper(programme_group.group_name) = v_group_name
    limit 1;
    if v_enrolment_id is null then
      v_row_errors := array_append(v_row_errors, 'No active Programme Group matches this student, group, and Academic Year.');
    end if;

    if v_grade is not null then
      if v_assessment_type = 'obs_k_to_3' and v_grade not between 1 and 3 then
        v_row_errors := array_append(v_row_errors, 'OBS (K to 3) is only valid for students in Academic Grades 1, 2 and 3.');
      elsif v_assessment_type = 'obs_4_to_10' and v_grade not between 4 and 10 then
        v_row_errors := array_append(v_row_errors, 'OBS (4 to 10) is only valid for students in Academic Grades 4 to 10.');
      elsif v_assessment_type in ('sjt', 'sr') and v_grade not between 6 and 10 then
        v_row_errors := array_append(v_row_errors, upper(v_assessment_type) || ' is only valid for students in Academic Grades 6 to 10.');
      end if;
    end if;

    v_import_key := v_student_uid || '|' || v_year_label || '|' || v_group_name || '|' || v_assessment_type || '|' || v_assessment_stage || '|' || coalesce(v_date_text, '');
    if v_import_key = any(v_seen_keys) then v_row_errors := array_append(v_row_errors, 'This student, Programme Group, assessment type, stage, and date appear more than once in this file.'); end if;
    v_seen_keys := array_append(v_seen_keys, v_import_key);
    if cardinality(v_row_errors) > 0 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'student_uid', v_student_uid, 'errors', to_jsonb(v_row_errors)));
    end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

create or replace function public.import_assessment_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_row jsonb;
  v_enrolment_id uuid;
  v_group_id uuid;
  v_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import assessment records'; end if;
  v_validation := public.validate_assessment_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then raise exception 'Assessment import validation failed' using detail = v_validation::text; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    select se.id, se.programme_group_id into v_enrolment_id, v_group_id
    from public.students s
    join public.student_enrolments se on se.student_id = s.id
    join public.academic_years ay on ay.id = se.academic_year_id
    join public.groups programme_group on programme_group.id = se.programme_group_id
    where s.student_uid = upper(btrim(v_row->>'student_uid'))
      and s.status = 'active' and ay.label = btrim(v_row->>'academic_year') and ay.status = 'active'
      and se.status = 'active' and programme_group.status = 'active'
      and upper(programme_group.group_name) = upper(btrim(v_row->>'group_name'))
    limit 1;
    insert into public.assessment_records (assessment_type, assessment_stage, group_id, student_enrolment_id, assessment_date, item_responses, created_by)
    values (lower(btrim(v_row->>'assessment_type')), lower(btrim(v_row->>'assessment_stage')), v_group_id, v_enrolment_id, btrim(v_row->>'assessment_date')::date, (v_row->>'item_responses')::jsonb, auth.uid())
    on conflict (assessment_type, assessment_stage, student_enrolment_id, assessment_date)
    do update set group_id = excluded.group_id, item_responses = excluded.item_responses, updated_at = now();
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, after_data) values (auth.uid(), 'import', 'assessments', jsonb_build_object('imported_rows', v_imported));
  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke execute on function public.validate_assessment_csv_import(jsonb) from public, anon;
revoke execute on function public.import_assessment_csv_import(jsonb) from public, anon;
grant execute on function public.validate_assessment_csv_import(jsonb) to authenticated;
grant execute on function public.import_assessment_csv_import(jsonb) to authenticated;
