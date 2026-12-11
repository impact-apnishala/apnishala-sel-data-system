-- Keep the staff assignment/access mappings in sync when groups are bulk
-- imported with a manager or facilitator.
create or replace function public.import_groups_template_csv_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare validation jsonb; r jsonb; imported integer:=0; school_id uuid; year_id uuid; structure_id uuid; manager_id uuid; facilitator_id uuid; new_group_id uuid; grade_n integer; group_name_text text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then raise exception 'Only programme directory managers can import groups'; end if;
  validation:=public.validate_groups_template_csv_import(p_rows);
  if not coalesce((validation->>'valid')::boolean,false) then raise exception 'Group import validation failed' using detail=validation::text; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    select id into school_id from public.schools_partners where assigned_code=upper(btrim(r->>'school_partner_code'));
    select id into year_id from public.academic_years where label=btrim(r->>'academic_year');
    group_name_text:=upper(regexp_replace(btrim(r->>'group_name'),'\s+','','g')); grade_n:=split_part(group_name_text,'-',1)::integer;
    select id into structure_id from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=split_part(group_name_text,'-',2);
    select id into manager_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'staff_manager_email'),''));
    select id into facilitator_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'facilitator_email'),''));
    insert into public.groups(school_grade_division_id,group_name,status,staff_manager_id,facilitator_id,session_day,session_start_time,session_end_time)
    values(structure_id,lpad(grade_n::text,2,'0')||'-'||split_part(group_name_text,'-',2),lower(r->>'status')::public.record_status,manager_id,facilitator_id,nullif(btrim(r->>'session_day'),''),nullif(r->>'session_start_time','')::time,nullif(r->>'session_end_time','')::time)
    returning id into new_group_id;
    if manager_id is not null then
      insert into public.staff_school_partner_assignments(staff_id,school_partner_id) values(manager_id,school_id) on conflict do nothing;
      insert into public.staff_group_assignments(staff_id,group_id) values(manager_id,new_group_id) on conflict do nothing;
    end if;
    if facilitator_id is not null then
      insert into public.staff_school_partner_assignments(staff_id,school_partner_id) values(facilitator_id,school_id) on conflict do nothing;
      insert into public.staff_group_assignments(staff_id,group_id) values(facilitator_id,new_group_id) on conflict do nothing;
    end if;
    imported:=imported+1;
  end loop;
  insert into public.audit_log(actor_user_id,action,entity_type,after_data) values(auth.uid(),'bulk_import','groups',jsonb_build_object('imported_rows',imported));
  return jsonb_build_object('imported_rows',imported);
end $$;

revoke all on function public.import_groups_template_csv_import(jsonb) from public,anon;
grant execute on function public.import_groups_template_csv_import(jsonb) to authenticated;
