-- Allows only Programme Lead, Admin and Co-Director profiles to manage the
-- organisation directory through the authenticated web app.
create or replace function public.can_manage_programme_directory()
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
      and role in ('programme_lead', 'admin', 'co_director')
  );
$$;

create policy "directory managers schools" on public.schools_partners
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers academic years" on public.academic_years
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers staff" on public.staff
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers educators" on public.educators
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers groups" on public.groups
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers school grade divisions" on public.school_grade_divisions
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers students" on public.students
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers student enrolments" on public.student_enrolments
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());
