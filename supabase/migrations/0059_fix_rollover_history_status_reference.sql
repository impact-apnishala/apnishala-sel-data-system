-- The returned `status` column is also a PL/pgSQL output variable, so qualify
-- the profile status check to avoid an ambiguous column reference.
create or replace function public.list_academic_year_rollover_history()
returns table (
  rollover_run_id uuid,
  completed_at timestamptz,
  source_academic_year text,
  target_academic_year text,
  school_partner text,
  source_programme_group text,
  students_moved integer,
  status text,
  rolled_back_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  ) then
    raise exception 'Only Admin users can view rollover history.';
  end if;

  return query
  select
    r.id,
    r.created_at,
    source_year.label,
    target_year.label,
    school.name,
    source_group.group_name,
    count(items.student_id)::integer,
    r.status,
    r.rolled_back_at
  from public.academic_year_rollover_runs r
  join public.academic_years source_year on source_year.id = r.source_academic_year_id
  join public.academic_years target_year on target_year.id = r.target_academic_year_id
  join public.schools_partners school on school.id = r.school_partner_id
  join public.groups source_group on source_group.id = r.source_programme_group_id
  left join public.academic_year_rollover_run_students items on items.rollover_run_id = r.id
  group by r.id, source_year.label, target_year.label, school.name, source_group.group_name
  order by r.created_at desc;
end;
$$;

revoke all on function public.list_academic_year_rollover_history() from public, anon;
grant execute on function public.list_academic_year_rollover_history() to authenticated;
