-- Sessions identify the Programme Group that received an SEL session.
-- The combined CSV importer must therefore match attendance against
-- student_enrolments.programme_group_id, not the academic group_id.

do $$
declare
  v_definition text;
  v_updated_definition text;
begin
  select pg_get_functiondef('public.validate_sessions_attendance_csv_import_base(jsonb,jsonb)'::regprocedure)
    into v_definition;
  v_updated_definition := regexp_replace(
    v_definition,
    'se\\.group_id\\s*=\\s*v_group_id',
    'se.programme_group_id = v_group_id',
    'g'
  );
  if v_updated_definition = v_definition then
    raise exception 'Could not update the attendance validation Programme Group lookup';
  end if;
  execute v_updated_definition;

  select pg_get_functiondef('public.import_sessions_attendance_csv_import(jsonb,jsonb)'::regprocedure)
    into v_definition;
  v_updated_definition := regexp_replace(
    v_definition,
    'se\\.group_id\\s*=\\s*v_group_id',
    'se.programme_group_id = v_group_id',
    'g'
  );
  if v_updated_definition = v_definition then
    raise exception 'Could not update the attendance import Programme Group lookup';
  end if;
  execute v_updated_definition;
end;
$$;
