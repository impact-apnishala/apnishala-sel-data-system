create table if not exists public.community_visits (
  id uuid primary key default gen_random_uuid(),
  facilitator_id uuid not null references public.staff(id),
  school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id),
  visit_term text not null check (visit_term in ('term_1','term_2')),
  visit_date date not null,
  grade text,
  student_enrolment_ids uuid[] not null default '{}',
  brief text,
  houses_visited integer check (houses_visited between 1 and 10),
  plan_link text,
  photo_link text,
  photo_uploaded text check (photo_uploaded in ('yes','no')),
  community_learning text,
  successes text,
  challenges text,
  family_caregiver_engagement integer check (family_caregiver_engagement between 1 and 5),
  communication_with_dignity integer check (communication_with_dignity between 1 and 5),
  partnerships text check (partnerships in ('yes','no')),
  school_management_committee text check (school_management_committee in ('yes','no')),
  caregiver_observations text,
  resources_to_share text,
  school_action_items text,
  suggestions_testimonials text,
  other_notes text,
  created_at timestamptz not null default now()
);

alter table public.community_visits enable row level security;
create policy "scoped users manage community visits" on public.community_visits
  for all to authenticated
  using (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id))
  with check (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id));

create index if not exists community_visits_date_idx on public.community_visits(visit_date desc);
