-- Restores the access-control helper used by admin-only import functions.
create or replace function public.is_programme_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('admin', 'programme_lead', 'co_director')
  );
$$;

revoke execute on function public.is_programme_admin() from public, anon;
grant execute on function public.is_programme_admin() to authenticated;
