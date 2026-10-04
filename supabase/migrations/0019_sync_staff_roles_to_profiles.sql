-- A staff record is the source of truth for a user's programme role and status.
-- This keeps the sign-in profile and the Admin directory in step without any
-- hard-coded email exceptions.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  matching_staff public.staff%rowtype;
begin
  select * into matching_staff
  from public.staff
  where lower(work_email) = lower(new.email)
  limit 1;

  insert into public.profiles (id, staff_id, role, status)
  values (
    new.id,
    matching_staff.id,
    coalesce(matching_staff.role, 'facilitator'::public.user_role),
    coalesce(matching_staff.status, 'active'::public.record_status)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

create or replace function public.sync_staff_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  matching_user_id uuid;
begin
  select id into matching_user_id
  from auth.users
  where lower(email) = lower(new.work_email)
  limit 1;

  if matching_user_id is not null then
    update public.profiles
    set staff_id = new.id,
        role = new.role,
        status = new.status
    where id = matching_user_id;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_staff_to_profile on public.staff;
create trigger sync_staff_to_profile
after insert or update of role, status, work_email on public.staff
for each row execute procedure public.sync_staff_to_profile();

-- Bring current sign-ins into line with their corresponding staff record.
update public.profiles profile
set staff_id = staff.id,
    role = staff.role,
    status = staff.status
from public.staff staff
join auth.users app_user on lower(app_user.email) = lower(staff.work_email)
where profile.id = app_user.id;

revoke all on function public.sync_staff_to_profile() from public;
