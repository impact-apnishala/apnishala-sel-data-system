alter table public.profiles alter column role set default 'facilitator';

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, status)
  values (
    new.id,
    case when lower(new.email) in ('anand@goalkeep.net', 'abhijeet.dhurve@apnishala.org') then 'admin'::public.user_role else 'facilitator'::public.user_role end,
    'active'
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Covers any approved users that may have signed in before this trigger was added.
insert into public.profiles (id, role, status)
select
  id,
  case when lower(email) in ('anand@goalkeep.net', 'abhijeet.dhurve@apnishala.org') then 'admin'::public.user_role else 'facilitator'::public.user_role end,
  'active'
from auth.users
on conflict (id) do nothing;

create or replace function public.is_programme_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role in ('admin', 'programme_lead', 'co_director')) $$;

drop policy if exists "profiles: users can read own profile" on public.profiles;
create policy "profiles: users can read own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_programme_admin());
