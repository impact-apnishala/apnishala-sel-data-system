-- Allow active Directors to adjust staff-to-group mappings from the Admin UI.
-- This policy is scoped to staff_group_assignments; it does not grant broader
-- programme-directory or bulk-import permissions.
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
