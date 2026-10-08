-- Academic years are reference data required to enrol or update a student.
-- Facilitators retain their scoped School/Partner and Group access; this only
-- exposes active year labels needed by the student form.
drop policy if exists "staff read active academic years" on public.academic_years;

create policy "staff read active academic years"
on public.academic_years
for select
to authenticated
using (status = 'active');
