create table public.one_to_one_conversations (
  id uuid primary key default gen_random_uuid(),
  student_enrolment_id uuid not null references public.student_enrolments(id) on delete cascade,
  term text not null check (term in ('term_1', 'term_2')),
  conversation_date date not null,
  conversation_notes text not null,
  evidence_link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_enrolment_id, term)
);

create table public.classroom_conversations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id),
  conversation_date date not null,
  conversation_month date not null,
  conversation_notes text not null,
  evidence_link text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, conversation_date)
);

alter table public.one_to_one_conversations enable row level security;
alter table public.classroom_conversations enable row level security;

create policy "active users submit one to one conversations" on public.one_to_one_conversations
  for all to authenticated using (public.can_submit_programme_data()) with check (public.can_submit_programme_data());

create policy "active users submit classroom conversations" on public.classroom_conversations
  for all to authenticated using (public.can_submit_programme_data()) with check (public.can_submit_programme_data());
