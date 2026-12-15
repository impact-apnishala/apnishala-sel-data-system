-- Download an existing-student roster and safely add/update one enrolment per
-- Student UID + Academic Year. Student profile data and other years are untouched.

create or replace function public.download_bulk_existing_student_enrolment_roster(
  p_school_partner_id uuid default null,
  p_academic_year_label text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_target_year_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then
    raise exception 'Only programme directory managers can download this roster';
  end if;
  select ay.id into v_target_year_id
  from public.academic_years ay
  where ay.label = btrim(coalesce(p_academic_year_label, ''));
  if v_target_year_id is null then raise exception 'Choose a configured Academic Year'; end if;
  if p_school_partner_id is not null and not exists (
    select 1 from public.schools_partners sp where sp.id = p_school_partner_id
  ) then raise exception 'School/Partner was not found'; end if;

  with roster as (
    select
      s.student_uid,
      s.name as student_name,
      coalesce(selected_school.assigned_code, latest.school_partner_code, '') as school_partner_code,
      p_academic_year_label as academic_year,
      coalesce(latest.academic_group_name, '') as academic_group_name,
      coalesce(latest.programme_group_name, '') as programme_group_name,
      coalesce(latest.enrolment_status, s.status::text) as enrolment_status
    from public.students s
    left join public.schools_partners selected_school on selected_school.id = p_school_partner_id
    left join lateral (
      select
        sp.id as school_partner_id,
        sp.assigned_code as school_partner_code,
        ag.group_name as academic_group_name,
        pg.group_name as programme_group_name,
        se.status::text as enrolment_status
      from public.student_enrolments se
      join public.academic_years ay on ay.id = se.academic_year_id
      join public.groups ag on ag.id = se.group_id
      join public.school_grade_divisions agsd on agsd.id = ag.school_grade_division_id
      join public.schools_partners sp on sp.id = agsd.school_partner_id
      left join public.groups pg on pg.id = se.programme_group_id
      left join public.school_grade_divisions pgsd on pgsd.id = pg.school_grade_division_id
      where se.student_id = s.id
        and (pgsd.school_partner_id is null or agsd.school_partner_id = pgsd.school_partner_id)
        and (p_school_partner_id is null or sp.id = p_school_partner_id)
      order by (se.academic_year_id = v_target_year_id) desc, ay.start_date desc nulls last, se.id desc
      limit 1
    ) latest on true
    where p_school_partner_id is null or latest.school_partner_id = p_school_partner_id
  )
  select coalesce(jsonb_agg(to_jsonb(roster) order by roster.student_name, roster.student_uid), '[]'::jsonb)
  into v_result
  from roster;
  return v_result;
end;
$function$;

create or replace function public.validate_bulk_manage_existing_student_enrolments(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  r jsonb;
  v_index integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_seen text[] := '{}';
  v_uid text;
  v_code text;
  v_year_label text;
  v_status text;
  v_key text;
  v_school_id uuid;
  v_year_id uuid;
  v_student_id uuid;
  v_academic_group_id uuid;
  v_programme_group_id uuid;
  v_add_rows integer := 0;
  v_update_rows integer := 0;
  v_column text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then
    raise exception 'Only programme directory managers can validate these enrolments';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or coalesce(jsonb_array_length(p_rows), 0) = 0 then
    raise exception 'The CSV contains no enrolment rows';
  end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Upload no more than 2,000 rows at a time'; end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    v_row_errors := array[]::text[];
    if jsonb_typeof(r) <> 'object' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_index + 1, 'errors', jsonb_build_array('Each CSV row must be an object with the expected column names.')));
      continue;
    end if;
    for v_column in select jsonb_object_keys(r) loop
      if v_column not in ('student_uid','student_name','school_partner_code','academic_year','academic_group_name','programme_group_name','enrolment_status') then
        v_row_errors := array_append(v_row_errors, 'Unmapped column ' || v_column || '. Remove it or use the supplied template.');
      end if;
    end loop;

    v_uid := upper(btrim(coalesce(r->>'student_uid','')));
    v_code := upper(btrim(coalesce(r->>'school_partner_code','')));
    v_year_label := btrim(coalesce(r->>'academic_year',''));
    v_status := lower(replace(replace(btrim(coalesce(r->>'enrolment_status','')),' ','_'),'-','_'));
    if v_uid = '' then v_row_errors := array_append(v_row_errors, 'Student UID is required.'); end if;
    if v_code = '' then v_row_errors := array_append(v_row_errors, 'School/Partner code is required.'); end if;
    if v_year_label = '' then v_row_errors := array_append(v_row_errors, 'Academic Year is required.'); end if;
    if btrim(coalesce(r->>'academic_group_name','')) = '' then v_row_errors := array_append(v_row_errors, 'Academic Group is required.'); end if;
    if btrim(coalesce(r->>'programme_group_name','')) = '' then v_row_errors := array_append(v_row_errors, 'Programme Group is required.'); end if;
    if v_status = 'passed_out' then v_status := 'pass_out'; end if;
    if v_status is null or v_status not in ('active','dropout','pass_out') then v_row_errors := array_append(v_row_errors, 'Enrolment status must be Active, Dropout or Passed out.'); end if;

    select s.id into v_student_id from public.students s where upper(s.student_uid) = v_uid;
    if v_student_id is null then v_row_errors := array_append(v_row_errors, 'Student UID does not match an existing student.'); end if;
    select sp.id into v_school_id from public.schools_partners sp where upper(sp.assigned_code) = v_code;
    if v_school_id is null then v_row_errors := array_append(v_row_errors, 'School/Partner code does not match Manage Schools.'); end if;
    select ay.id into v_year_id from public.academic_years ay where ay.label = v_year_label;
    if v_year_id is null then v_row_errors := array_append(v_row_errors, 'Academic Year is not configured.'); end if;

    if v_school_id is not null and v_year_id is not null then
      select g.id into v_academic_group_id
      from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id
        and upper(btrim(g.group_name)) = upper(btrim(coalesce(r->>'academic_group_name','')))
      limit 1;
      if v_academic_group_id is null then v_row_errors := array_append(v_row_errors, 'Academic Group does not match this School/Partner and Academic Year.'); end if;
      select g.id into v_programme_group_id
      from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id
        and upper(btrim(g.group_name)) = upper(btrim(coalesce(r->>'programme_group_name','')))
      limit 1;
      if v_programme_group_id is null then v_row_errors := array_append(v_row_errors, 'Programme Group does not match this School/Partner and Academic Year.'); end if;
      if not exists (select 1 from public.school_partner_academic_years spay where spay.school_partner_id = v_school_id and spay.academic_year_id = v_year_id and spay.status = 'active') then
        v_row_errors := array_append(v_row_errors, 'Activate this School/Partner for the selected Academic Year in Manage Schools & Groups first.');
      end if;
    end if;

    v_key := v_uid || '|' || v_year_label;
    if v_key = any(v_seen) then v_row_errors := array_append(v_row_errors, 'This Student UID and Academic Year combination appears more than once in the file.'); end if;
    v_seen := array_append(v_seen, v_key);
    if coalesce(array_length(v_row_errors,1),0) = 0 then
      if exists (select 1 from public.student_enrolments se where se.student_id = v_student_id and se.academic_year_id = v_year_id) then v_update_rows := v_update_rows + 1;
      else v_add_rows := v_add_rows + 1; end if;
    else
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_index + 1, 'errors', to_jsonb(v_row_errors)));
    end if;
  end loop;
  return jsonb_build_object(
    'valid', jsonb_array_length(v_errors) = 0,
    'summary', jsonb_build_object('total_rows', v_index, 'valid_rows', v_index - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors), 'add_rows', v_add_rows, 'update_rows', v_update_rows),
    'errors', v_errors
  );
end;
$function$;

create or replace function public.import_bulk_manage_existing_student_enrolments(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_validation jsonb;
  r jsonb;
  v_student_id uuid;
  v_school_id uuid;
  v_year_id uuid;
  v_academic_group_id uuid;
  v_programme_group_id uuid;
  v_status public.student_status;
  v_added integer := 0;
  v_updated integer := 0;
  v_existed boolean;
  v_imported integer := 0;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then
    raise exception 'Only programme directory managers can update these enrolments';
  end if;
  v_validation := public.validate_bulk_manage_existing_student_enrolments(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'Existing student enrolment validation failed' using detail = v_validation::text;
  end if;

  for r in select value from jsonb_array_elements(p_rows) loop
    select s.id into v_student_id from public.students s where upper(s.student_uid) = upper(btrim(r->>'student_uid'));
    select sp.id into v_school_id from public.schools_partners sp where upper(sp.assigned_code) = upper(btrim(r->>'school_partner_code'));
    select ay.id into v_year_id from public.academic_years ay where ay.label = btrim(r->>'academic_year');
    select g.id into v_academic_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and upper(btrim(g.group_name)) = upper(btrim(r->>'academic_group_name')) limit 1;
    select g.id into v_programme_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id and upper(btrim(g.group_name)) = upper(btrim(r->>'programme_group_name')) limit 1;
    v_status := case lower(replace(replace(btrim(r->>'enrolment_status'),' ','_'),'-','_')) when 'passed_out' then 'pass_out'::public.student_status else lower(replace(replace(btrim(r->>'enrolment_status'),' ','_'),'-','_'))::public.student_status end;
    select exists (select 1 from public.student_enrolments se where se.student_id = v_student_id and se.academic_year_id = v_year_id) into v_existed;
    insert into public.student_enrolments(student_id, group_id, programme_group_id, academic_year_id, status)
    values (v_student_id, v_academic_group_id, v_programme_group_id, v_year_id, v_status)
    on conflict (student_id, academic_year_id) do update
      set group_id = excluded.group_id,
          programme_group_id = excluded.programme_group_id,
          status = excluded.status;
    if v_existed then v_updated := v_updated + 1; else v_added := v_added + 1; end if;
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log(actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'bulk_manage_existing_student_enrolments', 'student_enrolments', jsonb_build_object('imported_rows', v_imported, 'added_rows', v_added, 'updated_rows', v_updated));
  return jsonb_build_object('imported_rows', v_imported, 'added_rows', v_added, 'updated_rows', v_updated);
end;
$function$;

revoke all on function public.download_bulk_existing_student_enrolment_roster(uuid, text) from public, anon;
revoke all on function public.validate_bulk_manage_existing_student_enrolments(jsonb) from public, anon;
revoke all on function public.import_bulk_manage_existing_student_enrolments(jsonb) from public, anon;
grant execute on function public.download_bulk_existing_student_enrolment_roster(uuid, text) to authenticated;
grant execute on function public.validate_bulk_manage_existing_student_enrolments(jsonb) to authenticated;
grant execute on function public.import_bulk_manage_existing_student_enrolments(jsonb) to authenticated;

notify pgrst, 'reload schema';
