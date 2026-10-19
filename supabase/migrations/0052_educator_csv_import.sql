-- Admin-only educator CSV import. All validation is completed before any
-- educator or educator-group link is written, so a file is saved as a unit.

create or replace function public.validate_educator_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_row_number integer := 0;
  v_errors jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_uid text;
  v_name text;
  v_phone text;
  v_email text;
  v_designation text;
  v_school_code text;
  v_group_names text;
  v_status text;
  v_school_id uuid;
  v_year_id uuid;
  v_group_name text;
  v_seen_uids text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import educators';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The CSV contains no educator rows';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'Import no more than 1,000 educators at a time';
  end if;

  select id into v_year_id
  from public.academic_years
  where status = 'active'
  order by start_date desc nulls last, label desc
  limit 1;

  if v_year_id is null then
    raise exception 'No active academic year is configured';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    v_uid := upper(btrim(coalesce(v_row->>'educator_uid', '')));
    v_name := btrim(coalesce(v_row->>'educator_name', ''));
    v_phone := nullif(btrim(coalesce(v_row->>'phone', '')), '');
    v_email := lower(nullif(btrim(coalesce(v_row->>'email', '')), ''));
    v_designation := nullif(btrim(coalesce(v_row->>'designation', '')), '');
    v_school_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_group_names := upper(regexp_replace(btrim(coalesce(v_row->>'group_names', '')), '\s*[,;]\s*', ',', 'g'));
    v_status := lower(btrim(coalesce(v_row->>'status', '')));
    v_school_id := null;

    if v_uid !~ '^EDU-[0-9]{4,}$' then
      v_row_errors := array_append(v_row_errors, 'Educator UID must use EDU-0001 format.');
    end if;
    if v_name = '' then
      v_row_errors := array_append(v_row_errors, 'Educator name is required.');
    end if;
    if v_school_code !~ '^[A-Z0-9]{3}$' then
      v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.');
    end if;
    if v_status not in ('active', 'inactive') then
      v_row_errors := array_append(v_row_errors, 'Status must be Active or Inactive.');
    end if;
    if v_email is not null and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      v_row_errors := array_append(v_row_errors, 'Email must be a valid email address.');
    end if;

    select id into v_school_id
    from public.schools_partners
    where assigned_code = v_school_code and status = 'active';
    if v_school_id is null then
      v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.');
    end if;

    if v_group_names <> '' and v_school_id is not null then
      foreach v_group_name in array regexp_split_to_array(v_group_names, ',') loop
        if v_group_name = '' then
          v_row_errors := array_append(v_row_errors, 'Group names must be separated by commas.');
        elsif not exists (
          select 1
          from public.groups g
          join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
          where g.group_name = v_group_name
            and g.status = 'active'
            and sgd.school_partner_id = v_school_id
            and sgd.academic_year_id = v_year_id
        ) then
          v_row_errors := array_append(v_row_errors, 'No active Group named ' || v_group_name || ' matches this School/Partner and current Academic Year.');
        end if;
      end loop;
    end if;

    if v_uid = any(v_seen_uids) then
      v_row_errors := array_append(v_row_errors, 'Educator UID appears more than once in this file.');
    end if;
    v_seen_uids := array_append(v_seen_uids, v_uid);
    if exists (select 1 from public.educators where educator_uid = v_uid) then
      v_row_errors := array_append(v_row_errors, 'Educator UID already exists in the database.');
    end if;

    if cardinality(v_row_errors) > 0 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1,
        'educator_uid', v_uid,
        'educator_name', v_name,
        'errors', to_jsonb(v_row_errors)
      ));
    end if;
  end loop;

  return jsonb_build_object(
    'valid', jsonb_array_length(v_errors) = 0,
    'summary', jsonb_build_object(
      'total_rows', v_row_number,
      'valid_rows', v_row_number - jsonb_array_length(v_errors),
      'error_rows', jsonb_array_length(v_errors)
    ),
    'errors', v_errors
  );
end;
$$;

create or replace function public.import_educator_csv_import(p_rows jsonb)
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
  v_educator_id uuid;
  v_group_id uuid;
  v_group_name text;
  v_group_names text;
  v_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import educators';
  end if;

  v_validation := public.validate_educator_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'Educator import validation failed' using detail = v_validation::text;
  end if;

  select id into v_year_id
  from public.academic_years
  where status = 'active'
  order by start_date desc nulls last, label desc
  limit 1;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    select id into v_school_id
    from public.schools_partners
    where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';

    insert into public.educators (
      educator_uid, name, phone, email, designation, school_partner_id, status
    ) values (
      upper(btrim(v_row->>'educator_uid')),
      btrim(v_row->>'educator_name'),
      nullif(btrim(coalesce(v_row->>'phone', '')), ''),
      nullif(lower(btrim(coalesce(v_row->>'email', ''))), ''),
      nullif(btrim(coalesce(v_row->>'designation', '')), ''),
      v_school_id,
      lower(btrim(v_row->>'status'))::public.record_status
    ) returning id into v_educator_id;

    v_group_names := upper(regexp_replace(btrim(coalesce(v_row->>'group_names', '')), '\s*[,;]\s*', ',', 'g'));
    if v_group_names <> '' then
      foreach v_group_name in array regexp_split_to_array(v_group_names, ',') loop
        select g.id into v_group_id
        from public.groups g
        join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
        where g.group_name = v_group_name
          and g.status = 'active'
          and sgd.school_partner_id = v_school_id
          and sgd.academic_year_id = v_year_id
        limit 1;
        insert into public.educator_groups (educator_id, group_id)
        values (v_educator_id, v_group_id);
      end loop;
    end if;
    v_imported := v_imported + 1;
  end loop;

  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'import', 'educators', jsonb_build_object('imported_rows', v_imported));

  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke all on function public.validate_educator_csv_import(jsonb) from public, anon;
revoke all on function public.import_educator_csv_import(jsonb) from public, anon;
grant execute on function public.validate_educator_csv_import(jsonb) to authenticated;
grant execute on function public.import_educator_csv_import(jsonb) to authenticated;
