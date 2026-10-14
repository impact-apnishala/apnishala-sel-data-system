-- Returns assessment completion with assessment-specific Programme Group denominators.
create or replace function public.dashboard_assessment_completion(
  p_academic_year_id uuid, p_school_id uuid default null, p_group_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_metrics jsonb;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  if coalesce(cardinality(p_group_ids), 0) > 0 and exists (select 1 from unnest(p_group_ids) as requested_group(id) where not public.can_access_group(requested_group.id)) then raise exception 'Facilitator View can only include assigned groups'; end if;
  with base_groups as materialized (
    select g.id as group_id, sp.id as school_id, sp.name as school_name
    from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id
    where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = p_academic_year_id
      and (p_school_id is null or sp.id = p_school_id) and (coalesce(cardinality(p_group_ids), 0) = 0 or g.id = any(p_group_ids))
  ), school_scopes as (
    select school_id as id, array_agg(group_id)::uuid[] as group_ids from base_groups group by school_id
  ), group_scopes as (
    select group_id as id, array[group_id]::uuid[] as group_ids from base_groups
  ), scopes as (
    select * from group_scopes where coalesce(cardinality(p_group_ids), 0) > 0
    union all select * from school_scopes where coalesce(cardinality(p_group_ids), 0) = 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', scope.id,
    'eligible', jsonb_build_object(
      'obs_k_to_3', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups pg on pg.id = se.programme_group_id join public.school_grade_divisions programme_structure on programme_structure.id = pg.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and programme_structure.grade <= 3),
      'obs_4_to_10', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups pg on pg.id = se.programme_group_id join public.school_grade_divisions programme_structure on programme_structure.id = pg.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and programme_structure.grade >= 4),
      'sjt', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups pg on pg.id = se.programme_group_id join public.school_grade_divisions programme_structure on programme_structure.id = pg.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and programme_structure.grade >= 6),
      'sr', (select count(*)::integer from public.student_enrolments se join public.students st on st.id = se.student_id join public.groups pg on pg.id = se.programme_group_id join public.school_grade_divisions programme_structure on programme_structure.id = pg.school_grade_division_id where se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active' and programme_structure.grade >= 6)
    ),
    'completed', coalesce((select jsonb_object_agg(assessment_type, assessment_count) from (
      select ar.assessment_type, count(distinct ar.student_enrolment_id)::integer as assessment_count
      from public.assessment_records ar join public.student_enrolments se on se.id = ar.student_enrolment_id join public.students st on st.id = se.student_id join public.groups pg on pg.id = se.programme_group_id join public.school_grade_divisions programme_structure on programme_structure.id = pg.school_grade_division_id
      where ar.group_id = any(scope.group_ids) and se.programme_group_id = any(scope.group_ids) and se.academic_year_id = p_academic_year_id and se.status = 'active' and st.status = 'active'
        and ((ar.assessment_type = 'obs_k_to_3' and programme_structure.grade <= 3) or (ar.assessment_type = 'obs_4_to_10' and programme_structure.grade >= 4) or (ar.assessment_type in ('sjt', 'sr') and programme_structure.grade >= 6))
      group by ar.assessment_type
    ) assessment_totals), '{}'::jsonb)
  )), '[]'::jsonb) into v_metrics from scopes scope;
  return v_metrics;
end;
$$;

revoke execute on function public.dashboard_assessment_completion(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.dashboard_assessment_completion(uuid, uuid, uuid[]) to authenticated;
