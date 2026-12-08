alter table public.formative_assessments
  add column if not exists assessment_date date;

alter table public.formative_assessments
  alter column assessment_date set not null;

create index if not exists formative_assessments_date_idx
  on public.formative_assessments (assessment_date desc);
