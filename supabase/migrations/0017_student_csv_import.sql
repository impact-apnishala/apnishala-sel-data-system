-- Admin-area CSV import. Validation completes before any student or enrolment is written.
create or replace function public.validate_student_csv_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb; v_row_number integer := 0; v_errors jsonb := '[]'::jsonb; v_row_errors text[];
  v_uid text; v_name text; v_gender text; v_code text; v_grade_text text; v_grade integer; v_division text; v_group_name text; v_year_label text; v_status text; v_joining_date text; v_leaving_date text;
  v_school_id uuid; v_year_id uuid; v_group_id uuid; v_seen_uids text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import students'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'The CSV data must be an array of rows'; end if;
  if jsonb_array_length(p_rows) = 0 then raise exception 'The CSV contains no student rows'; end if;
  if jsonb_array_length(p_rows) > 1000 then raise exception 'Import no more than 1,000 students at a time'; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1; v_row_errors := array[]::text[];
    v_uid := upper(btrim(coalesce(v_row->>'student_uid', ''))); v_name := btrim(coalesce(v_row->>'student_name', '')); v_gender := lower(btrim(coalesce(v_row->>'gender', ''))); v_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_grade_text := btrim(coalesce(v_row->>'grade', '')); v_division := upper(btrim(coalesce(v_row->>'division', ''))); v_group_name := upper(btrim(coalesce(v_row->>'group_name', ''))); v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_status := lower(replace(replace(btrim(coalesce(v_row->>'enrolment_status', '')), ' ', '_'), '-', '_')); v_joining_date := nullif(btrim(coalesce(v_row->>'joining_date', '')), ''); v_leaving_date := nullif(btrim(coalesce(v_row->>'leaving_date', '')), '');
    v_school_id := null; v_year_id := null; v_group_id := null;
    if v_uid !~ '^[A-Z0-9]{3}-[0-9]{2}-[0-9]{4}-[0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'Student UID must use XXX-GG-YYYY-NNN format.'); end if;
    if v_name = '' then v_row_errors := array_append(v_row_errors, 'Student name is required.'); end if;
    if v_gender not in ('female', 'male', 'other') then v_row_errors := array_append(v_row_errors, 'Gender must be Female, Male, or Other.'); end if;
    if v_code !~ '^[A-Z0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.'); end if;
    if v_grade_text !~ '^[0-9]{1,2}$' then
      v_row_errors := array_append(v_row_errors, 'Grade must be a number from 01 to 10.');
    elsif v_grade_text::integer not between 1 and 10 then
      v_row_errors := array_append(v_row_errors, 'Grade must be a number from 01 to 10.');
    else
      v_grade := v_grade_text::integer;
    end if;
    if v_division = '' then v_row_errors := array_append(v_row_errors, 'Division is required.'); end if;
    if v_group_name = '' then v_row_errors := array_append(v_row_errors, 'Group name is required.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_row_errors := array_append(v_row_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_status = 'passed_out' then v_status := 'pass_out'; end if;
    if v_status not in ('active', 'pass_out', 'dropout') then v_row_errors := array_append(v_row_errors, 'Enrolment status must be Active, Passed out, or Dropout.'); end if;
    if v_joining_date is null then v_row_errors := array_append(v_row_errors, 'Joining date is required.'); else begin perform v_joining_date::date; exception when others then v_row_errors := array_append(v_row_errors, 'Joining date must use YYYY-MM-DD.'); end; end if;
    if v_leaving_date is not null then begin perform v_leaving_date::date; exception when others then v_row_errors := array_append(v_row_errors, 'Leaving date must use YYYY-MM-DD.'); end; end if;
    select id into v_school_id from public.schools_partners where assigned_code = v_code and status = 'active';
    if v_school_id is null then v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.'); end if;
    select id into v_year_id from public.academic_years where label = v_year_label and status = 'active';
    if v_year_id is null then v_row_errors := array_append(v_row_errors, 'Academic year is not configured or active.'); end if;
    if v_school_id is not null and v_year_id is not null and v_grade_text ~ '^[0-9]{1,2}$' then
      select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and sgd.grade = v_grade and sgd.division = v_division and g.group_name = v_group_name and g.status = 'active';
      if v_group_id is null then v_row_errors := array_append(v_row_errors, 'No active Group matches this School/Partner, Grade, Division, and Academic Year.'); end if;
    end if;
    if v_uid = any(v_seen_uids) then v_row_errors := array_append(v_row_errors, 'Student UID appears more than once in this file.'); end if;
    v_seen_uids := array_append(v_seen_uids, v_uid);
    if exists (select 1 from public.students where student_uid = v_uid) then v_row_errors := array_append(v_row_errors, 'Student UID already exists in the database.'); end if;
    if v_uid ~ '^[A-Z0-9]{3}-[0-9]{2}-[0-9]{4}-[0-9]{3}$' then
      if substring(v_uid from 1 for 3) <> v_code then v_row_errors := array_append(v_row_errors, 'Student UID School/Partner code does not match the row.'); end if;
      if v_grade_text ~ '^[0-9]{1,2}$' and substring(v_uid from 5 for 2) <> lpad(v_grade::text, 2, '0') then v_row_errors := array_append(v_row_errors, 'Student UID grade does not match the row.'); end if;
      if v_year_label ~ '^[0-9]{4}-[0-9]{2}$' and substring(v_uid from 8 for 4) <> substring(v_year_label from 1 for 4) then v_row_errors := array_append(v_row_errors, 'Student UID enrolment year does not match the Academic Year.'); end if;
    end if;
    if coalesce(array_length(v_row_errors, 1), 0) > 0 then v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'student_uid', v_uid, 'student_name', v_name, 'errors', to_jsonb(v_row_errors))); end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

create or replace function public.import_students_csv(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_validation jsonb; v_row jsonb; v_student_id uuid; v_school_id uuid; v_year_id uuid; v_group_id uuid; v_grade integer; v_status public.student_status; v_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import students'; end if;
  v_validation := public.validate_student_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then raise exception 'Student import validation failed' using detail = v_validation::text; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_grade := btrim(v_row->>'grade')::integer;
    v_status := case lower(replace(replace(btrim(v_row->>'enrolment_status'), ' ', '_'), '-', '_')) when 'passed_out' then 'pass_out'::public.student_status else lower(replace(replace(btrim(v_row->>'enrolment_status'), ' ', '_'), '-', '_'))::public.student_status end;
    select id into v_school_id from public.schools_partners where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';
    select id into v_year_id from public.academic_years where label = btrim(v_row->>'academic_year') and status = 'active';
    select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and sgd.grade = v_grade and sgd.division = upper(btrim(v_row->>'division')) and g.group_name = upper(btrim(v_row->>'group_name')) and g.status = 'active';
    insert into public.students (student_uid, name, gender, enrollment_year, status, joining_date, leaving_date)
      values (upper(btrim(v_row->>'student_uid')), btrim(v_row->>'student_name'), lower(btrim(v_row->>'gender')), substring(btrim(v_row->>'academic_year') from 1 for 4)::smallint, v_status, btrim(v_row->>'joining_date')::date, nullif(btrim(v_row->>'leaving_date'), '')::date)
      returning id into v_student_id;
    insert into public.student_enrolments (student_id, group_id, academic_year_id, status) values (v_student_id, v_group_id, v_year_id, v_status);
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, after_data) values (auth.uid(), 'import', 'students', jsonb_build_object('imported_rows', v_imported));
  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke execute on function public.validate_student_csv_import(jsonb) from public, anon;
revoke execute on function public.import_students_csv(jsonb) from public, anon;
grant execute on function public.validate_student_csv_import(jsonb) to authenticated;
grant execute on function public.import_students_csv(jsonb) to authenticated;
