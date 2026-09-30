-- Move the live School/Partner and Group directory out of the transitional
-- admin_records store and into the dedicated relational tables.
alter table public.groups
  add column if not exists staff_manager_id uuid references public.staff(id),
  add column if not exists facilitator_id uuid references public.staff(id),
  add column if not exists session_day text,
  add column if not exists session_start_time time,
  add column if not exists session_end_time time;

-- Keep the academic year idempotent so this migration is safe to re-run.
insert into public.academic_years (label, start_date, term_1_start, end_date, status)
values ('2026-27', '2026-06-01', '2026-06-01', '2027-05-31', 'active')
on conflict (label) do nothing;

-- Bring seed School/Partner records across first. Assigned codes were already
-- validated in the initial admin import.
insert into public.schools_partners (
  name, assigned_code, programme_start_date, sel_transformation_phase,
  coordinator_name, coordinator_email, coordinator_phone, status
)
select
  ar.display_name,
  ar.fields ->> 'code',
  nullif(ar.fields ->> 'programmeStart', '')::date,
  nullif(ar.fields ->> 'phase', ''),
  nullif(ar.fields ->> 'contact', ''),
  nullif(ar.fields ->> 'email', ''),
  nullif(ar.fields ->> 'phone', ''),
  ar.status
from public.admin_records ar
where ar.entity_type = 'schools-partners'
  and coalesce(ar.fields ->> 'code', '') ~ '^[A-Z0-9]{3}$'
on conflict (name) do update set
  assigned_code = excluded.assigned_code,
  programme_start_date = excluded.programme_start_date,
  sel_transformation_phase = excluded.sel_transformation_phase,
  coordinator_name = excluded.coordinator_name,
  coordinator_email = excluded.coordinator_email,
  coordinator_phone = excluded.coordinator_phone,
  status = excluded.status;

-- Create the School/Partner + academic-year + grade + division layer needed by
-- the dedicated groups table.
insert into public.school_grade_divisions (
  school_partner_id, academic_year_id, grade, division, status
)
select distinct
  sp.id,
  ay.id,
  (ar.fields ->> 'grade')::smallint,
  ar.fields ->> 'division',
  ar.status
from public.admin_records ar
join public.schools_partners sp on sp.name = ar.fields ->> 'school'
join public.academic_years ay on ay.label = coalesce(nullif(ar.fields ->> 'academicYear', ''), '2026-27')
where ar.entity_type = 'groups'
  and coalesce(ar.fields ->> 'grade', '') ~ '^[0-9]{1,2}$'
  and coalesce(ar.fields ->> 'division', '') <> ''
on conflict (school_partner_id, academic_year_id, grade, division) do update set
  status = excluded.status;

-- Migrate the supplied group schedule. Matching staff is optional so that the
-- group directory remains complete before every staff member is added.
insert into public.groups (
  school_grade_division_id, group_name, session_schedule, staff_manager_id,
  facilitator_id, session_day, session_start_time, session_end_time, status
)
select
  sgd.id,
  ar.display_name,
  coalesce(ar.fields -> 'sessionSchedules', '[]'::jsonb)::text,
  manager.id,
  facilitator.id,
  nullif(ar.fields ->> 'sessionDay', ''),
  nullif(ar.fields ->> 'sessionStartTime', '')::time,
  nullif(ar.fields ->> 'sessionEndTime', '')::time,
  ar.status
from public.admin_records ar
join public.schools_partners sp on sp.name = ar.fields ->> 'school'
join public.academic_years ay on ay.label = coalesce(nullif(ar.fields ->> 'academicYear', ''), '2026-27')
join public.school_grade_divisions sgd on sgd.school_partner_id = sp.id
  and sgd.academic_year_id = ay.id
  and sgd.grade = (ar.fields ->> 'grade')::smallint
  and sgd.division = ar.fields ->> 'division'
left join public.staff manager on lower(manager.name) = lower(ar.fields ->> 'staffManager')
left join public.staff facilitator on lower(facilitator.name) = lower(ar.fields ->> 'facilitator')
where ar.entity_type = 'groups'
  and coalesce(ar.fields ->> 'grade', '') ~ '^[0-9]{1,2}$'
  and coalesce(ar.fields ->> 'division', '') <> ''
on conflict (school_grade_division_id) do update set
  group_name = excluded.group_name,
  session_schedule = excluded.session_schedule,
  staff_manager_id = excluded.staff_manager_id,
  facilitator_id = excluded.facilitator_id,
  session_day = excluded.session_day,
  session_start_time = excluded.session_start_time,
  session_end_time = excluded.session_end_time,
  status = excluded.status;
