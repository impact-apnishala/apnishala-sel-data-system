-- Store the competency scores produced by SJT responses.
-- SJT does not assess Self Awareness. The other competencies deliberately retain
-- their full framework denominators, including unmapped sub-competencies.

alter table public.assessment_records
  add column if not exists competency_scores jsonb;

create or replace function public.sjt_competency_scores(p_responses jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  with mapping as (
    select key as item_key, replace(code, '-', '') as sub_competency, left(code, 1) = '-' as reverse_score
    from jsonb_each(
      '{
        "1a":["-RS2","-RS4","-SO6","-RS6","-RD3","-RD3"],"1b":["RS2","RS4","SO6","RS6","RD3","RD3"],"1c":["-RS2","-RS4","-RS6","RD3"],"1d":["RS2","RS4","RS6","RS7","RD3"],
        "2a":["-RS1","-RS4","SM3","-SM6"],"2b":["RS1","RS4","SM3"],"2c":["-RS1","-RS4","SM3","SM6","SM4"],"2d":["-RS1","-RS4","SM3","-SM6"],
        "3a":["SO2","RS6","SO7","RS2","SO5"],"3b":["SO2","SO8","SO5","RS7","SO7"],"3c":["-SO2","-RS6","-SO7","-SO5","-RS7"],"3d":["SO2","SO5","RS7","RS2","RS6"],
        "4a":["-RD2","-RD3","-RD4","-RS6","-SO6"],"4b":["-RD2","-RD3","RD4","RD5","-RS6","SO6"],"4c":["RD2","RD3","RD4","RS5","RS6","SO6"],"4d":["-RD2","-RD3","RD4","RS1","-RS6","SO6"],
        "5a":["RS2","RS6","SO1","SO3","SO2"],"5b":["RS2","RS6","SO1","SO3","SO2","SO5","SO7"],"5c":["-RS2","-RS6","-SO1","-SO2","-SO3","-SO5"],"5d":["RS2","RS6","RS5","RS7","SO1","SO2","SO3","SO5","SO6","SO7","RD2","RD5"],
        "6a":["RS1","-RS2","-RS6","-RS7","-SO1","-SO2"],"6b":["RS1","RS2","RS5","RS6","RS7","SO1","SO2","SO6"],"6c":["-RS1","-RS2","RS5","-RS6","RS7","-SO1","-SO2"],"6d":["-RS1","-RS2","-RS5","-RS6","-RS7","-SO2","-SO3"],
        "7a":["-SM1","-SM2","-SM4","-RD2","-RD4"],"7b":["SM1","SM2","SM4","SM5","-RD2","-RS5"],"7c":["-SM1","-SM2","-SM4","-RD2","-RD4","RS1"],"7d":["SM1","SM2","SM4","SM6","RD2","RD4"],
        "8a":["SM1","SM4","-SM5","RS7","RS5","RD5"],"8b":["SM1","SM4","-RS1","-RS6","-RS7","-RS5"],"8c":["-SM1","-SM4","-RS6","-RS7","-RS5"],"8d":["SM1","SM4","RS1","RS6","RS7","RS5","RD2"],
        "9a":["-SM4","-SM3","SM5","-SM6","-RD4"],"9b":["SM1","SM3","SM5","SM4","RD5"],"9c":["SM1","SM3","SM4","SM6","RD5"],"9d":["-SM3","-SM4","SM5","SM6","-RD4"],
        "10a":["-SO1","-SO2","-SO5","-SO8","-SO6","-RD1","-RD2","-RS6","-RS7"],"10b":["SO2","SO5","SO8","-SO1","SO6","-RS7","-RD1","-RD2","-RD4"],"10c":["RS6","RS7","SO1","SO5","SO6","SO2","SO8","RD1","-RD4"],"10d":["RS3","RS6","RS7","SO1","SO2","SO5","SO7","SO8","RD1","RD2"],
        "11a":["-RD2","-RD3","-RD4","SM5"],"11b":["RD2","RD3","RD4","RD5","SO2"],"11c":["-RD2","-RD3","-RD4","-SM5"],"11d":["-RD2","-RD3","-RD4"],
        "12a":["SM3","SM4","SM5","RD5"],"12b":["-SM3","-SM6","-RD3","-RD4","-RD5"],"12c":["SM2","-SM5","-SM6","RD5","-RD3","-RD4"],"12d":["SM3","SM5","SM6","RD4","RD2"]
      }'::jsonb
    ) as entries(key, codes), jsonb_array_elements_text(entries.codes) as code
  ), sub_scores as (
    select sub_competency,
      coalesce(sum(case
        when (p_responses ->> item_key) ~ '^[0-3]$' and reverse_score then 3 - (p_responses ->> item_key)::numeric
        when (p_responses ->> item_key) ~ '^[0-3]$' then (p_responses ->> item_key)::numeric
        else 0
      end), 0) / (count(*) * 3.0) as normalized_score
    from mapping
    group by sub_competency
  ), competency_scores as (
    select left(sub_competency, 2) as competency,
      sum(normalized_score) as normalized_total
    from sub_scores
    group by left(sub_competency, 2)
  )
  select jsonb_build_object(
    'self_awareness', null,
    'self_management', round(coalesce((select normalized_total from competency_scores where competency = 'SM'), 0) / 8 * 4, 4),
    'relationship_skills', round(coalesce((select normalized_total from competency_scores where competency = 'RS'), 0) / 7 * 4, 4),
    'social_awareness', round(coalesce((select normalized_total from competency_scores where competency = 'SO'), 0) / 8 * 4, 4),
    'responsible_decision_making', round(coalesce((select normalized_total from competency_scores where competency = 'RD'), 0) / 6 * 4, 4)
  );
$$;

create or replace function public.set_assessment_competency_scores()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.assessment_type = 'sjt' then
    new.competency_scores := public.sjt_competency_scores(new.item_responses);
  else
    new.competency_scores := null;
  end if;
  return new;
end;
$$;

drop trigger if exists assessment_competency_scores_before_write on public.assessment_records;
create trigger assessment_competency_scores_before_write
before insert or update of assessment_type, item_responses on public.assessment_records
for each row execute function public.set_assessment_competency_scores();

update public.assessment_records
set competency_scores = public.sjt_competency_scores(item_responses)
where assessment_type = 'sjt';
