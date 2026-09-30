-- Staff programme assignments are kept separate from login accounts and staff roles.
create table if not exists public.staff_school_partner_assignments (
  staff_id uuid not null references public.staff(id) on delete cascade,
  school_partner_id uuid not null references public.schools_partners(id) on delete cascade,
  primary key (staff_id, school_partner_id)
);

create table if not exists public.staff_group_assignments (
  staff_id uuid not null references public.staff(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  primary key (staff_id, group_id)
);

alter table public.staff_school_partner_assignments enable row level security;
alter table public.staff_group_assignments enable row level security;

create policy "directory managers staff school assignments" on public.staff_school_partner_assignments
  for all to authenticated using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

create policy "directory managers staff group assignments" on public.staff_group_assignments
  for all to authenticated using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());
