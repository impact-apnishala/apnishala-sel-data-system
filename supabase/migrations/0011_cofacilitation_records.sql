create table public.cofacilitation_records (
  id uuid primary key default gen_random_uuid(),
  school_partner_id uuid not null references public.schools_partners(id),
  group_id uuid not null references public.groups(id),
  educator_id uuid not null references public.educators(id),
  facilitator_id uuid not null references public.staff(id),
  cofacilitation_date date not null,
  plan_link text,
  topic_covered text not null,
  cofacilitation_notes text,
  classroom_conversation text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cofacilitation_records enable row level security;

create policy "active users manage cofacilitation records"
  on public.cofacilitation_records for all to authenticated
  using (public.can_submit_programme_data())
  with check (public.can_submit_programme_data());
