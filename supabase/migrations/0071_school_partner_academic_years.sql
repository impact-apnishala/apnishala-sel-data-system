-- Track school participation independently for each academic year.
-- A school remains one global record; this relation controls the years in
-- which it is active and does not change groups or enrolments in other years.
create table if not exists public.school_partner_academic_years (
  id uuid primary key default gen_random_uuid(),
  school_partner_id uuid not null references public.schools_partners(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  status public.record_status not null default 'active',
  created_at timestamptz not null default now(),
  unique (school_partner_id, academic_year_id)
);

create index if not exists school_partner_academic_years_year_status_idx
  on public.school_partner_academic_years (academic_year_id, status);

alter table public.school_partner_academic_years enable row level security;

grant select, insert, update on public.school_partner_academic_years to authenticated;

drop policy if exists "authenticated read school academic years" on public.school_partner_academic_years;
create policy "authenticated read school academic years"
  on public.school_partner_academic_years
  for select to authenticated
  using (true);

drop policy if exists "directory managers maintain school academic years" on public.school_partner_academic_years;
create policy "directory managers maintain school academic years"
  on public.school_partner_academic_years
  for all to authenticated
  using (public.can_manage_programme_directory())
  with check (public.can_manage_programme_directory());

-- Existing year-specific group structures are the best available historical
-- record of which schools were operating in each academic year. Include
-- archived structures too: they still document participation in that year.
insert into public.school_partner_academic_years (school_partner_id, academic_year_id, status)
select distinct school_partner_id, academic_year_id, 'active'::public.record_status
from public.school_grade_divisions
on conflict (school_partner_id, academic_year_id) do nothing;

-- Academic years are directory reference data. Authenticated users must be
-- able to select admin-created inactive years for historical setup and review.
drop policy if exists "staff read active academic years" on public.academic_years;
drop policy if exists "staff read academic years" on public.academic_years;
create policy "staff read academic years"
  on public.academic_years
  for select to authenticated
  using (true);
