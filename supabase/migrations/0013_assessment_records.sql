create table public.assessment_records (
  id uuid primary key default gen_random_uuid(),
  assessment_type text not null check (assessment_type in ('obs_k_to_3', 'obs_4_to_10', 'sjt', 'sr')),
  assessment_stage text not null check (assessment_stage in ('pre', 'post')),
  group_id uuid not null references public.groups(id),
  student_enrolment_id uuid not null references public.student_enrolments(id),
  assessment_date date not null,
  item_responses jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (assessment_type, assessment_stage, student_enrolment_id, assessment_date)
);

alter table public.assessment_records enable row level security;

create policy "active users manage assessment records"
  on public.assessment_records for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());
