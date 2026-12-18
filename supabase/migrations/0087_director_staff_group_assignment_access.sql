-- Allow active Directors to adjust staff school and group assignments from
-- the Admin UI. These policies do not grant broader directory or import access.
create policy "directors manage staff group assignments"
on public.staff_group_assignments
for all
to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role = 'director'
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role = 'director'
  )
);

create policy "directors manage staff school assignments"
on public.staff_school_partner_assignments
for all
to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role = 'director'
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role = 'director'
  )
);
