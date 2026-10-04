-- Enables programme users to read only the records connected to their
-- assigned Schools/Partners and Groups. Directory-management rights remain
-- unchanged; this migration only supplies the scoped read access required by
-- the live dashboards and data-entry lookups.

drop policy if exists "assigned users read schools partners" on public.schools_partners;
create policy "assigned users read schools partners"
on public.schools_partners for select to authenticated
using (public.can_access_school(id));

drop policy if exists "assigned users read grade divisions" on public.school_grade_divisions;
create policy "assigned users read grade divisions"
on public.school_grade_divisions for select to authenticated
using (public.can_access_school(school_partner_id));

drop policy if exists "assigned users read groups" on public.groups;
create policy "assigned users read groups"
on public.groups for select to authenticated
using (public.can_access_group(id));

drop policy if exists "assigned users read student enrolments" on public.student_enrolments;
create policy "assigned users read student enrolments"
on public.student_enrolments for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read students" on public.students;
create policy "assigned users read students"
on public.students for select to authenticated
using (
  exists (
    select 1 from public.student_enrolments se
    where se.student_id = students.id
      and public.can_access_group(se.group_id)
  )
);

drop policy if exists "assigned users read sessions" on public.sessions;
create policy "assigned users read sessions"
on public.sessions for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read session attendance" on public.session_attendance;
create policy "assigned users read session attendance"
on public.session_attendance for select to authenticated
using (
  exists (
    select 1 from public.sessions s
    where s.id = session_attendance.session_id
      and public.can_access_group(s.group_id)
  )
);

drop policy if exists "assigned users read classroom conversations" on public.classroom_conversations;
create policy "assigned users read classroom conversations"
on public.classroom_conversations for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read one to one conversations" on public.one_to_one_conversations;
create policy "assigned users read one to one conversations"
on public.one_to_one_conversations for select to authenticated
using (
  exists (
    select 1 from public.student_enrolments se
    where se.id = one_to_one_conversations.student_enrolment_id
      and public.can_access_group(se.group_id)
  )
);

drop policy if exists "assigned users read educator engagements" on public.educator_engagements;
create policy "assigned users read educator engagements"
on public.educator_engagements for select to authenticated
using (public.can_access_school(school_partner_id));

drop policy if exists "assigned users read caregiver engagements" on public.caregiver_engagements;
create policy "assigned users read caregiver engagements"
on public.caregiver_engagements for select to authenticated
using (public.can_access_school(school_partner_id));

drop policy if exists "assigned users read caregiver attendance sessions" on public.caregiver_attendance_sessions;
create policy "assigned users read caregiver attendance sessions"
on public.caregiver_attendance_sessions for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read caregiver attendance records" on public.caregiver_attendance_records;
create policy "assigned users read caregiver attendance records"
on public.caregiver_attendance_records for select to authenticated
using (
  exists (
    select 1 from public.caregiver_attendance_sessions cas
    where cas.id = caregiver_attendance_records.attendance_session_id
      and public.can_access_group(cas.group_id)
  )
);

drop policy if exists "assigned users read cofacilitation records" on public.cofacilitation_records;
create policy "assigned users read cofacilitation records"
on public.cofacilitation_records for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read assessment records" on public.assessment_records;
create policy "assigned users read assessment records"
on public.assessment_records for select to authenticated
using (public.can_access_group(group_id));

drop policy if exists "assigned users read educators" on public.educators;
create policy "assigned users read educators"
on public.educators for select to authenticated
using (public.can_access_school(school_partner_id));
