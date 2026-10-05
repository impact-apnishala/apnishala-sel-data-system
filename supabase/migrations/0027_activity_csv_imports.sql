-- Admin-only CSV validation and import for classroom conversations, engagements,
-- and co-facilitation. All validation completes before an import writes any records.

create or replace function public.validate_activity_csv_import(
  p_kind text,
  p_rows jsonb
)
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
  v_school_code text;
  v_group_name text;
  v_date_text text;
  v_notes text;
  v_session_uid text;
  v_educator_email text;
  v_facilitator_emails text[];
  v_participants text;
  v_engagement_type text;
  v_mode text;
  v_topic text;
  v_school_id uuid;
  v_group_id uuid;
  v_session_id uuid;
  v_educator_id uuid;
  v_facilitator_id uuid;
  v_email text;
  v_seen_keys text[] := '{}';
  v_key text;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import activity records';
  end if;
  if p_kind not in ('classroom_conversations', 'educator_engagements', 'caregiver_engagements', 'cofacilitation') then
    raise exception 'Unsupported activity import type';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The CSV contains no activity rows';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import no more than 5,000 activity rows at a time';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    v_school_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_group_name := upper(btrim(coalesce(v_row->>'group_name', '')));
    v_date_text := nullif(btrim(coalesce(v_row->>'conversation_date', v_row->>'engagement_date')), '');
    v_notes := btrim(coalesce(v_row->>'conversation_notes', ''));
    v_session_uid := upper(btrim(coalesce(v_row->>'session_uid', '')));
    v_educator_email := lower(nullif(btrim(coalesce(v_row->>'educator_email', '')), ''));
    v_facilitator_emails := array_remove(regexp_split_to_array(lower(btrim(coalesce(v_row->>'facilitator_emails', v_row->>'facilitator_email', ''))), '\s*[,;]\s*'), '');
    v_participants := nullif(btrim(coalesce(v_row->>'total_participants', '')), '');
    v_engagement_type := lower(replace(replace(btrim(coalesce(v_row->>'engagement_type', '')), '-', '_'), ' ', '_'));
    if v_engagement_type = '1_on_1' then v_engagement_type := 'one_to_one'; end if;
    v_mode := lower(replace(replace(btrim(coalesce(v_row->>'mode_of_engagement', '')), '-', '_'), ' ', '_'));
    v_topic := nullif(btrim(coalesce(v_row->>'topic', '')), '');
    v_school_id := null; v_group_id := null; v_session_id := null; v_educator_id := null;

    if p_kind = 'classroom_conversations' then
      if v_school_code !~ '^[A-Z0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.'); end if;
      if v_group_name = '' then v_row_errors := array_append(v_row_errors, 'Group name is required.'); end if;
      if v_notes = '' then v_row_errors := array_append(v_row_errors, 'Conversation notes are required.'); end if;
      if v_date_text is null then v_row_errors := array_append(v_row_errors, 'Conversation date is required.'); else begin perform v_date_text::date; exception when others then v_row_errors := array_append(v_row_errors, 'Conversation date must use YYYY-MM-DD.'); end; end if;
      select id into v_school_id from public.schools_partners where assigned_code = v_school_code and status = 'active';
      if v_school_id is null then v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.'); end if;
      if v_school_id is not null then
        select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where sgd.school_partner_id = v_school_id and upper(g.group_name) = v_group_name and g.status = 'active' limit 1;
        if v_group_id is null then v_row_errors := array_append(v_row_errors, 'No active Group matches this School/Partner.'); end if;
      end if;
      v_key := coalesce(v_group_id::text, v_school_code || ':' || v_group_name) || '|' || coalesce(v_date_text, '');
      if v_key = any(v_seen_keys) then v_row_errors := array_append(v_row_errors, 'This Group has more than one classroom conversation for the same date.'); end if;
      v_seen_keys := array_append(v_seen_keys, v_key);
    elsif p_kind in ('educator_engagements', 'caregiver_engagements') then
      if v_school_code !~ '^[A-Z0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.'); end if;
      if v_date_text is null then v_row_errors := array_append(v_row_errors, 'Engagement date is required.'); else begin perform v_date_text::date; exception when others then v_row_errors := array_append(v_row_errors, 'Engagement date must use YYYY-MM-DD.'); end; end if;
      if cardinality(v_facilitator_emails) = 0 then v_row_errors := array_append(v_row_errors, 'At least one facilitator email is required.'); end if;
      if v_participants is null or v_participants !~ '^\\d+$' then v_row_errors := array_append(v_row_errors, 'Total participants must be a whole number of zero or more.'); end if;
      if v_mode not in ('in_person', 'online', 'whatsapp_based', 'whatsapp_based_engagement') then v_row_errors := array_append(v_row_errors, 'Mode of engagement must be In person, Online, or WhatsApp based engagement.'); end if;
      if p_kind = 'educator_engagements' and v_engagement_type not in ('school_wise', 'grade_wise', 'one_to_one', 'observations') then v_row_errors := array_append(v_row_errors, 'Educator engagement type must be School-wise, Grade-wise, 1 on 1, or Observations.'); end if;
      if p_kind = 'caregiver_engagements' and v_engagement_type not in ('school_wise', 'grade_wise', 'one_to_one', 'smc') then v_row_errors := array_append(v_row_errors, 'Caregiver engagement type must be School-wise, Grade-wise, 1 on 1, or SMC.'); end if;
      select id into v_school_id from public.schools_partners where assigned_code = v_school_code and status = 'active';
      if v_school_id is null then v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.'); end if;
      foreach v_email in array v_facilitator_emails loop
        if not exists (select 1 from public.staff where lower(work_email) = v_email and status = 'active') then v_row_errors := array_append(v_row_errors, 'Facilitator email does not match an active staff record: ' || v_email || '.'); end if;
      end loop;
    else
      if v_session_uid = '' then v_row_errors := array_append(v_row_errors, 'Session UID is required.'); end if;
      if v_educator_email is null then v_row_errors := array_append(v_row_errors, 'Educator email is required.'); end if;
      if cardinality(v_facilitator_emails) <> 1 then v_row_errors := array_append(v_row_errors, 'Exactly one facilitator email is required.'); end if;
      if v_topic is null then v_row_errors := array_append(v_row_errors, 'Topic is required.'); end if;
      select id into v_session_id from public.sessions where session_uid = v_session_uid and delivery_status = 'completed';
      if v_session_id is null then v_row_errors := array_append(v_row_errors, 'Session UID does not match a completed SEL session.'); end if;
      if v_session_id is not null then
        select sgd.school_partner_id, s.group_id into v_school_id, v_group_id from public.sessions s join public.groups g on g.id = s.group_id join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where s.id = v_session_id;
      end if;
      select id into v_educator_id from public.educators where lower(email) = v_educator_email and status = 'active';
      if v_educator_id is null then v_row_errors := array_append(v_row_errors, 'Educator email does not match an active educator record.'); end if;
      if v_educator_id is not null and v_school_id is not null and not exists (select 1 from public.educators where id = v_educator_id and school_partner_id = v_school_id) then v_row_errors := array_append(v_row_errors, 'Educator does not belong to the School/Partner for the selected session.'); end if;
      if cardinality(v_facilitator_emails) = 1 and not exists (select 1 from public.staff where lower(work_email) = v_facilitator_emails[1] and status = 'active') then v_row_errors := array_append(v_row_errors, 'Facilitator email does not match an active staff record.'); end if;
      if v_session_id is not null and v_educator_id is not null and exists (select 1 from public.cofacilitation_records where session_id = v_session_id and educator_id = v_educator_id) then v_row_errors := array_append(v_row_errors, 'A co-facilitation record already exists for this educator and session.'); end if;
      v_key := v_session_uid || '|' || coalesce(v_educator_email, '');
      if v_key = any(v_seen_keys) then v_row_errors := array_append(v_row_errors, 'The same session and educator appear more than once in this file.'); end if;
      v_seen_keys := array_append(v_seen_keys, v_key);
    end if;

    if cardinality(v_row_errors) > 0 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'errors', to_jsonb(v_row_errors)));
    end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

create or replace function public.import_activity_csv_import(
  p_kind text,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_validation jsonb;
  v_row jsonb;
  v_school_id uuid;
  v_group_id uuid;
  v_session_id uuid;
  v_educator_id uuid;
  v_facilitator_id uuid;
  v_facilitator_ids uuid[];
  v_imported integer := 0;
  v_mode text;
  v_type text;
begin
  if auth.uid() is null or not public.is_programme_admin() then
    raise exception 'Only programme administrators can import activity records';
  end if;
  v_validation := public.validate_activity_csv_import(p_kind, p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then
    raise exception 'Activity import validation failed' using detail = v_validation::text;
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if p_kind = 'classroom_conversations' then
      select g.id into v_group_id from public.groups g join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id join public.schools_partners sp on sp.id = sgd.school_partner_id where sp.assigned_code = upper(btrim(v_row->>'school_partner_code')) and upper(g.group_name) = upper(btrim(v_row->>'group_name')) and g.status = 'active' limit 1;
      insert into public.classroom_conversations (group_id, conversation_date, conversation_month, conversation_notes, evidence_link)
      values (v_group_id, btrim(v_row->>'conversation_date')::date, date_trunc('month', btrim(v_row->>'conversation_date')::date)::date, btrim(v_row->>'conversation_notes'), nullif(btrim(coalesce(v_row->>'evidence_link', '')), ''))
      on conflict (group_id, conversation_date) do update set conversation_notes = excluded.conversation_notes, evidence_link = excluded.evidence_link, conversation_month = excluded.conversation_month, updated_at = now();
    elsif p_kind in ('educator_engagements', 'caregiver_engagements') then
      select id into v_school_id from public.schools_partners where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';
      select coalesce(array_agg(id), '{}') into v_facilitator_ids from public.staff where lower(work_email) = any(array_remove(regexp_split_to_array(lower(btrim(coalesce(v_row->>'facilitator_emails', ''))), '\s*[,;]\s*'), '')) and status = 'active';
      v_mode := lower(replace(replace(btrim(v_row->>'mode_of_engagement'), '-', '_'), ' ', '_'));
      if v_mode = 'whatsapp_based_engagement' then v_mode := 'whatsapp_based'; end if;
      v_type := lower(replace(replace(btrim(v_row->>'engagement_type'), '-', '_'), ' ', '_'));
      if v_type = '1_on_1' then v_type := 'one_to_one'; end if;
      if p_kind = 'educator_engagements' then
        insert into public.educator_engagements (engagement_date, facilitator_ids, total_participants, engagement_type, school_partner_id, engagement_details, engagement_mode, plan_link, media_link)
        values (btrim(v_row->>'engagement_date')::date, v_facilitator_ids, (v_row->>'total_participants')::integer, v_type, v_school_id, array_remove(regexp_split_to_array(btrim(coalesce(v_row->>'details_of_engagement', '')), '\s*[,;]\s*'), ''), v_mode, nullif(btrim(coalesce(v_row->>'plan_link', '')), ''), nullif(btrim(coalesce(v_row->>'media_link', '')), ''));
      else
        insert into public.caregiver_engagements (engagement_date, facilitator_ids, total_participants, engagement_type, school_partner_id, engagement_details, engagement_mode, plan_link, media_link)
        values (btrim(v_row->>'engagement_date')::date, v_facilitator_ids, (v_row->>'total_participants')::integer, v_type, v_school_id, array_remove(regexp_split_to_array(btrim(coalesce(v_row->>'details_of_engagement', '')), '\s*[,;]\s*'), ''), v_mode, nullif(btrim(coalesce(v_row->>'plan_link', '')), ''), nullif(btrim(coalesce(v_row->>'media_link', '')), ''));
      end if;
    else
      select id into v_session_id from public.sessions where session_uid = upper(btrim(v_row->>'session_uid')) and delivery_status = 'completed';
      select sgd.school_partner_id, s.group_id into v_school_id, v_group_id from public.sessions s join public.groups g on g.id = s.group_id join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id where s.id = v_session_id;
      select id into v_educator_id from public.educators where lower(email) = lower(btrim(v_row->>'educator_email')) and status = 'active';
      select id into v_facilitator_id from public.staff where lower(work_email) = lower(btrim(coalesce(v_row->>'facilitator_email', v_row->>'facilitator_emails'))) and status = 'active';
      insert into public.cofacilitation_records (school_partner_id, group_id, educator_id, facilitator_id, session_id, cofacilitation_date, plan_link, topic_covered, cofacilitation_notes, classroom_conversation)
      select v_school_id, v_group_id, v_educator_id, v_facilitator_id, v_session_id, s.session_date, nullif(btrim(coalesce(v_row->>'plan_link', '')), ''), btrim(v_row->>'topic'), nullif(btrim(coalesce(v_row->>'notes', '')), ''), nullif(btrim(coalesce(v_row->>'classroom_conversation', '')), '') from public.sessions s where s.id = v_session_id;
    end if;
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'import', p_kind, jsonb_build_object('imported_rows', v_imported));
  return jsonb_build_object('imported_rows', v_imported);
end;
$$;

revoke execute on function public.validate_activity_csv_import(text, jsonb) from public, anon;
revoke execute on function public.import_activity_csv_import(text, jsonb) from public, anon;
grant execute on function public.validate_activity_csv_import(text, jsonb) to authenticated;
grant execute on function public.import_activity_csv_import(text, jsonb) to authenticated;
