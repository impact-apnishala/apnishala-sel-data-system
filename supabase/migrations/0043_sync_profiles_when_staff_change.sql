-- Keep login profiles in sync regardless of whether the staff record or the
-- first Google sign-in happens first. This complements handle_new_user(),
-- which covers the auth-user-first path.

create or replace function public.sync_staff_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  auth_user_id uuid;
begin
  select id into auth_user_id
  from auth.users
  where lower(email) = lower(new.work_email)
  limit 1;

  if auth_user_id is not null then
    insert into public.profiles (id, staff_id, role, status)
    values (
      auth_user_id,
      new.id,
      coalesce(new.role, 'facilitator'::public.user_role),
      coalesce(new.status, 'active'::public.record_status)
    )
    on conflict (id) do update
    set staff_id = excluded.staff_id,
        role = excluded.role,
        status = excluded.status;
  end if;

  return new;
end;
$$;

drop trigger if exists on_staff_profile_sync on public.staff;
create trigger on_staff_profile_sync
after insert or update of work_email, role, status on public.staff
for each row execute function public.sync_staff_profile();

-- Also repair any previously approved staff whose Google account already exists.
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

revoke all on function public.sync_staff_profile() from public;
