-- Duplicate-review decisions are durable so a reviewed pair never reappears.
create table if not exists public.student_duplicate_decisions (
  id uuid primary key default gen_random_uuid(),
  student_low_id uuid not null references public.students(id) on delete cascade,
  student_high_id uuid not null references public.students(id) on delete cascade,
  decision text not null check (decision in ('unique', 'merged')),
  survivor_student_id uuid references public.students(id),
  decided_by uuid references auth.users(id),
  decided_at timestamptz not null default now(),
  check (student_low_id <> student_high_id),
  unique (student_low_id, student_high_id)
);

alter table public.student_duplicate_decisions enable row level security;
drop policy if exists "programme admins manage student duplicate decisions" on public.student_duplicate_decisions;
create policy "programme admins manage student duplicate decisions"
on public.student_duplicate_decisions for all to authenticated
using (public.is_programme_admin())
with check (public.is_programme_admin());

create or replace function public.merge_duplicate_students(p_survivor_id uuid, p_duplicate_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_low uuid := least(p_survivor_id, p_duplicate_id);
  v_high uuid := greatest(p_survivor_id, p_duplicate_id);
  v_reassigned integer := 0;
  v_overlapping integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can merge duplicate students';
  end if;
  if p_survivor_id = p_duplicate_id then raise exception 'Choose two different students'; end if;
  if not exists (select 1 from public.students where id = p_survivor_id)
     or not exists (select 1 from public.students where id = p_duplicate_id) then
    raise exception 'One or both student records no longer exist';
  end if;

  update public.student_enrolments source
  set student_id = p_survivor_id
  where source.student_id = p_duplicate_id
    and not exists (
      select 1 from public.student_enrolments target
      where target.student_id = p_survivor_id
        and target.academic_year_id = source.academic_year_id
    );
  get diagnostics v_reassigned = row_count;

  update public.student_enrolments source
  set status = 'dropout'
  where source.student_id = p_duplicate_id and source.status = 'active';
  get diagnostics v_overlapping = row_count;

  update public.students set status = 'dropout' where id = p_duplicate_id;
  insert into public.student_duplicate_decisions (student_low_id, student_high_id, decision, survivor_student_id, decided_by)
  values (v_low, v_high, 'merged', p_survivor_id, auth.uid())
  on conflict (student_low_id, student_high_id)
  do update set decision = excluded.decision, survivor_student_id = excluded.survivor_student_id, decided_by = excluded.decided_by, decided_at = now();
  insert into public.audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  values (auth.uid(), 'merge', 'student_duplicate', p_duplicate_id, jsonb_build_object('survivor_student_id', p_survivor_id, 'reassigned_enrolments', v_reassigned, 'overlapping_enrolments_archived', v_overlapping));
  return jsonb_build_object('survivor_student_id', p_survivor_id, 'reassigned_enrolments', v_reassigned, 'overlapping_enrolments_archived', v_overlapping);
end;
$$;

revoke execute on function public.merge_duplicate_students(uuid, uuid) from public, anon;
grant execute on function public.merge_duplicate_students(uuid, uuid) to authenticated;
