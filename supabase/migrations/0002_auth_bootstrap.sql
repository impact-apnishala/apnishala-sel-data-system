alter table public.profiles alter column role set default 'facilitator';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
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
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Covers any approved users that may have signed in before this trigger was added.
insert into public.profiles (id, staff_id, role, status)
select
  users.id,
  staff.id,
  coalesce(staff.role, 'facilitator'::public.user_role),
  coalesce(staff.status, 'active'::public.record_status)
from auth.users users
left join public.staff staff on lower(staff.work_email) = lower(users.email)
on conflict (id) do nothing;

create or replace function public.is_programme_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role in ('admin', 'programme_lead', 'co_director')) $$;

drop policy if exists "profiles: users can read own profile" on public.profiles;
create policy "profiles: users can read own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_programme_admin());
