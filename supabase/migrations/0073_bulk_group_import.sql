-- Bulk-create year-specific grade/division groups from a validated CSV.
-- The importer is all-or-nothing and restricted to programme directory managers.

create or replace function public.validate_group_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_number integer := 0;
  v_error_rows jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_school_name text;
  v_year_label text;
  v_group_name text;
  v_grade integer;
  v_division text;
  v_school_id uuid;
  v_year_id uuid;
  v_seen_keys text[] := '{}';
  v_key text;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then
    raise exception 'Only programme directory managers can import groups';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The CSV must contain at least one group row';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'Import no more than 1,000 groups at a time';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_number := v_number + 1;
    v_row_errors := array[]::text[];
    v_school_name := btrim(coalesce(v_row->>'school_partner', ''));
    v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_group_name := upper(regexp_replace(btrim(coalesce(v_row->>'group_name', '')), '\s+', '', 'g'));
    v_school_id := null;
    v_year_id := null;

    if v_school_name = '' then
      v_row_errors := array_append(v_row_errors, 'School/Partner is required.');
    else
      select sp.id into v_school_id
      from public.schools_partners sp
      where lower(btrim(sp.name)) = lower(v_school_name)
      order by sp.id
      limit 1;
      if v_school_id is null then
        v_row_errors := array_append(v_row_errors, 'School/Partner does not match a record in Manage Schools.');
      elsif (select count(*) from public.schools_partners sp where lower(btrim(sp.name)) = lower(v_school_name)) > 1 then
        v_row_errors := array_append(v_row_errors, 'School/Partner name is ambiguous; use a unique school name.');
      end if;
    end if;

    if v_year_label = '' then
      v_row_errors := array_append(v_row_errors, 'Academic year is required.');
    else
      select ay.id into v_year_id from public.academic_years ay where ay.label = v_year_label;
      if v_year_id is null then
        v_row_errors := array_append(v_row_errors, 'Academic year is not configured in Manage Academic Years.');
      end if;
    end if;

    if v_group_name !~ '^(0?[1-9]|10)-[A-Z][0-9]$' then
      v_row_errors := array_append(v_row_errors, 'Group name must use grade-division format, such as 01-A0 or 10-B1.');
    else
      v_grade := split_part(v_group_name, '-', 1)::integer;
      v_division := split_part(v_group_name, '-', 2);
    end if;

    if v_school_id is not null and v_year_id is not null then
      if not exists (
        select 1 from public.school_partner_academic_years spay
        where spay.school_partner_id = v_school_id
          and spay.academic_year_id = v_year_id
          and spay.status = 'active'
      ) then
        v_row_errors := array_append(v_row_errors, 'This School/Partner is not active for the selected academic year. Add that year in Manage Schools first.');
      end if;
      if v_group_name ~ '^(0?[1-9]|10)-[A-Z][0-9]$' then
        v_key := v_school_id::text || ':' || v_year_id::text || ':' || v_grade::text || ':' || v_division;
        if v_key = any(v_seen_keys) then
          v_row_errors := array_append(v_row_errors, 'This School/Partner, Academic Year and Group combination appears more than once in the CSV.');
        end if;
        v_seen_keys := array_append(v_seen_keys, v_key);
        if exists (
          select 1 from public.school_grade_divisions sgd
          join public.groups g on g.school_grade_division_id = sgd.id
          where sgd.school_partner_id = v_school_id
            and sgd.academic_year_id = v_year_id
            and sgd.grade = v_grade
            and upper(sgd.division) = v_division
        ) then
          v_row_errors := array_append(v_row_errors, 'This grade-group already exists for this School/Partner and Academic Year.');
        end if;
      end if;
    end if;

    if coalesce(array_length(v_row_errors, 1), 0) > 0 then
      v_error_rows := v_error_rows || jsonb_build_array(jsonb_build_object(
        'row', v_number + 1,
        'school_partner', v_school_name,
        'academic_year', v_year_label,
        'group_name', v_group_name,
        'errors', to_jsonb(v_row_errors)
      ));
    end if;
  end loop;

  return jsonb_build_object(
    'valid', jsonb_array_length(v_error_rows) = 0,
    'summary', jsonb_build_object(
      'total_rows', v_number,
      'valid_rows', v_number - jsonb_array_length(v_error_rows),
      'error_rows', jsonb_array_length(v_error_rows)
    ),
    'errors', v_error_rows
  );
end;
$$;

create or replace function public.import_group_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_row jsonb;
  v_school_id uuid;
  v_year_id uuid;
  v_structure_id uuid;
  v_grade integer;
  v_division text;
  v_group_name text;
  v_imported integer := 0;
begin
  if auth.uid() is null or not public.can_manage_programme_directory() then
    raise exception 'Only programme directory managers can import groups';
  end if;
  v_validation := public.validate_group_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'Group import validation failed' using detail = v_validation::text;
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    select sp.id into v_school_id from public.schools_partners sp
    where lower(btrim(sp.name)) = lower(btrim(v_row->>'school_partner'));
    select ay.id into v_year_id from public.academic_years ay
    where ay.label = btrim(v_row->>'academic_year');
    v_group_name := upper(regexp_replace(btrim(v_row->>'group_name'), '\s+', '', 'g'));
    v_grade := split_part(v_group_name, '-', 1)::integer;
    v_division := split_part(v_group_name, '-', 2);

    insert into public.school_grade_divisions (school_partner_id, academic_year_id, grade, division, status)
    values (v_school_id, v_year_id, v_grade, v_division, 'active')
    on conflict (school_partner_id, academic_year_id, grade, division)
    do update set status = 'active'
    returning id into v_structure_id;

    insert into public.groups (school_grade_division_id, group_name, status)
    values (v_structure_id, lpad(v_grade::text, 2, '0') || '-' || v_division, 'active');
    v_imported := v_imported + 1;
  end loop;

  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'bulk_import', 'groups', jsonb_build_object('imported_rows', v_imported));

  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke execute on function public.validate_group_csv_import(jsonb) from public, anon;
revoke execute on function public.import_group_csv_import(jsonb) from public, anon;
grant execute on function public.validate_group_csv_import(jsonb) to authenticated;
grant execute on function public.import_group_csv_import(jsonb) to authenticated;
