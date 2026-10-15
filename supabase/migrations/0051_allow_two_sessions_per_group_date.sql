-- A Programme Group may have up to two distinct SEL sessions on the same date.
-- Their readable IDs remain distinct through the daily sequence: -01 and -02.
create or replace function public.prevent_duplicate_session_for_group_date()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (
    select count(*)
    from public.sessions existing_session
    where existing_session.group_id = new.group_id
      and existing_session.session_date = new.session_date
      and (tg_op = 'INSERT' or existing_session.id <> new.id)
  ) >= 2 then
    raise exception using
      errcode = '23505',
      message = 'Two session and attendance entries already exist for this School/Partner, Programme Group, and date. Use Edit Attendance to update them instead.';
  end if;
  return new;
end;
$$;

create or replace function public.record_session_with_attendance(
  p_group_id uuid, p_facilitator_id uuid, p_session_date date, p_topic text,
  p_delivery_status public.delivery_status, p_attendance jsonb
)
returns table(session_id uuid, session_uid text, attendance_count integer)
language plpgsql security definer set search_path = public as $$
declare
  v_session_id uuid;
  v_session_uid text;
  v_row jsonb;
  v_count integer := 0;
  v_school_code text;
  v_group_code text;
  v_session_sequence integer;
begin
  if auth.uid() is null or not public.can_submit_group(p_group_id) then raise exception 'You do not have data-entry access to this group'; end if;
  if jsonb_typeof(p_attendance) <> 'array' then raise exception 'Attendance must be an array'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_group_id::text || ':' || p_session_date::text));
  if (select count(*) from public.sessions where group_id = p_group_id and session_date = p_session_date) >= 2 then
    raise exception 'Two session and attendance entries already exist for this School/Partner, Programme Group, and date. Use Edit Attendance to update them instead.';
  end if;
  select sp.assigned_code, pg_catalog.regexp_replace(pg_catalog.upper(g.group_name), '[^A-Z0-9]', '', 'g')
    into v_school_code, v_group_code
  from public.groups g
  join public.school_grade_divisions structure on structure.id = g.school_grade_division_id
  join public.schools_partners sp on sp.id = structure.school_partner_id
  where g.id = p_group_id;
  if v_school_code is null or v_group_code is null then raise exception 'The selected Programme Group does not have a valid School/Partner and Group configuration'; end if;
  select count(*)::integer + 1 into v_session_sequence from public.sessions where group_id = p_group_id and session_date = p_session_date;
  v_session_uid := 'SES-' || pg_catalog.to_char(p_session_date, 'YYMMDD') || '-' || v_school_code || '-' || v_group_code || '-' || pg_catalog.lpad(v_session_sequence::text, 2, '0');
  insert into public.sessions (session_uid, group_id, facilitator_id, session_date, topic, delivery_status)
  values (v_session_uid, p_group_id, p_facilitator_id, p_session_date, nullif(trim(p_topic), ''), p_delivery_status)
  returning id into v_session_id;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    if not exists (select 1 from public.student_enrolments enrolment where enrolment.id = (v_row->>'student_enrolment_id')::uuid and enrolment.programme_group_id = p_group_id) then
      raise exception 'Attendance includes a student who is not enrolled in this Programme Group';
    end if;
    insert into public.session_attendance (session_id, student_enrolment_id, attendance_uid, status)
    values (v_session_id, (v_row->>'student_enrolment_id')::uuid, 'ATT-' || v_session_uid || '-' || lpad((v_count + 1)::text, 3, '0'), (v_row->>'status')::public.attendance_status);
    v_count := v_count + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  values (auth.uid(), 'create', 'session_with_attendance', v_session_id, jsonb_build_object('attendance_count', v_count));
  return query select v_session_id, v_session_uid, v_count;
end;
$$;
