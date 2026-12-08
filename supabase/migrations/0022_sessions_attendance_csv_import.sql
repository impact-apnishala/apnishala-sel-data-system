-- Import sessions and their learner attendance as one atomic, admin-only operation.
-- Attendance rows must refer to a session in the accompanying Sessions CSV.

create or replace function public.validate_sessions_attendance_csv_import(
  p_sessions jsonb,
  p_attendance jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_session_row jsonb;
  v_row_number integer := 0;
  v_session_errors jsonb := '[]'::jsonb;
  v_attendance_errors jsonb := '[]'::jsonb;
  v_errors text[];
  v_session_uid text;
  v_attendance_uid text;
  v_school_code text;
  v_year_label text;
  v_group_name text;
  v_date_text text;
  v_facilitator_email text;
  v_topic text;
  v_delivery_status text;
  v_student_uid text;
  v_attendance_status text;
  v_school_id uuid;
  v_year_id uuid;
  v_group_id uuid;
  v_enrolment_id uuid;
  v_seen_sessions text[] := '{}';
  v_seen_attendance_uids text[] := '{}';
  v_seen_session_students text[] := '{}';
  v_session_count integer := 0;
  v_attendance_count integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import sessions and attendance';
  end if;
  if jsonb_typeof(p_sessions) <> 'array' or jsonb_typeof(p_attendance) <> 'array' then
    raise exception 'Both Sessions and Attendance CSV data must be arrays of rows';
  end if;
  if jsonb_array_length(p_sessions) = 0 then
    raise exception 'The Sessions CSV contains no records';
  end if;
  if jsonb_array_length(p_attendance) = 0 then
    raise exception 'The Attendance CSV contains no records';
  end if;
  if jsonb_array_length(p_sessions) > 1000 then
    raise exception 'Import no more than 1,000 sessions at a time';
  end if;
  if jsonb_array_length(p_attendance) > 5000 then
    raise exception 'Import no more than 5,000 attendance rows at a time';
  end if;

  for v_row in select value from jsonb_array_elements(p_sessions) loop
    v_row_number := v_row_number + 1;
    v_errors := array[]::text[];
    v_session_uid := upper(btrim(coalesce(v_row->>'session_uid', '')));
    v_school_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_group_name := upper(btrim(coalesce(v_row->>'group_name', '')));
    v_date_text := nullif(btrim(coalesce(v_row->>'session_date', '')), '');
    v_facilitator_email := lower(nullif(btrim(coalesce(v_row->>'facilitator_email', '')), ''));
    v_topic := nullif(btrim(coalesce(v_row->>'topic', '')), '');
    v_delivery_status := lower(btrim(coalesce(v_row->>'delivery_status', '')));
    v_school_id := null; v_year_id := null; v_group_id := null;

    if v_session_uid = '' then v_errors := array_append(v_errors, 'Session UID is required.'); end if;
    if v_school_code !~ '^[A-Z0-9]{3}$' then v_errors := array_append(v_errors, 'School/Partner code must be three characters.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_errors := array_append(v_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_group_name = '' then v_errors := array_append(v_errors, 'Group name is required.'); end if;
    if v_date_text is null then
      v_errors := array_append(v_errors, 'Session date is required.');
    else
      begin perform v_date_text::date; exception when others then v_errors := array_append(v_errors, 'Session date must use YYYY-MM-DD.'); end;
    end if;
    if v_delivery_status not in ('completed', 'cancelled', 'rescheduled', 'pre_scheduled') then
      v_errors := array_append(v_errors, 'Delivery status must be Completed, Cancelled, Rescheduled, or Pre-Scheduled.');
    end if;
    if v_session_uid = any(v_seen_sessions) then
      v_errors := array_append(v_errors, 'Session UID appears more than once in this file.');
    end if;
    v_seen_sessions := array_append(v_seen_sessions, v_session_uid);
    if exists (select 1 from public.sessions where session_uid = v_session_uid) then
      v_errors := array_append(v_errors, 'Session UID already exists in the database.');
    end if;
    select id into v_school_id from public.schools_partners
      where assigned_code = v_school_code and status = 'active';
    if v_school_id is null then v_errors := array_append(v_errors, 'No active School/Partner matches this code.'); end if;
    select id into v_year_id from public.academic_years
      where label = v_year_label and status = 'active';
    if v_year_id is null then v_errors := array_append(v_errors, 'Academic year is not configured or active.'); end if;
    if v_school_id is not null and v_year_id is not null then
      select g.id into v_group_id
      from public.groups g
      join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id
        and sgd.academic_year_id = v_year_id
        and upper(g.group_name) = v_group_name
        and g.status = 'active';
      if v_group_id is null then
        v_errors := array_append(v_errors, 'No active Group matches this School/Partner and Academic Year.');
      end if;
    end if;
    if v_facilitator_email is not null and not exists (
      select 1 from public.staff where lower(work_email) = v_facilitator_email and status = 'active'
    ) then
      v_errors := array_append(v_errors, 'Facilitator email does not match an active staff record.');
    end if;
    if cardinality(v_errors) > 0 then
      v_session_errors := v_session_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1, 'record', v_session_uid, 'errors', to_jsonb(v_errors)
      ));
    end if;
  end loop;
  v_session_count := v_row_number;

  v_row_number := 0;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    v_row_number := v_row_number + 1;
    v_errors := array[]::text[];
    v_attendance_uid := upper(btrim(coalesce(v_row->>'attendance_uid', '')));
    v_session_uid := upper(btrim(coalesce(v_row->>'session_uid', '')));
    v_student_uid := upper(btrim(coalesce(v_row->>'student_uid', '')));
    v_attendance_status := upper(btrim(coalesce(v_row->>'attendance_status', '')));
    v_session_row := null;
    v_group_id := null;

    if v_attendance_uid = '' then v_errors := array_append(v_errors, 'Attendance UID is required.'); end if;
    if v_session_uid = '' then v_errors := array_append(v_errors, 'Session UID is required.'); end if;
    if v_student_uid = '' then v_errors := array_append(v_errors, 'Student UID is required.'); end if;
    if v_attendance_status not in ('P', 'A', 'H') then v_errors := array_append(v_errors, 'Attendance status must be P, A, or H.'); end if;
    if v_attendance_uid = any(v_seen_attendance_uids) then v_errors := array_append(v_errors, 'Attendance UID appears more than once in this file.'); end if;
    v_seen_attendance_uids := array_append(v_seen_attendance_uids, v_attendance_uid);
    if (v_session_uid || '|' || v_student_uid) = any(v_seen_session_students) then
      v_errors := array_append(v_errors, 'This student has more than one attendance row for the same session.');
    end if;
    v_seen_session_students := array_append(v_seen_session_students, v_session_uid || '|' || v_student_uid);
    if exists (select 1 from public.session_attendance where attendance_uid = v_attendance_uid) then
      v_errors := array_append(v_errors, 'Attendance UID already exists in the database.');
    end if;
    select value into v_session_row
    from jsonb_array_elements(p_sessions)
    where upper(btrim(coalesce(value->>'session_uid', ''))) = v_session_uid
    limit 1;
    if v_session_row is null then
      v_errors := array_append(v_errors, 'Session UID must refer to a session in the Sessions CSV.');
    else
      v_school_code := upper(btrim(coalesce(v_session_row->>'school_partner_code', '')));
      v_year_label := btrim(coalesce(v_session_row->>'academic_year', ''));
      v_group_name := upper(btrim(coalesce(v_session_row->>'group_name', '')));
      v_delivery_status := lower(btrim(coalesce(v_session_row->>'delivery_status', '')));
      if v_delivery_status <> 'completed' then
        v_errors := array_append(v_errors, 'Attendance can only be supplied for a Completed session.');
      end if;
      select g.id into v_group_id
      from public.groups g
      join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      join public.schools_partners sp on sp.id = sgd.school_partner_id
      join public.academic_years ay on ay.id = sgd.academic_year_id
      where sp.assigned_code = v_school_code
        and ay.label = v_year_label
        and upper(g.group_name) = v_group_name;
      if v_group_id is null then
        v_errors := array_append(v_errors, 'The linked session does not resolve to a valid group.');
      else
        select se.id into v_enrolment_id
        from public.student_enrolments se
        join public.students st on st.id = se.student_id
        where se.programme_group_id = v_group_id and st.student_uid = v_student_uid;
        if v_enrolment_id is null then
          v_errors := array_append(v_errors, 'Student is not enrolled in the Group for the linked session.');
        end if;
      end if;
    end if;
    if cardinality(v_errors) > 0 then
      v_attendance_errors := v_attendance_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1, 'record', coalesce(v_attendance_uid, v_student_uid), 'errors', to_jsonb(v_errors)
      ));
    end if;
  end loop;
  v_attendance_count := v_row_number;

  -- Completed sessions need an accompanying attendance record in this combined import.
  for v_row in select value from jsonb_array_elements(p_sessions) loop
    v_session_uid := upper(btrim(coalesce(v_row->>'session_uid', '')));
    if lower(btrim(coalesce(v_row->>'delivery_status', ''))) = 'completed'
      and not exists (
        select 1 from jsonb_array_elements(p_attendance) a
        where upper(btrim(coalesce(a.value->>'session_uid', ''))) = v_session_uid
      ) then
      v_session_errors := v_session_errors || jsonb_build_array(jsonb_build_object(
        'row', null, 'record', v_session_uid,
        'errors', jsonb_build_array('Completed sessions need at least one Attendance row in the accompanying CSV.')
      ));
    end if;
  end loop;

  return jsonb_build_object(
    'valid', jsonb_array_length(v_session_errors) = 0 and jsonb_array_length(v_attendance_errors) = 0,
    'summary', jsonb_build_object(
      'sessions_total', v_session_count,
      'attendance_total', v_attendance_count,
      'session_error_rows', jsonb_array_length(v_session_errors),
      'attendance_error_rows', jsonb_array_length(v_attendance_errors)
    ),
    'session_errors', v_session_errors,
    'attendance_errors', v_attendance_errors
  );
end;
$$;

create or replace function public.import_sessions_attendance_csv_import(
  p_sessions jsonb,
  p_attendance jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_row jsonb;
  v_session_uid text;
  v_school_id uuid;
  v_year_id uuid;
  v_group_id uuid;
  v_facilitator_id uuid;
  v_session_id uuid;
  v_enrolment_id uuid;
  v_sessions_imported integer := 0;
  v_attendance_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import sessions and attendance';
  end if;
  v_validation := public.validate_sessions_attendance_csv_import(p_sessions, p_attendance);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'Sessions and attendance import validation failed' using detail = v_validation::text;
  end if;

  for v_row in select value from jsonb_array_elements(p_sessions) loop
    v_session_uid := upper(btrim(v_row->>'session_uid'));
    select sp.id into v_school_id from public.schools_partners sp
      where sp.assigned_code = upper(btrim(v_row->>'school_partner_code')) and sp.status = 'active';
    select ay.id into v_year_id from public.academic_years ay
      where ay.label = btrim(v_row->>'academic_year') and ay.status = 'active';
    select g.id into v_group_id from public.groups g
      join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where sgd.school_partner_id = v_school_id and sgd.academic_year_id = v_year_id
        and upper(g.group_name) = upper(btrim(v_row->>'group_name')) and g.status = 'active';
    select id into v_facilitator_id from public.staff
      where lower(work_email) = lower(nullif(btrim(coalesce(v_row->>'facilitator_email', '')), '')) and status = 'active';
    insert into public.sessions (session_uid, group_id, facilitator_id, session_date, topic, delivery_status)
    values (v_session_uid, v_group_id, v_facilitator_id, (v_row->>'session_date')::date,
      nullif(btrim(coalesce(v_row->>'topic', '')), ''), lower(btrim(v_row->>'delivery_status'))::public.delivery_status)
    returning id into v_session_id;
    v_sessions_imported := v_sessions_imported + 1;
  end loop;

  for v_row in select value from jsonb_array_elements(p_attendance) loop
    v_session_uid := upper(btrim(v_row->>'session_uid'));
    select s.id, s.group_id into v_session_id, v_group_id from public.sessions s where s.session_uid = v_session_uid;
    select se.id into v_enrolment_id from public.student_enrolments se
      join public.students st on st.id = se.student_id
      where se.programme_group_id = v_group_id and st.student_uid = upper(btrim(v_row->>'student_uid'));
    insert into public.session_attendance (session_id, student_enrolment_id, attendance_uid, status)
    values (v_session_id, v_enrolment_id, upper(btrim(v_row->>'attendance_uid')), upper(btrim(v_row->>'attendance_status'))::public.attendance_status);
    v_attendance_imported := v_attendance_imported + 1;
  end loop;

  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'import', 'sessions_attendance', jsonb_build_object(
    'sessions_imported', v_sessions_imported,
    'attendance_rows_imported', v_attendance_imported
  ));
  return jsonb_build_object('sessions_imported', v_sessions_imported, 'attendance_rows_imported', v_attendance_imported);
end;
$$;

revoke execute on function public.validate_sessions_attendance_csv_import(jsonb, jsonb) from public, anon;
revoke execute on function public.import_sessions_attendance_csv_import(jsonb, jsonb) from public, anon;
grant execute on function public.validate_sessions_attendance_csv_import(jsonb, jsonb) to authenticated;
grant execute on function public.import_sessions_attendance_csv_import(jsonb, jsonb) to authenticated;
