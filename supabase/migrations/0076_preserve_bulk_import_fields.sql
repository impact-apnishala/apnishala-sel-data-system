-- Preserve optional group metadata supplied with grade–division imports, and
-- let the Groups importer populate/update the group created for that structure.
alter table public.groups
  add column if not exists group_reference text;

do $$
declare
  v_definition text;
  v_updated text;
  v_old text;
  v_new text;
begin
  -- Grade–division validation normally rejects existing structures. Permit a
  -- re-import when the CSV explicitly includes any mapped group metadata field.
  v_definition := pg_get_functiondef('public.validate_directory_csv_import(text,jsonb)'::regprocedure);
  v_old := $old$if exists(select 1 from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=division_text) then row_errors := array_append(row_errors,'This grade and division already exists for this School/Partner and Academic Year.'); end if;$old$;
  v_new := $new$if exists(select 1 from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=division_text)
        and not (r ? 'group_reference' or r ? 'staff_manager_email' or r ? 'facilitator_email' or r ? 'session_day' or r ? 'session_start_time' or r ? 'session_end_time') then
          row_errors := array_append(row_errors,'This grade and division already exists. Include the optional group metadata columns to update its group record.');
      end if;$new$;
  v_updated := replace(v_definition, v_old, v_new);
  if v_updated = v_definition then raise exception 'Could not update the grade–division duplicate check.'; end if;

  v_old := 'grade_n integer; division_text text; role_text text; year_list text[]; item text;';
  v_new := 'grade_n integer; division_text text; role_text text; year_list text[]; item text; start_time time; end_time time;';
  v_definition := replace(v_updated, v_old, v_new);
  if v_definition = v_updated then raise exception 'Could not add group session-time validation variables.'; end if;

  v_old := $old$if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
    elsif p_kind = 'staff' then$old$;
  v_new := $new$start_time := null; end_time := null;
      if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
      foreach item in array array['staff_manager_email','facilitator_email'] loop
        if nullif(lower(btrim(coalesce(r->>item,''))),'') is not null
          and not exists(select 1 from public.staff where lower(work_email)=lower(btrim(r->>item)) and status='active') then
          row_errors := array_append(row_errors,item||' does not match an active staff record.');
        end if;
      end loop;
      begin
        if nullif(btrim(coalesce(r->>'session_start_time','')),'') is not null then start_time := (r->>'session_start_time')::time; end if;
        if nullif(btrim(coalesce(r->>'session_end_time','')),'') is not null then end_time := (r->>'session_end_time')::time; end if;
      exception when others then
        row_errors := array_append(row_errors,'Session times must use 24-hour HH:MM format.');
      end;
      if start_time is not null and (start_time < time '07:00' or start_time > time '19:00') then row_errors := array_append(row_errors,'Session start time must be between 07:00 and 19:00.'); end if;
      if end_time is not null and (end_time < time '07:00' or end_time > time '19:00') then row_errors := array_append(row_errors,'Session end time must be between 07:00 and 19:00.'); end if;
      if start_time is not null and end_time is not null and end_time <= start_time then row_errors := array_append(row_errors,'Session end time must be after its start time.'); end if;
    elsif p_kind = 'staff' then$new$;
  v_updated := replace(v_definition, v_old, v_new);
  if v_updated = v_definition then raise exception 'Could not add group metadata validation.'; end if;
  execute v_updated;

  -- Extend the directory importer without changing its other import branches.
  v_definition := pg_get_functiondef('public.import_directory_csv_import(text,jsonb)'::regprocedure);
  v_old := 'validation jsonb; r jsonb; imported integer := 0; school_id uuid; year_id uuid; group_id uuid; staff_id uuid; educator_id uuid; role_text text; status_text text; v_group_name text; item text;';
  v_new := 'validation jsonb; r jsonb; imported integer := 0; school_id uuid; year_id uuid; group_id uuid; staff_id uuid; educator_id uuid; manager_id uuid; facilitator_id uuid; old_manager_id uuid; old_facilitator_id uuid; new_group_id uuid; start_time time; end_time time; role_text text; status_text text; v_group_name text; item text;';
  v_updated := replace(v_definition, v_old, v_new);
  if v_updated = v_definition then raise exception 'Could not extend the directory importer variables.'; end if;

  v_old := $old$insert into public.school_grade_divisions(school_partner_id,academic_year_id,grade,division,status)
      values(school_id,year_id,(r->>'grade')::smallint,upper(btrim(r->>'division')),lower(r->>'status')::public.record_status)
      returning id into group_id;
      insert into public.groups(school_grade_division_id,group_name,status)
      select sgd.id,lpad(sgd.grade::text,2,'0')||'-'||upper(sgd.division),sgd.status
      from public.school_grade_divisions sgd where sgd.id=group_id
      on conflict (school_grade_division_id) do nothing;$old$;
  v_new := $new$insert into public.school_grade_divisions(school_partner_id,academic_year_id,grade,division,status)
      values(school_id,year_id,(r->>'grade')::smallint,upper(btrim(r->>'division')),lower(r->>'status')::public.record_status)
      on conflict (school_partner_id,academic_year_id,grade,division) do update set status=excluded.status
      returning id into group_id;
      select id into manager_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'staff_manager_email'),'')) and status='active';
      select id into facilitator_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'facilitator_email'),'')) and status='active';
      start_time := nullif(btrim(coalesce(r->>'session_start_time','')),'')::time;
      end_time := nullif(btrim(coalesce(r->>'session_end_time','')),'')::time;
      select staff_manager_id,facilitator_id into old_manager_id,old_facilitator_id from public.groups where school_grade_division_id=group_id;
      insert into public.groups as current_group(school_grade_division_id,group_name,group_reference,status,staff_manager_id,facilitator_id,session_day,session_start_time,session_end_time)
      values(group_id,lpad((r->>'grade')::text,2,'0')||'-'||upper(btrim(r->>'division')),nullif(btrim(coalesce(r->>'group_reference','')),''),lower(r->>'status')::public.record_status,manager_id,facilitator_id,nullif(btrim(coalesce(r->>'session_day','')),''),start_time,end_time)
      on conflict (school_grade_division_id) do update set
        group_name=excluded.group_name,
        group_reference=coalesce(nullif(excluded.group_reference,''),current_group.group_reference),
        status=excluded.status,
        staff_manager_id=coalesce(excluded.staff_manager_id,current_group.staff_manager_id),
        facilitator_id=coalesce(excluded.facilitator_id,current_group.facilitator_id),
        session_day=coalesce(nullif(excluded.session_day,''),current_group.session_day),
        session_start_time=coalesce(excluded.session_start_time,current_group.session_start_time),
        session_end_time=coalesce(excluded.session_end_time,current_group.session_end_time)
      returning id into new_group_id;
      delete from public.staff_group_assignments a where a.group_id=new_group_id and a.staff_id in (old_manager_id,old_facilitator_id)
        and a.staff_id is distinct from coalesce(manager_id,old_manager_id)
        and a.staff_id is distinct from coalesce(facilitator_id,old_facilitator_id);
      if manager_id is not null then
        insert into public.staff_school_partner_assignments(staff_id,school_partner_id) values(manager_id,school_id) on conflict do nothing;
        insert into public.staff_group_assignments(staff_id,group_id) values(manager_id,new_group_id) on conflict do nothing;
      end if;
      if facilitator_id is not null then
        insert into public.staff_school_partner_assignments(staff_id,school_partner_id) values(facilitator_id,school_id) on conflict do nothing;
        insert into public.staff_group_assignments(staff_id,group_id) values(facilitator_id,new_group_id) on conflict do nothing;
      end if;$new$;
  v_definition := replace(v_updated, v_old, v_new);
  if v_definition = v_updated then raise exception 'Could not map group metadata in the directory importer.'; end if;
  execute v_definition;

  -- Allow the detailed Groups template to update the shell groups already
  -- created from Grade–division imports, instead of rejecting them as dupes.
  v_definition := pg_get_functiondef('public.validate_groups_template_csv_import(jsonb)'::regprocedure);
  v_old := $old$if exists(select 1 from public.school_grade_divisions sgd join public.groups g on g.school_grade_division_id=sgd.id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and sgd.grade=grade_n and upper(sgd.division)=division_text) then row_errors:=array_append(row_errors,'This Group already exists for this School/Partner and Academic Year.'); end if;$old$;
  v_updated := replace(v_definition, v_old, '');
  if v_updated = v_definition then raise exception 'Could not allow group updates through the Groups template.'; end if;
  execute v_updated;

  v_definition := pg_get_functiondef('public.import_groups_template_csv_import(jsonb)'::regprocedure);
  v_old := 'validation jsonb; r jsonb; imported integer:=0; school_id uuid; year_id uuid; structure_id uuid; manager_id uuid; facilitator_id uuid; new_group_id uuid; grade_n integer; group_name_text text;';
  v_new := 'validation jsonb; r jsonb; imported integer:=0; school_id uuid; year_id uuid; structure_id uuid; manager_id uuid; facilitator_id uuid; old_manager_id uuid; old_facilitator_id uuid; new_group_id uuid; grade_n integer; group_name_text text;';
  v_updated := replace(v_definition, v_old, v_new);
  if v_updated = v_definition then raise exception 'Could not extend the Groups importer variables.'; end if;
  v_old := $old$    insert into public.groups(school_grade_division_id,group_name,status,staff_manager_id,facilitator_id,session_day,session_start_time,session_end_time)
    values(structure_id,lpad(grade_n::text,2,'0')||'-'||split_part(group_name_text,'-',2),lower(r->>'status')::public.record_status,manager_id,facilitator_id,nullif(btrim(r->>'session_day'),''),nullif(r->>'session_start_time','')::time,nullif(r->>'session_end_time','')::time)
    returning id into new_group_id;$old$;
  v_new := $new$    select staff_manager_id,facilitator_id into old_manager_id,old_facilitator_id from public.groups where school_grade_division_id=structure_id;
    insert into public.groups as current_group(school_grade_division_id,group_name,group_reference,status,staff_manager_id,facilitator_id,session_day,session_start_time,session_end_time)
    values(structure_id,lpad(grade_n::text,2,'0')||'-'||split_part(group_name_text,'-',2),nullif(btrim(r->>'group_reference'),''),lower(r->>'status')::public.record_status,manager_id,facilitator_id,nullif(btrim(r->>'session_day'),''),nullif(r->>'session_start_time','')::time,nullif(r->>'session_end_time','')::time)
    on conflict (school_grade_division_id) do update set
      group_name=excluded.group_name,
      group_reference=coalesce(nullif(excluded.group_reference,''),current_group.group_reference),
      status=excluded.status,
      staff_manager_id=coalesce(excluded.staff_manager_id,current_group.staff_manager_id),
      facilitator_id=coalesce(excluded.facilitator_id,current_group.facilitator_id),
      session_day=coalesce(nullif(excluded.session_day,''),current_group.session_day),
      session_start_time=coalesce(excluded.session_start_time,current_group.session_start_time),
      session_end_time=coalesce(excluded.session_end_time,current_group.session_end_time)
    returning id into new_group_id;
    delete from public.staff_group_assignments a where a.group_id=new_group_id and a.staff_id in (old_manager_id,old_facilitator_id)
      and a.staff_id is distinct from coalesce(manager_id,old_manager_id)
      and a.staff_id is distinct from coalesce(facilitator_id,old_facilitator_id);$new$;
  v_definition := replace(v_updated, v_old, v_new);
  if v_definition = v_updated then raise exception 'Could not make the Groups importer update existing groups.'; end if;
  execute v_definition;
end $$;

revoke all on function public.import_directory_csv_import(text,jsonb) from public,anon;
revoke all on function public.import_groups_template_csv_import(jsonb) from public,anon;
grant execute on function public.import_directory_csv_import(text,jsonb) to authenticated;
grant execute on function public.import_groups_template_csv_import(jsonb) to authenticated;
