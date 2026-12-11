-- Qualify the facilitator_id column because the import functions also declare
-- a PL/pgSQL variable with that name.
do $$
declare
  v_definition text;
  v_updated text;
begin
  v_definition := pg_get_functiondef('public.import_directory_csv_import(text,jsonb)'::regprocedure);
  v_updated := replace(
    v_definition,
    'select staff_manager_id,facilitator_id into old_manager_id,old_facilitator_id from public.groups where school_grade_division_id=group_id;',
    'select g.staff_manager_id,g.facilitator_id into old_manager_id,old_facilitator_id from public.groups g where g.school_grade_division_id=group_id;'
  );
  if v_updated = v_definition then
    raise exception 'Could not fix the grade-division group metadata lookup.';
  end if;
  execute v_updated;

  v_definition := pg_get_functiondef('public.import_groups_template_csv_import(jsonb)'::regprocedure);
  v_updated := replace(
    v_definition,
    'select staff_manager_id,facilitator_id into old_manager_id,old_facilitator_id from public.groups where school_grade_division_id=structure_id;',
    'select g.staff_manager_id,g.facilitator_id into old_manager_id,old_facilitator_id from public.groups g where g.school_grade_division_id=structure_id;'
  );
  if v_updated = v_definition then
    raise exception 'Could not fix the Groups template metadata lookup.';
  end if;
  execute v_updated;
end;
$$;
