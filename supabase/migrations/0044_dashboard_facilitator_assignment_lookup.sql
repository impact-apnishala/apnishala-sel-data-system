-- Resolve only the selected Facilitator's active Groups. The function is
-- parameterised so the browser never receives the full Staff-to-Group directory.
create or replace function public.dashboard_facilitator_group_ids(p_staff_id uuid)
returns table (group_id uuid)
language sql
security definer
set search_path = ''
as $$
  select assignment.group_id
  from public.staff_group_assignments assignment
  join public.groups programme_group on programme_group.id = assignment.group_id
  where assignment.staff_id = p_staff_id
    and programme_group.status = 'active'
    and exists (
      select 1
      from public.profiles profile
      where profile.id = auth.uid()
        and profile.status = 'active'
        and profile.role in ('programme_lead', 'admin', 'director', 'co_director')
    );
$$;

revoke all on function public.dashboard_facilitator_group_ids(uuid) from public, anon;
grant execute on function public.dashboard_facilitator_group_ids(uuid) to authenticated;
