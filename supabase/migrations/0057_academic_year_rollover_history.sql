-- Keeps an auditable, reversible record of each admin-led academic-year rollover.
create table if not exists public.academic_year_rollover_runs (
  id uuid primary key default gen_random_uuid(),
  source_academic_year_id uuid not null references public.academic_years(id),
  target_academic_year_id uuid not null references public.academic_years(id),
  school_partner_id uuid not null references public.schools_partners(id),
  source_programme_group_id uuid not null references public.groups(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  status text not null default 'completed' check (status in ('completed', 'rolled_back')),
  rolled_back_by uuid references public.profiles(id),
  rolled_back_at timestamptz
);

create table if not exists public.academic_year_rollover_run_students (
  rollover_run_id uuid not null references public.academic_year_rollover_runs(id) on delete cascade,
  student_id uuid not null references public.students(id),
  target_enrolment_id uuid not null references public.student_enrolments(id),
  had_existing_enrolment boolean not null,
  previous_group_id uuid references public.groups(id),
  previous_programme_group_id uuid references public.groups(id),
  previous_status public.student_status,
  applied_group_id uuid not null references public.groups(id),
  applied_programme_group_id uuid not null references public.groups(id),
  applied_status public.student_status not null,
  primary key (rollover_run_id, student_id)
);

create index if not exists academic_year_rollover_runs_created_at_idx
  on public.academic_year_rollover_runs(created_at desc);

create index if not exists academic_year_rollover_run_students_target_enrolment_idx
  on public.academic_year_rollover_run_students(target_enrolment_id);

alter table public.academic_year_rollover_runs enable row level security;
alter table public.academic_year_rollover_run_students enable row level security;

create or replace function public.run_academic_year_rollover(
  p_source_academic_year_id uuid,
  p_source_programme_group_id uuid,
  p_target_academic_year_id uuid,
  p_rows jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run_id uuid;
  v_school_id uuid;
  v_row record;
  v_previous record;
  v_target_enrolment_id uuid;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  ) then
    raise exception 'Only Admin users can complete an academic year rollover.';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Select at least one student for rollover.';
  end if;

  if p_source_academic_year_id = p_target_academic_year_id then
    raise exception 'Choose two different academic years.';
  end if;

  select sgd.school_partner_id into v_school_id
  from public.groups g
  join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  where g.id = p_source_programme_group_id
    and g.status = 'active'
    and sgd.academic_year_id = p_source_academic_year_id;

  if v_school_id is null then
    raise exception 'The selected source Programme Group must be active and belong to the current academic year.';
  end if;

  if not exists (
    select 1 from public.academic_years
    where id = p_target_academic_year_id and status = 'active'
  ) then
    raise exception 'The selected next academic year is not active.';
  end if;

  if (select count(*) from jsonb_to_recordset(p_rows) as r(student_id uuid, group_id uuid, programme_group_id uuid))
      <> (select count(distinct student_id) from jsonb_to_recordset(p_rows) as r(student_id uuid, group_id uuid, programme_group_id uuid)) then
    raise exception 'Each student can be included only once in a rollover.';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_rows) as r(student_id uuid, group_id uuid, programme_group_id uuid)
    left join public.student_enrolments source_enrolment
      on source_enrolment.student_id = r.student_id
      and source_enrolment.academic_year_id = p_source_academic_year_id
      and source_enrolment.programme_group_id = p_source_programme_group_id
      and source_enrolment.status = 'active'
    left join public.groups academic_group on academic_group.id = r.group_id
    left join public.school_grade_divisions academic_structure on academic_structure.id = academic_group.school_grade_division_id
    left join public.groups programme_group on programme_group.id = r.programme_group_id
    left join public.school_grade_divisions programme_structure on programme_structure.id = programme_group.school_grade_division_id
    where source_enrolment.id is null
      or academic_group.id is null
      or programme_group.id is null
      or academic_group.status <> 'active'
      or programme_group.status <> 'active'
      or academic_structure.academic_year_id <> p_target_academic_year_id
      or programme_structure.academic_year_id <> p_target_academic_year_id
      or academic_structure.school_partner_id <> v_school_id
      or programme_structure.school_partner_id <> v_school_id
  ) then
    raise exception 'Every selected student must be active in the source Programme Group, and proposed groups must be active next-year groups from the same School/Partner.';
  end if;

  insert into public.academic_year_rollover_runs (
    source_academic_year_id, target_academic_year_id, school_partner_id,
    source_programme_group_id, created_by
  ) values (
    p_source_academic_year_id, p_target_academic_year_id, v_school_id,
    p_source_programme_group_id, auth.uid()
  ) returning id into v_run_id;

  for v_row in
    select * from jsonb_to_recordset(p_rows) as r(student_id uuid, group_id uuid, programme_group_id uuid)
  loop
    select id, group_id, programme_group_id, status
      into v_previous
    from public.student_enrolments
    where student_id = v_row.student_id
      and academic_year_id = p_target_academic_year_id;

    insert into public.student_enrolments (
      student_id, academic_year_id, group_id, programme_group_id, status
    ) values (
      v_row.student_id, p_target_academic_year_id, v_row.group_id, v_row.programme_group_id, 'active'::public.student_status
    ) on conflict (student_id, academic_year_id) do update
      set group_id = excluded.group_id,
          programme_group_id = excluded.programme_group_id,
          status = 'active'::public.student_status
    returning id into v_target_enrolment_id;

    insert into public.academic_year_rollover_run_students (
      rollover_run_id, student_id, target_enrolment_id, had_existing_enrolment,
      previous_group_id, previous_programme_group_id, previous_status,
      applied_group_id, applied_programme_group_id, applied_status
    ) values (
      v_run_id, v_row.student_id, v_target_enrolment_id, v_previous.id is not null,
      v_previous.group_id, v_previous.programme_group_id, v_previous.status,
      v_row.group_id, v_row.programme_group_id, 'active'::public.student_status
    );
  end loop;

  return v_run_id;
end;
$$;

create or replace function public.list_academic_year_rollover_history()
returns table (
  rollover_run_id uuid,
  completed_at timestamptz,
  source_academic_year text,
  target_academic_year text,
  school_partner text,
  source_programme_group text,
  students_moved integer,
  status text,
  rolled_back_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  ) then
    raise exception 'Only Admin users can view rollover history.';
  end if;

  return query
  select
    r.id,
    r.created_at,
    source_year.label,
    target_year.label,
    school.name,
    source_group.group_name,
    count(items.student_id)::integer,
    r.status,
    r.rolled_back_at
  from public.academic_year_rollover_runs r
  join public.academic_years source_year on source_year.id = r.source_academic_year_id
  join public.academic_years target_year on target_year.id = r.target_academic_year_id
  join public.schools_partners school on school.id = r.school_partner_id
  join public.groups source_group on source_group.id = r.source_programme_group_id
  left join public.academic_year_rollover_run_students items on items.rollover_run_id = r.id
  group by r.id, source_year.label, target_year.label, school.name, source_group.group_name
  order by r.created_at desc;
end;
$$;

create or replace function public.undo_academic_year_rollover(p_rollover_run_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run public.academic_year_rollover_runs%rowtype;
  v_item record;
  v_blocked integer;
  v_count integer := 0;
begin
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'active'
  ) then
    raise exception 'Only Admin users can undo an academic year rollover.';
  end if;

  select * into v_run
  from public.academic_year_rollover_runs
  where id = p_rollover_run_id
  for update;

  if v_run.id is null then
    raise exception 'This rollover record was not found.';
  end if;
  if v_run.status = 'rolled_back' then
    raise exception 'This rollover has already been undone.';
  end if;

  select count(*) into v_blocked
  from public.academic_year_rollover_run_students items
  join public.student_enrolments enrolment on enrolment.id = items.target_enrolment_id
  where items.rollover_run_id = p_rollover_run_id
    and (
      enrolment.group_id <> items.applied_group_id
      or enrolment.programme_group_id <> items.applied_programme_group_id
      or enrolment.status <> items.applied_status
      or exists (select 1 from public.session_attendance where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.assessment_records where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.one_to_one_conversations where student_enrolment_id = enrolment.id)
      or exists (select 1 from public.caregiver_attendance_records where student_enrolment_id = enrolment.id)
    );

  if v_blocked > 0 then
    raise exception 'This rollover cannot be undone because % student enrolment(s) have been changed or now have linked programme records.', v_blocked;
  end if;

  for v_item in
    select * from public.academic_year_rollover_run_students
    where rollover_run_id = p_rollover_run_id
  loop
    if v_item.had_existing_enrolment then
      update public.student_enrolments
      set group_id = v_item.previous_group_id,
          programme_group_id = v_item.previous_programme_group_id,
          status = v_item.previous_status
      where id = v_item.target_enrolment_id;
    else
      delete from public.student_enrolments
      where id = v_item.target_enrolment_id;
    end if;
    v_count := v_count + 1;
  end loop;

  update public.academic_year_rollover_runs
  set status = 'rolled_back', rolled_back_at = now(), rolled_back_by = auth.uid()
  where id = p_rollover_run_id;

  return v_count;
end;
$$;

revoke all on table public.academic_year_rollover_runs from anon, authenticated;
revoke all on table public.academic_year_rollover_run_students from anon, authenticated;
revoke all on function public.run_academic_year_rollover(uuid, uuid, uuid, jsonb) from public, anon;
revoke all on function public.list_academic_year_rollover_history() from public, anon;
revoke all on function public.undo_academic_year_rollover(uuid) from public, anon;
grant execute on function public.run_academic_year_rollover(uuid, uuid, uuid, jsonb) to authenticated;
grant execute on function public.list_academic_year_rollover_history() to authenticated;
grant execute on function public.undo_academic_year_rollover(uuid) to authenticated;
