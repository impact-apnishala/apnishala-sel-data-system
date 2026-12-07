-- Active programme users need the staff directory for facilitator selectors in
-- attendance, ecosystem, co-facilitation, and community-visit forms.
-- Directory-management permissions remain unchanged: this is read-only.
drop policy if exists "active users read staff directory" on public.staff;
create policy "active users read staff directory"
on public.staff for select to authenticated
using (status = 'active' and public.is_active_programme_user());
