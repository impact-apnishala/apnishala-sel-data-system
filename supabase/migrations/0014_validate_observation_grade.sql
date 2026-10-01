create or replace function public.validate_observation_grade()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  group_grade smallint;
begin
  select sgd.grade into group_grade
  from public.groups g
  join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
  where g.id = new.group_id;

  if new.assessment_type = 'obs_k_to_3' and group_grade not between 1 and 3 then
    raise exception 'OBS (K to 3) is only valid for Grades 1, 2 and 3';
  end if;
  if new.assessment_type = 'obs_4_to_10' and group_grade not between 4 and 10 then
    raise exception 'OBS (4 to 10) is only valid for Grades 4 to 10';
  end if;
  return new;
end;
$$;

create trigger validate_observation_grade_before_write
before insert or update on public.assessment_records
for each row execute function public.validate_observation_grade();
