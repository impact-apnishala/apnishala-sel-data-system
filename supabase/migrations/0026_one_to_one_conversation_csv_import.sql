-- Admin-only CSV validation and import for one-to-one conversations.
-- A repeated import of the same learner and term updates the existing record.

create or replace function public.validate_one_to_one_conversations_csv_import(p_rows jsonb)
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
  v_student_uid text;
  v_year_label text;
  v_term text;
  v_date_text text;
  v_notes text;
  v_student_id uuid;
  v_year_id uuid;
  v_enrolment_id uuid;
  v_seen_keys text[] := '{}';
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import one-to-one conversations';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The CSV contains no one-to-one conversation rows';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import no more than 5,000 one-to-one conversations at a time';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    v_student_uid := upper(btrim(coalesce(v_row->>'student_uid', '')));
    v_year_label := btrim(coalesce(v_row->>'academic_year', ''));
    v_term := lower(replace(btrim(coalesce(v_row->>'term', '')), ' ', '_'));
    v_date_text := nullif(btrim(coalesce(v_row->>'conversation_date', '')), '');
    v_notes := btrim(coalesce(v_row->>'conversation_notes', ''));
    v_student_id := null;
    v_year_id := null;
    v_enrolment_id := null;

    if v_student_uid = '' then v_row_errors := array_append(v_row_errors, 'Student UID is required.'); end if;
    if v_year_label !~ '^[0-9]{4}-[0-9]{2}$' then v_row_errors := array_append(v_row_errors, 'Academic year must use YYYY-YY format.'); end if;
    if v_term not in ('term_1', 'term_2') then v_row_errors := array_append(v_row_errors, 'Term must be Term 1 or Term 2.'); end if;
    if v_date_text is null then
      v_row_errors := array_append(v_row_errors, 'Conversation date is required.');
    else
      begin perform v_date_text::date; exception when others then v_row_errors := array_append(v_row_errors, 'Conversation date must use YYYY-MM-DD.'); end;
    end if;
    if v_notes = '' then v_row_errors := array_append(v_row_errors, 'Conversation notes are required.'); end if;

    if (v_student_uid || '|' || v_year_label || '|' || v_term) = any(v_seen_keys) then
      v_row_errors := array_append(v_row_errors, 'This student has more than one conversation row for the same academic year and term.');
    end if;
    v_seen_keys := array_append(v_seen_keys, v_student_uid || '|' || v_year_label || '|' || v_term);

    select id into v_student_id from public.students where student_uid = v_student_uid;
    if v_student_id is null then v_row_errors := array_append(v_row_errors, 'Student UID does not match a student in the database.'); end if;
    select id into v_year_id from public.academic_years where label = v_year_label;
    if v_year_id is null then v_row_errors := array_append(v_row_errors, 'Academic year is not configured.'); end if;
    if v_student_id is not null and v_year_id is not null then
      select id into v_enrolment_id
      from public.student_enrolments
      where student_id = v_student_id and academic_year_id = v_year_id
      limit 1;
      if v_enrolment_id is null then
        v_row_errors := array_append(v_row_errors, 'Student does not have an enrolment in the selected academic year.');
      end if;
    end if;

    if cardinality(v_row_errors) > 0 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object(
        'row', v_row_number + 1,
        'student_uid', v_student_uid,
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

create or replace function public.import_one_to_one_conversations_csv_import(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_row jsonb;
  v_student_id uuid;
  v_year_id uuid;
  v_enrolment_id uuid;
  v_imported integer := 0;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import one-to-one conversations';
  end if;
  v_validation := public.validate_one_to_one_conversations_csv_import(p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'One-to-one conversation import validation failed' using detail = v_validation::text;
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    select id into v_student_id from public.students where student_uid = upper(btrim(v_row->>'student_uid'));
    select id into v_year_id from public.academic_years where label = btrim(v_row->>'academic_year');
    select id into v_enrolment_id from public.student_enrolments where student_id = v_student_id and academic_year_id = v_year_id limit 1;

    insert into public.one_to_one_conversations (
      student_enrolment_id, term, conversation_date, conversation_notes, evidence_link
    ) values (
      v_enrolment_id,
      lower(replace(btrim(v_row->>'term'), ' ', '_')),
      btrim(v_row->>'conversation_date')::date,
      btrim(v_row->>'conversation_notes'),
      nullif(btrim(coalesce(v_row->>'evidence_link', '')), '')
    ) on conflict (student_enrolment_id, term) do update set
      conversation_date = excluded.conversation_date,
      conversation_notes = excluded.conversation_notes,
      evidence_link = excluded.evidence_link,
      updated_at = now();
    v_imported := v_imported + 1;
  end loop;

  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'import', 'one_to_one_conversations', jsonb_build_object('imported_rows', v_imported));
  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke execute on function public.validate_one_to_one_conversations_csv_import(jsonb) from public, anon;
revoke execute on function public.import_one_to_one_conversations_csv_import(jsonb) from public, anon;
grant execute on function public.validate_one_to_one_conversations_csv_import(jsonb) to authenticated;
grant execute on function public.import_one_to_one_conversations_csv_import(jsonb) to authenticated;
