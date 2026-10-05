-- Human-readable IDs for sessions and their linked attendance records.
-- Session:    SES-YYMMDD-SCHOOL-GROUP-SEQUENCE
-- Attendance: ATT-{Session ID}-STUDENT-SEQUENCE

-- Convert existing records first. Database relationships use UUID foreign keys,
-- so changing these readable IDs does not break linked attendance or co-facilitation.
update public.sessions
set session_uid = 'TMP-' || id::text;

with session_ids as (
  select
    s.id,
    pg_catalog.format(
      'SES-%s-%s-%s-%s',
      pg_catalog.to_char(s.session_date, 'YYMMDD'),
      sp.assigned_code,
      pg_catalog.regexp_replace(pg_catalog.upper(g.group_name), '[^A-Z0-9]', '', 'g'),
      pg_catalog.lpad(
        pg_catalog.row_number() over (
          partition by s.group_id, s.session_date
          order by s.created_at, s.id
        )::text,
        2,
        '0'
      )
    ) as session_uid
  from public.sessions s
  join public.groups g on g.id = s.group_id
  join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  join public.schools_partners sp on sp.id = sgd.school_partner_id
)
update public.sessions s
set session_uid = session_ids.session_uid
from session_ids
where s.id = session_ids.id;

update public.session_attendance
set attendance_uid = 'TMP-' || id::text;

with attendance_ids as (
  select
    sa.id,
    'ATT-' || s.session_uid || '-' || pg_catalog.lpad(
      pg_catalog.row_number() over (
        partition by sa.session_id
        order by sa.id
      )::text,
      3,
      '0'
    ) as attendance_uid
  from public.session_attendance sa
  join public.sessions s on s.id = sa.session_id
)
update public.session_attendance sa
set attendance_uid = attendance_ids.attendance_uid
from attendance_ids
where sa.id = attendance_ids.id;

alter table public.sessions
  drop constraint if exists sessions_session_uid_standard_format;
alter table public.sessions
  add constraint sessions_session_uid_standard_format
  check (session_uid ~ '^SES-[0-9]{6}-[A-Z0-9]{3}-[0-9]{2}[A-Z0-9]+-[0-9]{2}$');

alter table public.session_attendance
  drop constraint if exists session_attendance_uid_standard_format;
alter table public.session_attendance
  add constraint session_attendance_uid_standard_format
  check (attendance_uid ~ '^ATT-SES-[0-9]{6}-[A-Z0-9]{3}-[0-9]{2}[A-Z0-9]+-[0-9]{2}-[0-9]{3}$');

-- Preserve the previous combined import validator as an internal base check,
-- then layer the new readable-ID validation over it.
alter function public.validate_sessions_attendance_csv_import(jsonb, jsonb)
  rename to validate_sessions_attendance_csv_import_base;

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
  v_result jsonb;
  v_row jsonb;
  v_session_errors jsonb;
  v_attendance_errors jsonb;
  v_session_uid text;
  v_attendance_uid text;
  v_school_code text;
  v_group_code text;
  v_date_text text;
  v_expected_prefix text;
  v_row_number integer := 0;
begin
  v_result := public.validate_sessions_attendance_csv_import_base(p_sessions, p_attendance);
  v_session_errors := coalesce(v_result->'session_errors', '[]'::jsonb);
  v_attendance_errors := coalesce(v_result->'attendance_errors', '[]'::jsonb);

  for v_row in select value from jsonb_array_elements(p_sessions) loop
    v_row_number := v_row_number + 1;
    v_session_uid := pg_catalog.upper(pg_catalog.btrim(coalesce(v_row->>'session_uid', '')));
    v_school_code := pg_catalog.upper(pg_catalog.btrim(coalesce(v_row->>'school_partner_code', '')));
    v_group_code := pg_catalog.regexp_replace(
      pg_catalog.upper(pg_catalog.btrim(coalesce(v_row->>'group_name', ''))),
      '[^A-Z0-9]',
      '',
      'g'
    );
    v_date_text := nullif(pg_catalog.btrim(coalesce(v_row->>'session_date', '')), '');

    if v_session_uid !~ '^SES-[0-9]{6}-[A-Z0-9]{3}-[0-9]{2}[A-Z0-9]+-[0-9]{2}$' then
      v_session_errors := v_session_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1,
        'record', v_session_uid,
        'errors', jsonb_build_array('Session UID must use SES-YYMMDD-SCHOOL-GROUP-SEQUENCE, for example SES-261001-KJM-06B1-01.')
      ));
    elsif v_date_text is not null then
      begin
        v_expected_prefix := 'SES-' || pg_catalog.to_char(v_date_text::date, 'YYMMDD') || '-' || v_school_code || '-' || v_group_code || '-';
        if pg_catalog.left(v_session_uid, pg_catalog.length(v_expected_prefix)) <> v_expected_prefix then
          v_session_errors := v_session_errors || jsonb_build_array(jsonb_build_object(
            'row', v_row_number + 1,
            'record', v_session_uid,
            'errors', jsonb_build_array('Session UID date, School/Partner code, or Group does not match this row.')
          ));
        end if;
      exception when others then
        null;
      end;
    end if;
  end loop;

  v_row_number := 0;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    v_row_number := v_row_number + 1;
    v_attendance_uid := pg_catalog.upper(pg_catalog.btrim(coalesce(v_row->>'attendance_uid', '')));
    v_session_uid := pg_catalog.upper(pg_catalog.btrim(coalesce(v_row->>'session_uid', '')));
    if v_attendance_uid !~ '^ATT-SES-[0-9]{6}-[A-Z0-9]{3}-[0-9]{2}[A-Z0-9]+-[0-9]{2}-[0-9]{3}$'
      or pg_catalog.left(v_attendance_uid, pg_catalog.length('ATT-' || v_session_uid || '-')) <> 'ATT-' || v_session_uid || '-'
      or pg_catalog.right(v_attendance_uid, 3) !~ '^[0-9]{3}$' then
      v_attendance_errors := v_attendance_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1,
        'record', v_attendance_uid,
        'errors', jsonb_build_array('Attendance UID must use ATT-{Session ID}-STUDENT-SEQUENCE, for example ATT-SES-261001-KJM-06B1-01-001.')
      ));
    end if;
  end loop;

  v_result := jsonb_set(v_result, '{session_errors}', v_session_errors, true);
  v_result := jsonb_set(v_result, '{attendance_errors}', v_attendance_errors, true);
  v_result := jsonb_set(v_result, '{valid}', to_jsonb(jsonb_array_length(v_session_errors) = 0 and jsonb_array_length(v_attendance_errors) = 0), true);
  v_result := jsonb_set(v_result, '{summary,session_error_rows}', to_jsonb(jsonb_array_length(v_session_errors)), true);
  v_result := jsonb_set(v_result, '{summary,attendance_error_rows}', to_jsonb(jsonb_array_length(v_attendance_errors)), true);
  return v_result;
end;
$$;

-- Generate standard IDs for all sessions recorded through the dashboard.
create or replace function public.record_session_with_attendance(
  p_group_id uuid,
  p_facilitator_id uuid,
  p_session_date date,
  p_topic text,
  p_delivery_status public.delivery_status,
  p_attendance jsonb
)
returns table(session_id uuid, session_uid text, attendance_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session_id uuid;
  v_session_uid text;
  v_row jsonb;
  v_count integer := 0;
  v_school_code text;
  v_group_code text;
  v_session_sequence integer;
begin
  if auth.uid() is null or not public.can_access_group(p_group_id) then
    raise exception 'You do not have access to this group';
  end if;
  if jsonb_typeof(p_attendance) <> 'array' then
    raise exception 'Attendance must be an array';
  end if;

  -- Prevent two simultaneous entries for the same Group and date from choosing
  -- the same daily sequence number.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(p_group_id::text || ':' || p_session_date::text)
  );
  select
    sp.assigned_code,
    pg_catalog.regexp_replace(pg_catalog.upper(g.group_name), '[^A-Z0-9]', '', 'g')
  into v_school_code, v_group_code
  from public.groups g
  join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  join public.schools_partners sp on sp.id = sgd.school_partner_id
  where g.id = p_group_id;
  if v_school_code is null or v_group_code is null then
    raise exception 'The selected group does not have a valid School/Partner and Group configuration';
  end if;
  select count(*)::integer + 1 into v_session_sequence
  from public.sessions
  where group_id = p_group_id and session_date = p_session_date;
  v_session_uid := 'SES-' || pg_catalog.to_char(p_session_date, 'YYMMDD') || '-' || v_school_code || '-' || v_group_code || '-' || pg_catalog.lpad(v_session_sequence::text, 2, '0');

  insert into public.sessions (session_uid, group_id, facilitator_id, session_date, topic, delivery_status)
  values (v_session_uid, p_group_id, p_facilitator_id, p_session_date, nullif(trim(p_topic), ''), p_delivery_status)
  returning id into v_session_id;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    insert into public.session_attendance (session_id, student_enrolment_id, attendance_uid, status)
    values (
      v_session_id,
      (v_row->>'student_enrolment_id')::uuid,
      'ATT-' || v_session_uid || '-' || pg_catalog.lpad((v_count + 1)::text, 3, '0'),
      (v_row->>'status')::public.attendance_status
    );
    v_count := v_count + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  values (auth.uid(), 'create', 'session_with_attendance', v_session_id, jsonb_build_object('attendance_count', v_count));
  return query select v_session_id, v_session_uid, v_count;
end;
$$;

revoke execute on function public.validate_sessions_attendance_csv_import_base(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.validate_sessions_attendance_csv_import(jsonb, jsonb) from public, anon;
grant execute on function public.validate_sessions_attendance_csv_import(jsonb, jsonb) to authenticated;
