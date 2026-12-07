-- Keep login access in sync when a staff record is linked to a profile.
-- This handles the common case where an administrator assigns Schools/Groups
-- before the staff member completes their first sign-in.

create or replace function public.sync_profile_assignments()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.staff_id is null then
    return new;
  end if;

  insert into public.user_school_partner_access (profile_id, school_partner_id)
  select new.id, assignment.school_partner_id
  from public.staff_school_partner_assignments assignment
  where assignment.staff_id = new.staff_id
  on conflict do nothing;

  insert into public.user_group_access (profile_id, group_id)
  select new.id, assignment.group_id
  from public.staff_group_assignments assignment
  where assignment.staff_id = new.staff_id
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists sync_profile_assignments_on_link on public.profiles;
create trigger sync_profile_assignments_on_link
after insert or update of staff_id on public.profiles
for each row execute function public.sync_profile_assignments();

-- Repair profiles that were linked before this sync existed, or whose access
-- rows were missing after an account/staff record was created separately.
insert into public.user_school_partner_access (profile_id, school_partner_id)
select profile.id, assignment.school_partner_id
from public.profiles profile
join public.staff_school_partner_assignments assignment on assignment.staff_id = profile.staff_id
where profile.staff_id is not null
on conflict do nothing;

insert into public.user_group_access (profile_id, group_id)
select profile.id, assignment.group_id
from public.profiles profile
join public.staff_group_assignments assignment on assignment.staff_id = profile.staff_id
where profile.staff_id is not null
on conflict do nothing;

revoke all on function public.sync_profile_assignments() from public;
