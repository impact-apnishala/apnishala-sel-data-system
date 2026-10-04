-- The Admin directory stores a staff member's Schools/Partners and Groups.
-- Mirror those assignments into the login-access tables used by RLS and the
-- dashboard, so one save changes both the directory and effective access.

alter table public.user_school_partner_access enable row level security;
alter table public.user_group_access enable row level security;

drop policy if exists "profiles read own school access" on public.user_school_partner_access;
create policy "profiles read own school access" on public.user_school_partner_access
  for select to authenticated
  using (profile_id = auth.uid() or public.can_manage_programme_directory());

drop policy if exists "profiles read own group access" on public.user_group_access;
create policy "profiles read own group access" on public.user_group_access
  for select to authenticated
  using (profile_id = auth.uid() or public.can_manage_programme_directory());

create or replace function public.sync_staff_school_assignment_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  linked_staff_id uuid;
  linked_school_id uuid;
begin
  if tg_op = 'DELETE' then
    linked_staff_id := old.staff_id;
    linked_school_id := old.school_partner_id;
    delete from public.user_school_partner_access access
    using public.profiles profile
    where access.profile_id = profile.id
      and profile.staff_id = linked_staff_id
      and access.school_partner_id = linked_school_id;
    return old;
  else
    linked_staff_id := new.staff_id;
    linked_school_id := new.school_partner_id;
    insert into public.user_school_partner_access (profile_id, school_partner_id)
    select profile.id, linked_school_id
    from public.profiles profile
    where profile.staff_id = linked_staff_id
    on conflict do nothing;
    return new;
  end if;
end;
$$;

create or replace function public.sync_staff_group_assignment_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  linked_staff_id uuid;
  linked_group_id uuid;
begin
  if tg_op = 'DELETE' then
    linked_staff_id := old.staff_id;
    linked_group_id := old.group_id;
    delete from public.user_group_access access
    using public.profiles profile
    where access.profile_id = profile.id
      and profile.staff_id = linked_staff_id
      and access.group_id = linked_group_id;
    return old;
  else
    linked_staff_id := new.staff_id;
    linked_group_id := new.group_id;
    insert into public.user_group_access (profile_id, group_id)
    select profile.id, linked_group_id
    from public.profiles profile
    where profile.staff_id = linked_staff_id
    on conflict do nothing;
    return new;
  end if;
end;
$$;

drop trigger if exists sync_staff_school_assignment_to_profile on public.staff_school_partner_assignments;
create trigger sync_staff_school_assignment_to_profile
after insert or delete on public.staff_school_partner_assignments
for each row execute procedure public.sync_staff_school_assignment_to_profile();

drop trigger if exists sync_staff_group_assignment_to_profile on public.staff_group_assignments;
create trigger sync_staff_group_assignment_to_profile
after insert or delete on public.staff_group_assignments
for each row execute procedure public.sync_staff_group_assignment_to_profile();

-- Align all existing login access with the Admin directory once.
delete from public.user_school_partner_access access
using public.profiles profile
where access.profile_id = profile.id and profile.staff_id is not null;

delete from public.user_group_access access
using public.profiles profile
where access.profile_id = profile.id and profile.staff_id is not null;

insert into public.user_school_partner_access (profile_id, school_partner_id)
select profile.id, assignment.school_partner_id
from public.profiles profile
join public.staff_school_partner_assignments assignment on assignment.staff_id = profile.staff_id
on conflict do nothing;

insert into public.user_group_access (profile_id, group_id)
select profile.id, assignment.group_id
from public.profiles profile
join public.staff_group_assignments assignment on assignment.staff_id = profile.staff_id
on conflict do nothing;

revoke all on function public.sync_staff_school_assignment_to_profile() from public;
revoke all on function public.sync_staff_group_assignment_to_profile() from public;
