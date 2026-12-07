-- Associate Programme Leads have the same organisation-wide access as
-- Programme Leads. Keep this role aligned across UI and database helpers.

create or replace function public.is_org_wide_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
      and role in ('associate_programme_lead', 'programme_lead', 'admin', 'director', 'co_director')
  );
$$;

create or replace function public.can_manage_programme_directory()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('associate_programme_lead', 'programme_lead', 'admin', 'co_director')
  );
$$;

create or replace function public.is_programme_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('associate_programme_lead', 'programme_lead', 'admin', 'co_director')
  );
$$;

create or replace function public.dashboard_facilitator_group_ids(p_staff_id uuid)
returns table (group_id uuid)
language sql security definer set search_path = '' as $$
  select assignment.group_id
  from public.staff_group_assignments assignment
  join public.groups programme_group on programme_group.id = assignment.group_id
  where assignment.staff_id = p_staff_id
    and programme_group.status = 'active'
    and exists (
      select 1 from public.profiles profile
      where profile.id = auth.uid()
        and profile.status = 'active'
        and profile.role in ('associate_programme_lead', 'programme_lead', 'admin', 'director', 'co_director')
    );
$$;

create or replace function public.can_submit_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid() and profile.status = 'active'
      and (
        profile.role in ('associate_programme_lead', 'programme_lead', 'admin', 'director', 'co_director')
        or (profile.role = 'facilitator' and exists (
          select 1 from public.user_group_access access
          where access.profile_id = profile.id and access.group_id = p_group_id
        ))
      )
  );
$$;

create or replace function public.can_submit_school(p_school_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles profile
    where profile.id = auth.uid() and profile.status = 'active'
      and (
        profile.role in ('associate_programme_lead', 'programme_lead', 'admin', 'director', 'co_director')
        or (profile.role = 'facilitator' and exists (
          select 1
          from public.user_group_access access
          join public.groups group_record on group_record.id = access.group_id
          join public.school_grade_divisions structure on structure.id = group_record.school_grade_division_id
          where access.profile_id = profile.id and structure.school_partner_id = p_school_id
        ))
      )
  );
$$;

revoke execute on function public.is_org_wide_user() from public, anon;
grant execute on function public.is_org_wide_user() to authenticated;
revoke execute on function public.can_manage_programme_directory() from public, anon;
grant execute on function public.can_manage_programme_directory() to authenticated;
revoke execute on function public.is_programme_admin() from public, anon;
grant execute on function public.is_programme_admin() to authenticated;
revoke execute on function public.dashboard_facilitator_group_ids(uuid) from public, anon;
grant execute on function public.dashboard_facilitator_group_ids(uuid) to authenticated;
revoke execute on function public.can_submit_group(uuid) from public, anon;
grant execute on function public.can_submit_group(uuid) to authenticated;
revoke execute on function public.can_submit_school(uuid) from public, anon;
grant execute on function public.can_submit_school(uuid) to authenticated;
