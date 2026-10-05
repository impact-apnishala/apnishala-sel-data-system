-- Restore profile provisioning for staff who authenticate with Google.
-- A staff record is the approval source of truth: accounts without one do not
-- receive an application profile or programme access.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  matching_staff public.staff%rowtype;
begin
  select * into matching_staff
  from public.staff
  where lower(work_email) = lower(new.email)
  limit 1;

  if matching_staff.id is null then
    return new;
  end if;

  insert into public.profiles (id, staff_id, role, status)
  values (
    new.id,
    matching_staff.id,
    coalesce(matching_staff.role, 'facilitator'::public.user_role),
    coalesce(matching_staff.status, 'active'::public.record_status)
  )
  on conflict (id) do update
  set staff_id = excluded.staff_id,
      role = excluded.role,
      status = excluded.status;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- Repair profiles for approved staff who signed in while the trigger was absent.
insert into public.profiles (id, staff_id, role, status)
select
  app_user.id,
  staff.id,
  coalesce(staff.role, 'facilitator'::public.user_role),
  coalesce(staff.status, 'active'::public.record_status)
from auth.users app_user
join public.staff staff on lower(staff.work_email) = lower(app_user.email)
on conflict (id) do update
set staff_id = excluded.staff_id,
    role = excluded.role,
    status = excluded.status;

revoke all on function public.handle_new_user() from public;
