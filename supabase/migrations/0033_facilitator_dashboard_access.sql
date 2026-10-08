-- Active users can view organisation-wide dashboard aggregates. Direct access
-- to student and activity records remains governed by existing assignment
-- policies. The directory function exposes only school/group filter labels.

create or replace function public.is_active_programme_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active');
$$;

create or replace function public.dashboard_directory(p_academic_year_label text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_year_id uuid;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  select id into v_year_id from public.academic_years where label = p_academic_year_label and status = 'active';
  if v_year_id is null then raise exception 'Academic year not found'; end if;
  return jsonb_build_object(
    'academic_year_id', v_year_id,
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', sp.id, 'name', sp.name) order by sp.name) from public.schools_partners sp where sp.status = 'active'), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'group_name', g.group_name, 'school_id', sp.id) order by sp.name, g.group_name) from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = v_year_id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.dashboard_metrics(
  p_academic_year_id uuid, p_month date default null, p_school_id uuid default null, p_group_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_metrics jsonb;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  if not exists (select 1 from public.academic_years where id = p_academic_year_id) then raise exception 'Academic year not found'; end if;
  -- Group-level detail remains limited to assigned groups. Without a group
  -- selection, this intentionally returns organisation-wide school aggregates.
  if coalesce(cardinality(p_group_ids), 0) > 0 and exists (select 1 from unnest(p_group_ids) as requested_group(id) where not public.can_access_group(requested_group.id)) then raise exception 'Facilitator View can only include assigned groups'; end if;
  with base_groups as materialized (
    select g.id as group_id, g.group_name, sp.id as school_id, sp.name as school_name
    from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id
    where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = p_academic_year_id
      and (p_school_id is null or sp.id = p_school_id) and (coalesce(cardinality(p_group_ids), 0) = 0 or g.id = any(p_group_ids))
  ), school_scopes as (
    select school_id as id, school_id, school_name as name, count(*)::integer as group_count, array_agg(group_id)::uuid[] as group_ids from base_groups group by school_id, school_name
  ), group_scopes as (
    select group_id as id, school_id, school_name || ' · ' || group_name as name, 1::integer as group_count, array[group_id]::uuid[] as group_ids from base_groups
  ), scopes as (
    select * from group_scopes where coalesce(cardinality(p_group_ids), 0) > 0 union all select * from school_scopes where coalesce(cardinality(p_group_ids), 0) = 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', scope.id, 'school_id', scope.school_id, 'name', scope.name, 'groups', scope.group_count,
    'students', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id where se.group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'completed_sessions', (select count(*)::integer from public.sessions s where s.group_id = any(scope.group_ids) and s.delivery_status = 'completed' and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'attendance_present', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'P' and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'attendance_absent', (select count(*)::integer from public.session_attendance sa join public.sessions s on s.id = sa.session_id where s.group_id = any(scope.group_ids) and sa.status = 'A' and (p_month is null or date_trunc('month', s.session_date) = date_trunc('month', p_month))),
    'classroom_conversations', (select count(*)::integer from public.classroom_conversations cc where cc.group_id = any(scope.group_ids) and (p_month is null or date_trunc('month', cc.conversation_date) = date_trunc('month', p_month))),
    'one_to_one_conversations', (select count(*)::integer from public.one_to_one_conversations o join public.student_enrolments se on se.id = o.student_enrolment_id join public.students st on st.id = se.student_id where se.group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'),
    'educator_engagements', (select count(*)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and (p_month is null or date_trunc('month', ee.engagement_date) = date_trunc('month', p_month))),
    'educator_participants', (select coalesce(sum(ee.total_participants), 0)::integer from public.educator_engagements ee where ee.school_partner_id = scope.school_id and (p_month is null or date_trunc('month', ee.engagement_date) = date_trunc('month', p_month))),
    'active_educators', (select count(*)::integer from public.educators e where e.school_partner_id = scope.school_id and e.status = 'active'),
    'caregiver_engagements', (select count(*)::integer from public.caregiver_engagements ce where ce.school_partner_id = scope.school_id and (p_month is null or date_trunc('month', ce.engagement_date) = date_trunc('month', p_month))),
    'caregiver_present', (select count(*)::integer from public.caregiver_attendance_records car join public.caregiver_attendance_sessions cas on cas.id = car.attendance_session_id where cas.group_id = any(scope.group_ids) and car.status = 'P' and (p_month is null or date_trunc('month', cas.attendance_date) = date_trunc('month', p_month))),
    'cofacilitated_sessions', (select count(*)::integer from public.cofacilitation_records cr where cr.group_id = any(scope.group_ids) and (p_month is null or date_trunc('month', cr.cofacilitation_date) = date_trunc('month', p_month))),
    'assessments', coalesce((select jsonb_object_agg(assessment_type, assessment_count) from (select ar.assessment_type, count(*)::integer as assessment_count from public.assessment_records ar where ar.group_id = any(scope.group_ids) group by ar.assessment_type) assessment_totals), '{}'::jsonb)
  )), '[]'::jsonb) into v_metrics from scopes scope;
  return v_metrics;
end;
$$;

revoke execute on function public.is_active_programme_user() from public, anon;
grant execute on function public.is_active_programme_user() to authenticated;
revoke execute on function public.dashboard_directory(text) from public, anon;
grant execute on function public.dashboard_directory(text) to authenticated;
revoke execute on function public.dashboard_metrics(uuid, date, uuid, uuid[]) from public, anon;
grant execute on function public.dashboard_metrics(uuid, date, uuid, uuid[]) to authenticated;
