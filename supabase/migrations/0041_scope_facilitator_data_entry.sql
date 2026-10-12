-- Facilitators may submit or amend data only for their explicitly assigned
-- Programme Groups. Associate Programme Leads retain School/Partner scope;
-- Programme Leads, Admins, Directors and Co-Directors retain organisation scope.

create or replace function public.can_submit_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid() and profile.status = 'active'
      and (
        profile.role in ('programme_lead', 'admin', 'director', 'co_director')
        or (
          profile.role = 'facilitator'
          and exists (
            select 1 from public.user_group_access access
            where access.profile_id = profile.id and access.group_id = p_group_id
          )
        )
        or (
          profile.role = 'associate_programme_lead'
          and public.can_access_group(p_group_id)
        )
      )
  );
$$;

create or replace function public.can_submit_school(p_school_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid() and profile.status = 'active'
      and (
        profile.role in ('programme_lead', 'admin', 'director', 'co_director')
        or (
          profile.role = 'associate_programme_lead'
          and public.can_access_school(p_school_id)
        )
        or (
          profile.role = 'facilitator'
          and exists (
            select 1
            from public.user_group_access access
            join public.groups group_record on group_record.id = access.group_id
            join public.school_grade_divisions structure on structure.id = group_record.school_grade_division_id
            where access.profile_id = profile.id and structure.school_partner_id = p_school_id
          )
        )
      )
  );
$$;

revoke execute on function public.can_submit_group(uuid) from public, anon;
revoke execute on function public.can_submit_school(uuid) from public, anon;
grant execute on function public.can_submit_group(uuid) to authenticated;
grant execute on function public.can_submit_school(uuid) to authenticated;

-- Student lists are loaded by Programme Group. Retain access through an
-- Academic Group as well, so historical enrolments remain readable.
drop policy if exists "assigned users read student enrolments" on public.student_enrolments;
create policy "assigned users read student enrolments" on public.student_enrolments for select to authenticated
  using (public.can_access_group(group_id) or public.can_access_group(programme_group_id));
drop policy if exists "assigned users read students" on public.students;
create policy "assigned users read students" on public.students for select to authenticated
  using (exists (select 1 from public.student_enrolments enrolment where enrolment.student_id = students.id and (public.can_access_group(enrolment.group_id) or public.can_access_group(enrolment.programme_group_id))));
drop policy if exists "assigned users read one to one conversations" on public.one_to_one_conversations;
create policy "assigned users read one to one conversations" on public.one_to_one_conversations for select to authenticated
  using (exists (select 1 from public.student_enrolments enrolment where enrolment.id = one_to_one_conversations.student_enrolment_id and (public.can_access_group(enrolment.group_id) or public.can_access_group(enrolment.programme_group_id))));

-- Sessions and attendance
drop policy if exists "active users submit sessions" on public.sessions;
create policy "scoped users submit sessions" on public.sessions for all to authenticated
  using (public.can_submit_group(group_id)) with check (public.can_submit_group(group_id));
drop policy if exists "active users submit session attendance" on public.session_attendance;
create policy "scoped users submit session attendance" on public.session_attendance for all to authenticated
  using (exists (select 1 from public.sessions session_record where session_record.id = session_attendance.session_id and public.can_submit_group(session_record.group_id)))
  with check (exists (select 1 from public.sessions session_record where session_record.id = session_attendance.session_id and public.can_submit_group(session_record.group_id)));

-- Conversations and assessments use the student's Programme Group.
drop policy if exists "active users submit classroom conversations" on public.classroom_conversations;
create policy "scoped users submit classroom conversations" on public.classroom_conversations for all to authenticated
  using (public.can_submit_group(group_id)) with check (public.can_submit_group(group_id));
drop policy if exists "active users submit one to one conversations" on public.one_to_one_conversations;
create policy "scoped users submit one to one conversations" on public.one_to_one_conversations for all to authenticated
  using (exists (select 1 from public.student_enrolments enrolment where enrolment.id = one_to_one_conversations.student_enrolment_id and public.can_submit_group(enrolment.programme_group_id)))
  with check (exists (select 1 from public.student_enrolments enrolment where enrolment.id = one_to_one_conversations.student_enrolment_id and public.can_submit_group(enrolment.programme_group_id)));
drop policy if exists "active users manage assessment records" on public.assessment_records;
create policy "scoped users manage assessment records" on public.assessment_records for all to authenticated
  using (public.can_submit_group(group_id)) with check (public.can_submit_group(group_id));

-- School-level engagements and linked attendance.
drop policy if exists "active users submit educator engagements" on public.educator_engagements;
create policy "scoped users submit educator engagements" on public.educator_engagements for all to authenticated
  using (public.can_submit_school(school_partner_id)) with check (public.can_submit_school(school_partner_id));
drop policy if exists "active users submit caregiver engagements" on public.caregiver_engagements;
create policy "scoped users submit caregiver engagements" on public.caregiver_engagements for all to authenticated
  using (public.can_submit_school(school_partner_id)) with check (public.can_submit_school(school_partner_id));
drop policy if exists "active users submit caregiver attendance sessions" on public.caregiver_attendance_sessions;
create policy "scoped users submit caregiver attendance sessions" on public.caregiver_attendance_sessions for all to authenticated
  using (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id))
  with check (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id));
drop policy if exists "active users submit caregiver attendance records" on public.caregiver_attendance_records;
create policy "scoped users submit caregiver attendance records" on public.caregiver_attendance_records for all to authenticated
  using (exists (select 1 from public.caregiver_attendance_sessions attendance_session where attendance_session.id = caregiver_attendance_records.attendance_session_id and public.can_submit_school(attendance_session.school_partner_id) and public.can_submit_group(attendance_session.group_id)))
  with check (exists (select 1 from public.caregiver_attendance_sessions attendance_session where attendance_session.id = caregiver_attendance_records.attendance_session_id and public.can_submit_school(attendance_session.school_partner_id) and public.can_submit_group(attendance_session.group_id)));
drop policy if exists "active users submit educator attendance sessions" on public.educator_attendance_sessions;
create policy "scoped users submit educator attendance sessions" on public.educator_attendance_sessions for all to authenticated
  using (public.can_submit_school(school_partner_id)) with check (public.can_submit_school(school_partner_id));
drop policy if exists "active users submit educator attendance records" on public.educator_attendance_records;
create policy "scoped users submit educator attendance records" on public.educator_attendance_records for all to authenticated
  using (exists (select 1 from public.educator_attendance_sessions attendance_session where attendance_session.id = educator_attendance_records.attendance_session_id and public.can_submit_school(attendance_session.school_partner_id)))
  with check (exists (select 1 from public.educator_attendance_sessions attendance_session where attendance_session.id = educator_attendance_records.attendance_session_id and public.can_submit_school(attendance_session.school_partner_id)));

-- Co-facilitation is linked to a Programme Group and its School/Partner.
drop policy if exists "active users manage cofacilitation records" on public.cofacilitation_records;
create policy "scoped users manage cofacilitation records" on public.cofacilitation_records for all to authenticated
  using (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id))
  with check (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id));

-- The atomic session save must enforce the same rule as direct table writes
-- while retaining the standard Session and Attendance UID format.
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
