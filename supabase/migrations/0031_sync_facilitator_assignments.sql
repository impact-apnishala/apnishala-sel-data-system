-- Align the staff directory and login access with the 2026 facilitator mapping.
-- The supplied mapping already matched the existing staff assignment rows except
-- for Komal Pol, whose record existed without any School/Partner or Group links.

begin;

with mapped_staff(name, work_email, role) as (
  values
    ('Abhijeet', 'abhijeet.dhurve@apnishala.org', 'programme_lead'),
    ('Akash', 'akash@apnishala.org', 'associate_programme_lead'),
    ('Ami', 'ami.m@apnishala.org', 'associate_programme_lead'),
    ('Amreen', 'amreen@apnishala.org', 'associate_programme_lead'),
    ('Disha', 'disha@apnishala.org', 'facilitator'),
    ('Gauri', 'gauri@apnishala.org', 'facilitator'),
    ('Kisan', 'kisan@apnishala.org', 'facilitator'),
    ('Komal Pol', 'komalpol.apnishala@gmail.com', 'facilitator'),
    ('Prashant', 'prashant.waglode@apnishala.org', 'associate_programme_lead'),
    ('Rajeshwari', 'rajeshwari.counder@apnishala.org', 'associate_programme_lead'),
    ('Shital', 'shital.palve@apnishala.org', 'associate_programme_lead'),
    ('Shivani', 'shivani.m@apnishala.org', 'associate_programme_lead'),
    ('Tarannum', 'tarannum@apnishala.org', 'facilitator'),
    ('Trushal', 'trushal.d@apnishala.org', 'facilitator')
)
update public.staff staff
set name = mapped.name,
    role = mapped.role::public.user_role,
    status = 'active'
from mapped_staff mapped
where lower(staff.work_email) = mapped.work_email;

-- Link a signed-in user to their staff record. Existing staff assignment
-- triggers then populate the matching login access records below.
with mapped_emails(work_email) as (
  values
    ('abhijeet.dhurve@apnishala.org'), ('akash@apnishala.org'),
    ('ami.m@apnishala.org'), ('amreen@apnishala.org'),
    ('disha@apnishala.org'), ('gauri@apnishala.org'), ('kisan@apnishala.org'),
    ('komalpol.apnishala@gmail.com'), ('prashant.waglode@apnishala.org'),
    ('rajeshwari.counder@apnishala.org'), ('shital.palve@apnishala.org'),
    ('shivani.m@apnishala.org'), ('tarannum@apnishala.org'), ('trushal.d@apnishala.org')
)
update public.profiles profile
set staff_id = staff.id,
    role = staff.role
from auth.users user_account
join public.staff staff on lower(staff.work_email) = lower(user_account.email)
join mapped_emails mapped on mapped.work_email = lower(user_account.email)
where profile.id = user_account.id;

with komal_groups(school_name, group_name) as (
  values
    ('Kajupada MPS', '02-B1'), ('Kajupada MPS', '03-B2'),
    ('Kajupada MPS', '04-A2'), ('Kajupada MPS', '05-B1'),
    ('Kajupada MPS', '06-A2'), ('Kajupada MPS', '07-A0'),
    ('Nehru Nagar MPS', '01-A2'), ('Nehru Nagar MPS', '01-B1'),
    ('Nehru Nagar MPS', '02-B2'), ('Nehru Nagar MPS', '05-A2'),
    ('Nehru Nagar MPS', '07-B1'), ('Udaan', '05-B0'), ('Udaan', '06-B0')
), komal as (
  select id from public.staff where lower(work_email) = 'komalpol.apnishala@gmail.com'
)
insert into public.staff_school_partner_assignments (staff_id, school_partner_id)
select komal.id, school.id
from komal
cross join (select distinct school_name from komal_groups) input
join public.schools_partners school on school.name = input.school_name
on conflict do nothing;

with komal_groups(school_name, group_name) as (
  values
    ('Kajupada MPS', '02-B1'), ('Kajupada MPS', '03-B2'),
    ('Kajupada MPS', '04-A2'), ('Kajupada MPS', '05-B1'),
    ('Kajupada MPS', '06-A2'), ('Kajupada MPS', '07-A0'),
    ('Nehru Nagar MPS', '01-A2'), ('Nehru Nagar MPS', '01-B1'),
    ('Nehru Nagar MPS', '02-B2'), ('Nehru Nagar MPS', '05-A2'),
    ('Nehru Nagar MPS', '07-B1'), ('Udaan', '05-B0'), ('Udaan', '06-B0')
), komal as (
  select id from public.staff where lower(work_email) = 'komalpol.apnishala@gmail.com'
)
insert into public.staff_group_assignments (staff_id, group_id)
select komal.id, grp.id
from komal
cross join komal_groups input
join public.schools_partners school on school.name = input.school_name
join public.school_grade_divisions structure on structure.school_partner_id = school.id
join public.academic_years year on year.id = structure.academic_year_id and year.label = '2026-27'
join public.groups grp on grp.school_grade_division_id = structure.id
  and grp.group_name = input.group_name
  and grp.status = 'active'
on conflict do nothing;

-- Backfill login access for the specified staff after any profile links are set.
with mapped_emails(work_email) as (
  values
    ('abhijeet.dhurve@apnishala.org'), ('akash@apnishala.org'),
    ('ami.m@apnishala.org'), ('amreen@apnishala.org'),
    ('disha@apnishala.org'), ('gauri@apnishala.org'), ('kisan@apnishala.org'),
    ('komalpol.apnishala@gmail.com'), ('prashant.waglode@apnishala.org'),
    ('rajeshwari.counder@apnishala.org'), ('shital.palve@apnishala.org'),
    ('shivani.m@apnishala.org'), ('tarannum@apnishala.org'), ('trushal.d@apnishala.org')
)
insert into public.user_school_partner_access (profile_id, school_partner_id)
select profile.id, assignment.school_partner_id
from public.profiles profile
join auth.users user_account on user_account.id = profile.id
join mapped_emails mapped on mapped.work_email = lower(user_account.email)
join public.staff_school_partner_assignments assignment on assignment.staff_id = profile.staff_id
on conflict do nothing;

with mapped_emails(work_email) as (
  values
    ('abhijeet.dhurve@apnishala.org'), ('akash@apnishala.org'),
    ('ami.m@apnishala.org'), ('amreen@apnishala.org'),
    ('disha@apnishala.org'), ('gauri@apnishala.org'), ('kisan@apnishala.org'),
    ('komalpol.apnishala@gmail.com'), ('prashant.waglode@apnishala.org'),
    ('rajeshwari.counder@apnishala.org'), ('shital.palve@apnishala.org'),
    ('shivani.m@apnishala.org'), ('tarannum@apnishala.org'), ('trushal.d@apnishala.org')
)
insert into public.user_group_access (profile_id, group_id)
select profile.id, assignment.group_id
from public.profiles profile
join auth.users user_account on user_account.id = profile.id
join mapped_emails mapped on mapped.work_email = lower(user_account.email)
join public.staff_group_assignments assignment on assignment.staff_id = profile.staff_id
on conflict do nothing;

commit;
