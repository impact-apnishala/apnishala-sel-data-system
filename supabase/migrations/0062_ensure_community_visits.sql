-- Ensure the community-visit table exists in environments where 0061 was not applied.
create table if not exists public.community_visits (
  id uuid primary key default gen_random_uuid(),
  facilitator_id uuid not null references public.staff(id),
  school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id),
  visit_term text not null check (visit_term in ('term_1','term_2')),
  visit_date date not null,
  grade text not null,
  student_enrolment_ids uuid[] not null check (cardinality(student_enrolment_ids) > 0),
  brief text,
  houses_visited integer not null check (houses_visited between 1 and 10),
  plan_link text not null,
  photo_link text not null,
  photo_uploaded text check (photo_uploaded in ('yes','no')),
  community_learning text not null,
  successes text not null,
  challenges text not null,
  family_caregiver_engagement integer not null check (family_caregiver_engagement between 1 and 5),
  communication_with_dignity integer not null check (communication_with_dignity between 1 and 5),
  partnerships text not null check (partnerships in ('yes','no')),
  school_management_committee text not null check (school_management_committee in ('yes','no')),
  caregiver_observations text not null,
  resources_to_share text not null,
  school_action_items text not null,
  suggestions_testimonials text not null,
  other_notes text not null,
  created_at timestamptz not null default now()
);

alter table public.community_visits
  alter column grade set not null,
  alter column houses_visited set not null,
  alter column plan_link set not null,
  alter column photo_link set not null,
  alter column community_learning set not null,
  alter column successes set not null,
  alter column challenges set not null,
  alter column family_caregiver_engagement set not null,
  alter column communication_with_dignity set not null,
  alter column partnerships set not null,
  alter column school_management_committee set not null,
  alter column caregiver_observations set not null,
  alter column resources_to_share set not null,
  alter column school_action_items set not null,
  alter column suggestions_testimonials set not null,
  alter column other_notes set not null;

alter table public.community_visits enable row level security;
drop policy if exists "scoped users manage community visits" on public.community_visits;
create policy "scoped users manage community visits" on public.community_visits
  for all to authenticated
  using (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id))
  with check (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id));

create index if not exists community_visits_date_idx on public.community_visits(visit_date desc);
