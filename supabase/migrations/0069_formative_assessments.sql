-- Formative Assessment log based on the Formative Assessment Google Sheet.
create table if not exists public.formative_assessments (
  id uuid primary key default gen_random_uuid(),
  academic_year_id uuid not null references public.academic_years(id),
  school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id),
  grade smallint not null check (grade between 1 and 10),
  module_number smallint not null check (module_number between 1 and 7),
  session_status text not null check (session_status in ('No Action Needed (Grasped)', 'Alternative Support Needed')),
  shift text not null check (shift in ('Morning', 'Afternoon')),
  goal text not null,
  classroom_responses text not null,
  assessment_tools_used text not null,
  facilitator_observations text not null,
  recall_definition boolean not null default false,
  explain_relate boolean not null default false,
  personal_examples boolean not null default false,
  imagines_application boolean not null default false,
  module_success numeric(5,2) not null default 0 check (module_success between 0 and 100),
  next_steps text not null,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.formative_assessments enable row level security;

drop policy if exists "scoped users manage formative assessments" on public.formative_assessments;
create policy "scoped users manage formative assessments"
  on public.formative_assessments for all to authenticated
  using (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id))
  with check (public.can_submit_school(school_partner_id) and public.can_submit_group(group_id));

create index if not exists formative_assessments_year_school_group_idx
  on public.formative_assessments (academic_year_id, school_partner_id, group_id, created_at desc);
