-- Return a filtered, uniquely paginated Manage Students result in one request.
-- SECURITY INVOKER keeps the caller's table grants and RLS policies in force.
create or replace function public.manage_students_page(
  p_school_partner_id uuid default null,
  p_programme_group_id uuid default null,
  p_status_filter text default 'All',
  p_search text default null,
  p_offset integer default 0,
  p_limit integer default 50
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with filtered_students as (
    select
      s.id,
      s.student_uid,
      s.name,
      s.gender,
      s.enrollment_year,
      s.status,
      s.joining_date,
      s.leaving_date,
      s.created_at,
      enrolment.id as enrolment_id,
      enrolment.group_id,
      enrolment.programme_group_id,
      enrolment.academic_year_id,
      enrolment.academic_group_name,
      enrolment.programme_group_name,
      enrolment.school_partner_id,
      enrolment.grade,
      enrolment.division
    from public.students as s
    left join lateral (
      select
        se.id,
        se.group_id,
        se.programme_group_id,
        se.academic_year_id,
        academic_group.group_name as academic_group_name,
        programme_group.group_name as programme_group_name,
        programme_structure.school_partner_id,
        academic_structure.grade,
        academic_structure.division
      from public.student_enrolments as se
      join public.groups as academic_group
        on academic_group.id = se.group_id
      join public.school_grade_divisions as academic_structure
        on academic_structure.id = academic_group.school_grade_division_id
      join public.groups as programme_group
        on programme_group.id = se.programme_group_id
      join public.school_grade_divisions as programme_structure
        on programme_structure.id = programme_group.school_grade_division_id
      join public.academic_years as ay
        on ay.id = se.academic_year_id
      where se.student_id = s.id
        and se.status = 'active'
        and (p_school_partner_id is null or programme_structure.school_partner_id = p_school_partner_id)
        and (p_programme_group_id is null or se.programme_group_id = p_programme_group_id)
      order by ay.start_date desc nulls last, se.id desc
      limit 1
    ) as enrolment on true
    where
      ((p_school_partner_id is null and p_programme_group_id is null) or enrolment.id is not null)
      and (
        p_status_filter is null
        or p_status_filter = 'All'
        or (p_status_filter = 'Active' and s.status = 'active')
        or (p_status_filter = 'Inactive' and s.status <> 'active')
      )
      and (
        nullif(btrim(p_search), '') is null
        or s.name ilike '%' || btrim(p_search) || '%'
        or s.student_uid ilike '%' || btrim(p_search) || '%'
      )
  ),
  page_rows as (
    select *
    from filtered_students
    order by created_at desc, id
    offset greatest(coalesce(p_offset, 0), 0)
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered_students),
    'rows', coalesce(
      (select jsonb_agg(to_jsonb(page_rows) order by created_at desc, id) from page_rows),
      '[]'::jsonb
    )
  );
$function$;

revoke all on function public.manage_students_page(uuid, uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.manage_students_page(uuid, uuid, text, text, integer, integer) to authenticated;

notify pgrst, 'reload schema';
