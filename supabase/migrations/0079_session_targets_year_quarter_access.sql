-- Allow programme leadership roles to set or correct targets for any
-- configured academic year and quarter from the app.
drop policy if exists "admins manage session targets" on public.session_targets;

create policy "programme leaders manage session targets"
on public.session_targets
for all
to authenticated
using (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('admin', 'associate_programme_lead', 'programme_lead', 'co_director', 'director')
  )
)
with check (
  exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
      and role in ('admin', 'associate_programme_lead', 'programme_lead', 'co_director', 'director')
  )
);
