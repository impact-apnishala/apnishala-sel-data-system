-- Admin bulk import mappings for directory records and existing-student
-- enrolments. Validation is all-or-nothing and every importer revalidates.

create or replace function public.validate_directory_csv_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb; n integer := 0; errors jsonb := '[]'::jsonb; row_errors text[];
  code text; v_label text; status_text text; name_text text; uid text; email text;
  school_id uuid; year_id uuid; academic_group_id uuid; programme_group_id uuid;
  grade_n integer; division_text text; role_text text; year_list text[]; item text;
  seen text[] := '{}'; key_text text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then raise exception 'Only programme directory managers can import these records'; end if;
  if p_kind not in ('academic-years','schools','grade-divisions','staff','enrolments') then raise exception 'Unsupported directory import type'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The CSV contains no data rows'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Import no more than 2,000 rows at a time'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    n := n + 1; row_errors := array[]::text[];
    if p_kind = 'academic-years' then
      v_label := btrim(coalesce(r->>'academic_year','')); status_text := lower(btrim(coalesce(r->>'status','')));
      if v_label !~ '^[0-9]{4}-[0-9]{2}$' then row_errors := array_append(row_errors,'Academic year must use consecutive YYYY-YY format, such as 2025-26.');
      elsif substring(v_label from 6 for 2) <> lpad(((substring(v_label from 1 for 4)::integer + 1) % 100)::text,2,'0') then row_errors := array_append(row_errors,'Academic year end must be the year after its start, such as 2025-26.'); end if;
      if v_label = any(seen) or exists(select 1 from public.academic_years where academic_years.label=v_label) then row_errors := array_append(row_errors,'Academic year already exists in this file or database.'); end if; seen := array_append(seen,v_label);
      if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
      foreach item in array array['start_date','term_1_start','term_2_start','end_date'] loop
        if nullif(btrim(coalesce(r->>item,'')),'') is not null then
          if (r->>item) !~ '^\d{4}-\d{2}-\d{2}$' then row_errors := array_append(row_errors,item||' must use YYYY-MM-DD.');
          else begin perform (r->>item)::date; exception when others then row_errors := array_append(row_errors,item||' is not a valid calendar date.'); end; end if;
        elsif item in ('start_date','term_1_start') then row_errors := array_append(row_errors,item||' is required.'); end if;
      end loop;
      
      foreach item in array array['sessions_per_group_annual','classroom_conversations_per_group_monthly','one_to_one_conversations_per_student_term','educator_engagements_per_school_monthly','caregiver_engagements_per_group_monthly'] loop
        if nullif(btrim(coalesce(r->>item,'')),'') is not null and (r->>item) !~ '^\d+$' then row_errors := array_append(row_errors,item||' must be a whole number.'); end if;
      end loop;
    elsif p_kind = 'schools' then
      name_text := btrim(coalesce(r->>'school_partner_name','')); code := upper(btrim(coalesce(r->>'assigned_code',''))); status_text := lower(btrim(coalesce(r->>'status','')));
      if name_text = '' then row_errors := array_append(row_errors,'School/Partner name is required.'); end if;
      if code !~ '^[A-Z0-9]{3}$' then row_errors := array_append(row_errors,'School/Partner code must be three letters or numbers.'); end if;
      if code = any(seen) or exists(select 1 from public.schools_partners where assigned_code=code) then row_errors := array_append(row_errors,'School/Partner code is already in use.'); end if; seen := array_append(seen,code);
      if exists(select 1 from public.schools_partners where lower(name)=lower(name_text)) then row_errors := array_append(row_errors,'School/Partner name is already in use.'); end if;
      if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
      if nullif(btrim(coalesce(r->>'programme_start_date','')),'') is not null then
        if r->>'programme_start_date' !~ '^\d{4}-\d{2}-\d{2}$' then row_errors := array_append(row_errors,'Programme start date must use YYYY-MM-DD.');
        else begin perform (r->>'programme_start_date')::date; exception when others then row_errors := array_append(row_errors,'Programme start date is not a valid calendar date.'); end; end if;
      end if;
      if nullif(btrim(coalesce(r->>'coordinator_email','')),'') is not null and btrim(r->>'coordinator_email') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then row_errors := array_append(row_errors,'Coordinator email must be a valid email address.'); end if;
      year_list := regexp_split_to_array(btrim(coalesce(r->>'academic_years','')), '\s*[,;]\s*');
      if nullif(btrim(coalesce(r->>'academic_years','')),'') is null then row_errors := array_append(row_errors,'Add at least one configured Academic Year in academic_years (comma-separated).');
      else foreach item in array year_list loop if not exists(select 1 from public.academic_years where label=item) then row_errors := array_append(row_errors,'Academic Year '||item||' is not configured.'); end if; end loop; end if;
    elsif p_kind = 'grade-divisions' then
      code := upper(btrim(coalesce(r->>'school_partner_code',''))); v_label := btrim(coalesce(r->>'academic_year','')); division_text := upper(btrim(coalesce(r->>'division',''))); status_text := lower(btrim(coalesce(r->>'status','')));
      if code !~ '^[A-Z0-9]{3}$' then row_errors := array_append(row_errors,'School/Partner code must be three characters.'); end if;
      select id into school_id from public.schools_partners where assigned_code=code;
      if school_id is null then row_errors := array_append(row_errors,'School/Partner code does not match Manage Schools.'); end if;
      select id into year_id from public.academic_years where academic_years.label=v_label;
      if year_id is null then row_errors := array_append(row_errors,'Academic Year is not configured.'); end if;
      if coalesce(r->>'grade','') !~ '^([1-9]|10)$' then row_errors := array_append(row_errors,'Grade must be a number from 1 to 10.'); else grade_n := (r->>'grade')::integer; end if;
      if division_text = '' then row_errors := array_append(row_errors,'Division is required.'); end if;
      key_text := code||'|'||v_label||'|'||coalesce(r->>'grade','')||'|'||division_text;
      if key_text = any(seen) then row_errors := array_append(row_errors,'This School/Partner, Academic Year, Grade and Division combination is duplicated in the file.'); end if; seen := array_append(seen,key_text);
      if school_id is not null and year_id is not null then
        if not exists(select 1 from public.school_partner_academic_years where school_partner_id=school_id and academic_year_id=year_id and status='active') then row_errors := array_append(row_errors,'This School/Partner is not active for the selected Academic Year.'); end if;
        if exists(select 1 from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=division_text) then row_errors := array_append(row_errors,'This grade and division already exists for this School/Partner and Academic Year.'); end if;
      end if;
      if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
    elsif p_kind = 'staff' then
      uid := upper(btrim(coalesce(r->>'staff_uid',''))); name_text := btrim(coalesce(r->>'staff_name','')); email := lower(btrim(coalesce(r->>'work_email',''))); role_text := lower(replace(replace(btrim(coalesce(r->>'role','')),' ','_'),'-','_')); status_text := lower(btrim(coalesce(r->>'status','')));
      if uid = '' then row_errors := array_append(row_errors,'Staff UID is required.'); end if;
      if name_text = '' then row_errors := array_append(row_errors,'Staff name is required.'); end if;
      if email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then row_errors := array_append(row_errors,'Work email must be a valid email address.'); end if;
      if role_text not in ('facilitator','associate_programme_lead','programme_lead','admin','director','co_director') then row_errors := array_append(row_errors,'Role must be Facilitator, Associate Programme Lead, Programme Lead, Admin, Director or Co-Director.'); end if;
      if status_text not in ('active','inactive') then row_errors := array_append(row_errors,'Status must be Active or Inactive.'); end if;
      key_text := uid||'|'||email;
      if exists(select 1 from public.staff where staff_uid=uid or lower(work_email)=email) or exists(select 1 from unnest(seen) prior where split_part(prior,'|',1)=uid or split_part(prior,'|',2)=email) then row_errors := array_append(row_errors,'Staff UID or work email already exists in the database or this file.'); end if; seen := array_append(seen,key_text);
      if nullif(btrim(coalesce(r->>'assigned_school_partner_codes','')),'') is not null then
        foreach item in array regexp_split_to_array(upper(btrim(r->>'assigned_school_partner_codes')), '\s*[,;]\s*') loop if not exists(select 1 from public.schools_partners where assigned_code=item and status='active') then row_errors := array_append(row_errors,'No active School/Partner matches assignment code '||item||'.'); end if; end loop;
      end if;
      if nullif(btrim(coalesce(r->>'assigned_group_names','')),'') is not null then
        if nullif(btrim(coalesce(r->>'assigned_school_partner_codes','')),'') is null then row_errors := array_append(row_errors,'School/Partner codes are required when assigning groups.');
        else foreach item in array regexp_split_to_array(upper(btrim(r->>'assigned_group_names')), '\s*[,;]\s*') loop
          if not exists(select 1 from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id join public.schools_partners sp on sp.id=sgd.school_partner_id where upper(g.group_name)=item and g.status='active' and sgd.status='active' and sp.assigned_code=any(regexp_split_to_array(upper(btrim(r->>'assigned_school_partner_codes')), '\s*[,;]\s*'))) then row_errors := array_append(row_errors,'No active assigned group matches '||item||'.'); end if;
        end loop; end if;
      end if;
    elsif p_kind = 'enrolments' then
      uid := upper(btrim(coalesce(r->>'student_uid',''))); code := upper(btrim(coalesce(r->>'school_partner_code',''))); v_label := btrim(coalesce(r->>'academic_year','')); status_text := lower(replace(replace(btrim(coalesce(r->>'enrolment_status','')),' ','_'),'-','_'));
      if not exists(select 1 from public.students where student_uid=uid) then row_errors := array_append(row_errors,'Student UID does not match an existing student.'); end if;
      select id into school_id from public.schools_partners where assigned_code=code;
      if school_id is null then row_errors := array_append(row_errors,'School/Partner code does not match Manage Schools.'); end if;
      select id into year_id from public.academic_years where academic_years.label=v_label;
      if year_id is null then row_errors := array_append(row_errors,'Academic Year is not configured.'); end if;
      if status_text='passed_out' then status_text := 'pass_out'; end if;
      if status_text not in ('active','dropout','pass_out') then row_errors := array_append(row_errors,'Enrolment status must be Active, Dropout or Pass out.'); end if;
      if school_id is not null and year_id is not null then
        select g.id into academic_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and upper(g.group_name)=upper(btrim(coalesce(r->>'academic_group_name','')));
        if academic_group_id is null then row_errors := array_append(row_errors,'Academic Group does not match this School/Partner and Academic Year.'); end if;
        select g.id into programme_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and upper(g.group_name)=upper(btrim(coalesce(r->>'programme_group_name','')));
        if programme_group_id is null then row_errors := array_append(row_errors,'Programme Group does not match this School/Partner and Academic Year.'); end if;
        if exists(select 1 from public.students st join public.student_enrolments se on se.student_id=st.id where st.student_uid=uid and se.academic_year_id=year_id) then row_errors := array_append(row_errors,'This student already has an enrolment in this Academic Year.'); end if;
        if not exists(select 1 from public.school_partner_academic_years where school_partner_id=school_id and academic_year_id=year_id and status='active') then row_errors := array_append(row_errors,'This School/Partner is not active for the selected Academic Year.'); end if;
      end if;
      key_text := uid||'|'||v_label;
      if key_text = any(seen) then row_errors := array_append(row_errors,'This student and Academic Year combination is duplicated in this file.'); end if; seen := array_append(seen,key_text);
    end if;
    if coalesce(array_length(row_errors,1),0)>0 then errors := errors||jsonb_build_array(jsonb_build_object('row',n+1,'errors',to_jsonb(row_errors))); end if;
  end loop;
  return jsonb_build_object('valid',jsonb_array_length(errors)=0,'summary',jsonb_build_object('total_rows',n,'valid_rows',n-jsonb_array_length(errors),'error_rows',jsonb_array_length(errors)),'errors',errors);
end $$;

create or replace function public.import_directory_csv_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  validation jsonb; r jsonb; imported integer := 0; school_id uuid; year_id uuid; group_id uuid; staff_id uuid; educator_id uuid; role_text text; status_text text; v_group_name text; item text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then raise exception 'Only programme directory managers can import these records'; end if;
  validation := public.validate_directory_csv_import(p_kind,p_rows);
  if not coalesce((validation->>'valid')::boolean,false) then raise exception 'Directory import validation failed' using detail=validation::text; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    if p_kind='academic-years' then
      insert into public.academic_years(label,start_date,term_1_start,term_2_start,end_date,status)
      values(btrim(r->>'academic_year'),(r->>'start_date')::date,(r->>'term_1_start')::date,nullif(r->>'term_2_start','')::date,nullif(r->>'end_date','')::date,lower(r->>'status')::public.record_status) returning id into year_id;
      insert into public.academic_year_plans(academic_year_id,sessions_per_group_annual,classroom_conversations_per_group_monthly,one_to_one_conversations_per_student_term,educator_engagements_per_school_monthly,caregiver_engagements_per_group_monthly)
      values(year_id,coalesce(nullif(r->>'sessions_per_group_annual','')::smallint,40),coalesce(nullif(r->>'classroom_conversations_per_group_monthly','')::smallint,1),coalesce(nullif(r->>'one_to_one_conversations_per_student_term','')::smallint,1),coalesce(nullif(r->>'educator_engagements_per_school_monthly','')::smallint,1),coalesce(nullif(r->>'caregiver_engagements_per_group_monthly','')::smallint,1));
    elsif p_kind='schools' then
      insert into public.schools_partners(name,assigned_code,address,map_location,programme_start_date,sel_transformation_phase,coordinator_name,coordinator_email,coordinator_phone,status)
      values(btrim(r->>'school_partner_name'),upper(btrim(r->>'assigned_code')),nullif(btrim(r->>'address'),''),nullif(btrim(r->>'map_location'),''),nullif(r->>'programme_start_date','')::date,nullif(btrim(r->>'sel_transformation_phase'),''),nullif(btrim(r->>'coordinator_name'),''),nullif(lower(btrim(r->>'coordinator_email')),''),nullif(btrim(r->>'coordinator_phone'),''),lower(r->>'status')::public.record_status) returning id into school_id;
      foreach item in array regexp_split_to_array(btrim(r->>'academic_years'), '\s*[,;]\s*') loop
        select id into year_id from public.academic_years where label=item;
        insert into public.school_partner_academic_years(school_partner_id,academic_year_id,status) values(school_id,year_id,'active');
      end loop;
    elsif p_kind='grade-divisions' then
      select id into school_id from public.schools_partners where assigned_code=upper(btrim(r->>'school_partner_code'));
      select id into year_id from public.academic_years where label=btrim(r->>'academic_year');
      insert into public.school_grade_divisions(school_partner_id,academic_year_id,grade,division,status) values(school_id,year_id,(r->>'grade')::smallint,upper(btrim(r->>'division')),lower(r->>'status')::public.record_status);
    elsif p_kind='staff' then
      role_text := lower(replace(replace(btrim(r->>'role'),' ','_'),'-','_'));
      insert into public.staff(staff_uid,name,work_email,role,status) values(upper(btrim(r->>'staff_uid')),btrim(r->>'staff_name'),lower(btrim(r->>'work_email')),role_text::public.user_role,lower(r->>'status')::public.record_status) returning id into staff_id;
      if nullif(btrim(coalesce(r->>'assigned_school_partner_codes','')),'') is not null then
        foreach item in array regexp_split_to_array(upper(btrim(r->>'assigned_school_partner_codes')), '\s*[,;]\s*') loop
          select id into school_id from public.schools_partners where assigned_code=item;
          insert into public.staff_school_partner_assignments(staff_id,school_partner_id) values(staff_id,school_id) on conflict do nothing;
        end loop;
      end if;
      if nullif(btrim(coalesce(r->>'assigned_group_names','')),'') is not null then
        foreach v_group_name in array regexp_split_to_array(upper(btrim(r->>'assigned_group_names')), '\s*[,;]\s*') loop
          for group_id in select g.id from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id join public.schools_partners sp on sp.id=sgd.school_partner_id where upper(g.group_name)=v_group_name and g.status='active' and sgd.status='active' and sp.assigned_code=any(regexp_split_to_array(upper(btrim(r->>'assigned_school_partner_codes')), '\s*[,;]\s*')) loop
            insert into public.staff_group_assignments(staff_id,group_id) values(staff_id,group_id) on conflict do nothing;
          end loop;
        end loop;
      end if;
    elsif p_kind='enrolments' then
      select id into school_id from public.schools_partners where assigned_code=upper(btrim(r->>'school_partner_code'));
      select id into year_id from public.academic_years where label=btrim(r->>'academic_year');
      select g.id into group_id from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and upper(g.group_name)=upper(btrim(r->>'academic_group_name'));
      select g.id into educator_id from public.groups g join public.school_grade_divisions sgd on sgd.id=g.school_grade_division_id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and upper(g.group_name)=upper(btrim(r->>'programme_group_name'));
      insert into public.student_enrolments(student_id,group_id,programme_group_id,academic_year_id,status)
      select st.id,group_id,educator_id,year_id,case lower(replace(replace(btrim(r->>'enrolment_status'),' ','_'),'-','_')) when 'passed_out' then 'pass_out'::public.student_status else lower(replace(replace(btrim(r->>'enrolment_status'),' ','_'),'-','_'))::public.student_status end from public.students st where st.student_uid=upper(btrim(r->>'student_uid'));
    end if;
    imported := imported+1;
  end loop;
  insert into public.audit_log(actor_user_id,action,entity_type,after_data) values(auth.uid(),'bulk_import',p_kind,jsonb_build_object('imported_rows',imported));
  return jsonb_build_object('imported_rows',imported);
end $$;

-- Current Groups template differs from the earlier name-based template.
create or replace function public.validate_groups_template_csv_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; n integer:=0; errors jsonb:='[]'::jsonb; row_errors text[]; code text; v_label text; v_group_name text; division_text text; school_id uuid; year_id uuid; staff_id uuid; grade_n integer; key_text text; seen text[]:='{}'; item text; start_time time; end_time time;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then raise exception 'Only programme directory managers can import groups'; end if;
  if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0 then raise exception 'The CSV contains no group rows'; end if;
  if jsonb_array_length(p_rows)>2000 then raise exception 'Import no more than 2,000 groups at a time'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    n:=n+1; row_errors:=array[]::text[]; grade_n:=null; code:=upper(btrim(coalesce(r->>'school_partner_code',''))); v_label:=btrim(coalesce(r->>'academic_year','')); v_group_name:=upper(regexp_replace(btrim(coalesce(r->>'group_name','')),'\s+','','g')); division_text:=upper(btrim(coalesce(r->>'division','')));
    start_time:=null; end_time:=null; school_id:=null; year_id:=null;
    if nullif(btrim(coalesce(r->>'group_reference','')),'') is null then row_errors:=array_append(row_errors,'Group reference is required.'); end if;
    if code !~ '^[A-Z0-9]{3}$' then row_errors:=array_append(row_errors,'School/Partner code must be three characters.'); end if;
    select id into school_id from public.schools_partners where assigned_code=code;
    if school_id is null then row_errors:=array_append(row_errors,'School/Partner code does not match Manage Schools.'); end if;
    select id into year_id from public.academic_years where academic_years.label=v_label;
    if year_id is null then row_errors:=array_append(row_errors,'Academic Year is not configured.'); end if;
    if v_group_name !~ '^(0?[1-9]|10)-[A-Z][0-9]$' then row_errors:=array_append(row_errors,'Group name must use grade-division format, such as 01-A0.'); else grade_n:=split_part(v_group_name,'-',1)::integer; division_text:=split_part(v_group_name,'-',2); end if;
    if code||'|'||v_label||'|'||v_group_name=any(seen) then row_errors:=array_append(row_errors,'This School/Partner, Academic Year and Group combination is duplicated in this file.'); end if; seen:=array_append(seen,code||'|'||v_label||'|'||v_group_name);
    if school_id is not null and year_id is not null then
      if not exists(select 1 from public.school_partner_academic_years where school_partner_id=school_id and academic_year_id=year_id and status='active') then row_errors:=array_append(row_errors,'This School/Partner is not active for the selected Academic Year.'); end if;
      if not exists(select 1 from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=division_text) then row_errors:=array_append(row_errors,'Create this grade and division in Grade–division structures before importing its Group.'); end if;
      if exists(select 1 from public.school_grade_divisions sgd join public.groups g on g.school_grade_division_id=sgd.id where sgd.school_partner_id=school_id and sgd.academic_year_id=year_id and sgd.grade=grade_n and upper(sgd.division)=division_text) then row_errors:=array_append(row_errors,'This Group already exists for this School/Partner and Academic Year.'); end if;
      foreach item in array array['staff_manager_email','facilitator_email'] loop
        if nullif(lower(btrim(coalesce(r->>item,''))),'') is not null and not exists(select 1 from public.staff where lower(work_email)=lower(btrim(r->>item)) and status='active') then row_errors:=array_append(row_errors,item||' does not match an active staff record.'); end if;
      end loop;
    end if;
    if lower(coalesce(r->>'status','')) not in ('active','inactive') then row_errors:=array_append(row_errors,'Status must be Active or Inactive.'); end if;
    begin if nullif(r->>'session_start_time','') is not null then start_time:=(r->>'session_start_time')::time; end if; if nullif(r->>'session_end_time','') is not null then end_time:=(r->>'session_end_time')::time; end if; exception when others then row_errors:=array_append(row_errors,'Session times must use 24-hour HH:MM format.'); end;
    if start_time is not null and (start_time<time '07:00' or start_time>time '19:00') then row_errors:=array_append(row_errors,'Session start time must be between 07:00 and 19:00.'); end if;
    if end_time is not null and (end_time<time '07:00' or end_time>time '19:00') then row_errors:=array_append(row_errors,'Session end time must be between 07:00 and 19:00.'); end if;
    if start_time is not null and end_time is not null and end_time<=start_time then row_errors:=array_append(row_errors,'Session end time must be after its start time.'); end if;
    if cardinality(row_errors)>0 then errors:=errors||jsonb_build_array(jsonb_build_object('row',n+1,'errors',to_jsonb(row_errors))); end if;
  end loop;
  return jsonb_build_object('valid',jsonb_array_length(errors)=0,'summary',jsonb_build_object('total_rows',n,'valid_rows',n-jsonb_array_length(errors),'error_rows',jsonb_array_length(errors)),'errors',errors);
end $$;

create or replace function public.import_groups_template_csv_import(p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare validation jsonb; r jsonb; imported integer:=0; school_id uuid; year_id uuid; structure_id uuid; manager_id uuid; facilitator_id uuid; grade_n integer; v_group_name text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then raise exception 'Only programme directory managers can import groups'; end if;
  validation:=public.validate_groups_template_csv_import(p_rows);
  if not coalesce((validation->>'valid')::boolean,false) then raise exception 'Group import validation failed' using detail=validation::text; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    select id into school_id from public.schools_partners where assigned_code=upper(btrim(r->>'school_partner_code'));
    select id into year_id from public.academic_years where label=btrim(r->>'academic_year');
    v_group_name:=upper(regexp_replace(btrim(r->>'group_name'),'\s+','','g')); grade_n:=split_part(v_group_name,'-',1)::integer;
    select id into structure_id from public.school_grade_divisions where school_partner_id=school_id and academic_year_id=year_id and grade=grade_n and upper(division)=split_part(v_group_name,'-',2);
    if structure_id is null then raise exception 'Grade–division structure must exist before group import.'; end if;
    select id into manager_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'staff_manager_email'),''));
    select id into facilitator_id from public.staff where lower(work_email)=lower(nullif(btrim(r->>'facilitator_email'),''));
    insert into public.groups(school_grade_division_id,group_name,status,staff_manager_id,facilitator_id,session_day,session_start_time,session_end_time)
    values(structure_id,lpad(grade_n::text,2,'0')||'-'||split_part(v_group_name,'-',2),lower(r->>'status')::public.record_status,manager_id,facilitator_id,nullif(btrim(r->>'session_day'),''),nullif(r->>'session_start_time','')::time,nullif(r->>'session_end_time','')::time);
    imported:=imported+1;
  end loop;
  insert into public.audit_log(actor_user_id,action,entity_type,after_data) values(auth.uid(),'bulk_import','groups',jsonb_build_object('imported_rows',imported));
  return jsonb_build_object('imported_rows',imported);
end $$;

revoke all on function public.validate_directory_csv_import(text,jsonb) from public,anon;
revoke all on function public.import_directory_csv_import(text,jsonb) from public,anon;
revoke all on function public.validate_groups_template_csv_import(jsonb) from public,anon;
revoke all on function public.import_groups_template_csv_import(jsonb) from public,anon;
grant execute on function public.validate_directory_csv_import(text,jsonb) to authenticated;
grant execute on function public.import_directory_csv_import(text,jsonb) to authenticated;
grant execute on function public.validate_groups_template_csv_import(jsonb) to authenticated;
grant execute on function public.import_groups_template_csv_import(jsonb) to authenticated;
