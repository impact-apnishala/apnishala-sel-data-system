alter table public.educator_engagements drop constraint if exists educator_engagements_challenges_check;
alter table public.educator_engagements alter column challenges type text using challenges::text;

create table public.caregiver_engagements (
  id uuid primary key default gen_random_uuid(), engagement_date date not null, facilitator_ids uuid[] not null,
  total_participants integer not null check(total_participants >= 0), engagement_type text not null,
  school_partner_id uuid not null references public.schools_partners(id), engagement_details text[] not null default '{}',
  engagement_mode text not null, plan_link text, photo_uploaded boolean not null default false,
  successes text, challenges text, family_engagement smallint check(family_engagement between 1 and 5),
  communication_dignity smallint check(communication_dignity between 1 and 5), partnerships smallint check(partnerships between 1 and 5),
  school_management_committee smallint check(school_management_committee between 1 and 5), resources_to_share text,
  school_action_items text, suggestions_testimonials text, other_notes text, created_at timestamptz not null default now()
);
create table public.caregiver_attendance_sessions (
  id uuid primary key default gen_random_uuid(), attendance_date date not null, school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id), facilitator_ids uuid[] not null, created_at timestamptz not null default now()
);
create table public.caregiver_attendance_records (
  id uuid primary key default gen_random_uuid(), attendance_session_id uuid not null references public.caregiver_attendance_sessions(id) on delete cascade,
  student_enrolment_id uuid not null references public.student_enrolments(id), status public.attendance_status not null,
  unique(attendance_session_id, student_enrolment_id)
);
alter table public.caregiver_engagements enable row level security;
alter table public.caregiver_attendance_sessions enable row level security;
alter table public.caregiver_attendance_records enable row level security;
create policy "active users submit caregiver engagements" on public.caregiver_engagements for all to authenticated using(public.can_submit_programme_data()) with check(public.can_submit_programme_data());
create policy "active users submit caregiver attendance sessions" on public.caregiver_attendance_sessions for all to authenticated using(public.can_submit_programme_data()) with check(public.can_submit_programme_data());
create policy "active users submit caregiver attendance records" on public.caregiver_attendance_records for all to authenticated using(public.can_submit_programme_data()) with check(public.can_submit_programme_data());
