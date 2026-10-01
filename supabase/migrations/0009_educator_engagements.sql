create table public.educator_engagements (
  id uuid primary key default gen_random_uuid(),
  engagement_date date not null,
  facilitator_ids uuid[] not null,
  total_participants integer not null check (total_participants >= 0),
  engagement_type text not null check (engagement_type in ('school_wise', 'grade_wise', 'one_to_one', 'observations')),
  school_partner_id uuid not null references public.schools_partners(id),
  engagement_details text[] not null default '{}',
  engagement_mode text not null check (engagement_mode in ('in_person', 'online', 'whatsapp_based')),
  plan_link text,
  photo_uploaded boolean not null default false,
  successes text,
  challenges smallint check (challenges between 1 and 5),
  school_vision_values smallint check (school_vision_values between 1 and 5),
  school_culture smallint check (school_culture between 1 and 5),
  professional_development smallint check (professional_development between 1 and 5),
  pedagogical_approach smallint check (pedagogical_approach between 1 and 5),
  child_protection smallint check (child_protection between 1 and 5),
  systems_structures_evaluation smallint check (systems_structures_evaluation between 1 and 5),
  infrastructure_usability smallint check (infrastructure_usability between 1 and 5),
  resources_to_share text,
  school_action_items text,
  suggestions_testimonials text,
  other_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.educator_engagements enable row level security;

create policy "active users submit educator engagements" on public.educator_engagements
  for all to authenticated using (public.can_submit_programme_data()) with check (public.can_submit_programme_data());
