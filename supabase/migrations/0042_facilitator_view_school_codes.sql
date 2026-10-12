-- Expose the non-sensitive School/Partner code with dashboard filter labels.
-- This lets group-level Facilitator View charts identify each group unambiguously.

create or replace function public.dashboard_directory(p_academic_year_label text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_year_id uuid;
begin
  if auth.uid() is null or not public.is_active_programme_user() then raise exception 'Active programme-user access is required'; end if;
  select id into v_year_id from public.academic_years where label = p_academic_year_label and status = 'active';
  if v_year_id is null then raise exception 'Academic year not found'; end if;
  return jsonb_build_object(
    'academic_year_id', v_year_id,
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', sp.id, 'name', sp.name, 'assigned_code', sp.assigned_code) order by sp.name) from public.schools_partners sp where sp.status = 'active'), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'group_name', g.group_name, 'school_id', sp.id) order by sp.name, g.group_name) from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id where g.status = 'active' and sp.status = 'active' and sgd.academic_year_id = v_year_id), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.dashboard_directory(text) from public, anon;
grant execute on function public.dashboard_directory(text) to authenticated;
