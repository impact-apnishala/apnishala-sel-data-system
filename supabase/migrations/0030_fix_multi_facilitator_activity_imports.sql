-- Comma/semicolon-separated facilitator emails must retain every first character.

create or replace function public.validate_activity_csv_import_base(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_row_number integer := 0;
  v_email text;
  v_emails text[];
  v_participants text;
  v_kind text;
  v_mode text;
  v_school_code text;
begin
  if p_kind not in ('educator_engagements', 'caregiver_engagements') then
    return public.validate_activity_csv_import_legacy(p_kind, p_rows);
  end if;
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import activity records'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The CSV contains no activity rows'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'Import no more than 5,000 activity rows at a time'; end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    v_school_code := upper(btrim(coalesce(v_row->>'school_partner_code', '')));
    v_participants := nullif(btrim(coalesce(v_row->>'total_participants', '')), '');
    v_kind := lower(replace(replace(btrim(coalesce(v_row->>'engagement_type', '')), '-', '_'), ' ', '_'));
    if v_kind = '1_on_1' then v_kind := 'one_to_one'; end if;
    v_mode := lower(replace(replace(btrim(coalesce(v_row->>'mode_of_engagement', '')), '-', '_'), ' ', '_'));
    v_emails := array_remove(array(select lower(btrim(item)) from unnest(string_to_array(replace(coalesce(v_row->>'facilitator_emails', ''), ';', ','), ',')) as item), '');

    if v_school_code !~ '^[A-Z0-9]{3}$' then v_row_errors := array_append(v_row_errors, 'School/Partner code must be three characters.'); end if;
    if nullif(btrim(coalesce(v_row->>'engagement_date', '')), '') is null then v_row_errors := array_append(v_row_errors, 'Engagement date is required.'); else begin perform (v_row->>'engagement_date')::date; exception when others then v_row_errors := array_append(v_row_errors, 'Engagement date must use YYYY-MM-DD.'); end; end if;
    if v_participants is null or v_participants !~ '^[0-9]+$' then v_row_errors := array_append(v_row_errors, 'Total participants must be a whole number of zero or more.'); end if;
    if cardinality(v_emails) = 0 then v_row_errors := array_append(v_row_errors, 'At least one facilitator email is required.'); end if;
    if v_mode not in ('in_person', 'online', 'whatsapp_based', 'whatsapp_based_engagement') then v_row_errors := array_append(v_row_errors, 'Mode of engagement must be In person, Online, or WhatsApp based engagement.'); end if;
    if p_kind = 'educator_engagements' and v_kind not in ('school_wise', 'grade_wise', 'one_to_one', 'observations') then v_row_errors := array_append(v_row_errors, 'Educator engagement type must be School-wise, Grade-wise, 1 on 1, or Observations.'); end if;
    if p_kind = 'caregiver_engagements' and v_kind not in ('school_wise', 'grade_wise', 'one_to_one', 'smc') then v_row_errors := array_append(v_row_errors, 'Caregiver engagement type must be School-wise, Grade-wise, 1 on 1, or SMC.'); end if;
    if not exists (select 1 from public.schools_partners where assigned_code = v_school_code and status = 'active') then v_row_errors := array_append(v_row_errors, 'No active School/Partner matches this code.'); end if;
    foreach v_email in array v_emails loop
      if not exists (select 1 from public.staff where lower(work_email) = v_email and status = 'active') then v_row_errors := array_append(v_row_errors, 'Facilitator email does not match an active staff record: ' || v_email || '.'); end if;
    end loop;
    if cardinality(v_row_errors) > 0 then v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'errors', to_jsonb(v_row_errors))); end if;
  end loop;
  return jsonb_build_object('valid', jsonb_array_length(v_errors) = 0, 'summary', jsonb_build_object('total_rows', v_row_number, 'valid_rows', v_row_number - jsonb_array_length(v_errors), 'error_rows', jsonb_array_length(v_errors)), 'errors', v_errors);
end;
$$;

create or replace function public.import_engagement_csv_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_validation jsonb; v_row jsonb; v_school_id uuid; v_facilitator_ids uuid[]; v_imported integer := 0; v_mode text; v_kind text;
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import activity records'; end if;
  if p_kind not in ('educator_engagements', 'caregiver_engagements') then raise exception 'Unsupported engagement import type'; end if;
  v_validation := public.validate_activity_csv_import(p_kind, p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then raise exception 'Engagement import validation failed' using detail = v_validation::text; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    select id into v_school_id from public.schools_partners where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';
    select array_agg(id order by id) into v_facilitator_ids from public.staff where lower(work_email) = any(array_remove(array(select lower(btrim(item)) from unnest(string_to_array(replace(coalesce(v_row->>'facilitator_emails', ''), ';', ','), ',')) as item), '')) and status = 'active';
    v_mode := lower(replace(replace(btrim(v_row->>'mode_of_engagement'),'-','_'),' ','_')); if v_mode = 'whatsapp_based_engagement' then v_mode := 'whatsapp_based'; end if;
    v_kind := lower(replace(replace(btrim(v_row->>'engagement_type'),'-','_'),' ','_')); if v_kind = '1_on_1' then v_kind := 'one_to_one'; end if;
    if p_kind = 'educator_engagements' then
      insert into public.educator_engagements (engagement_date,facilitator_ids,total_participants,engagement_type,school_partner_id,engagement_details,engagement_mode,plan_link,media_link,photo_uploaded,successes,challenges,school_vision_values,school_culture,professional_development,pedagogical_approach,child_protection,systems_structures_evaluation,infrastructure_usability,resources_to_share,school_action_items,suggestions_testimonials,other_notes)
      values (btrim(v_row->>'engagement_date')::date,v_facilitator_ids,(v_row->>'total_participants')::integer,v_kind,v_school_id,array_remove(array(select btrim(item) from unnest(string_to_array(replace(coalesce(v_row->>'details_of_engagement', ''), ';', ','), ',')) as item),''),v_mode,nullif(btrim(coalesce(v_row->>'plan_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),'') is not null,nullif(btrim(coalesce(v_row->>'successes','')),''),nullif(btrim(coalesce(v_row->>'challenges','')),''),nullif(btrim(coalesce(v_row->>'school_vision_values','')),'')::smallint,nullif(btrim(coalesce(v_row->>'school_culture','')),'')::smallint,nullif(btrim(coalesce(v_row->>'professional_development','')),'')::smallint,nullif(btrim(coalesce(v_row->>'pedagogical_approach','')),'')::smallint,nullif(btrim(coalesce(v_row->>'child_protection','')),'')::smallint,nullif(btrim(coalesce(v_row->>'systems_structures_evaluation','')),'')::smallint,nullif(btrim(coalesce(v_row->>'infrastructure_usability','')),'')::smallint,nullif(btrim(coalesce(v_row->>'resources_to_share','')),''),nullif(btrim(coalesce(v_row->>'school_action_items','')),''),nullif(btrim(coalesce(v_row->>'suggestions_testimonials','')),''),nullif(btrim(coalesce(v_row->>'other_notes','')),''));
    else
      insert into public.caregiver_engagements (engagement_date,facilitator_ids,total_participants,engagement_type,school_partner_id,engagement_details,engagement_mode,plan_link,media_link,photo_uploaded,successes,challenges,family_engagement,communication_dignity,partnerships,school_management_committee,resources_to_share,school_action_items,suggestions_testimonials,other_notes)
      values (btrim(v_row->>'engagement_date')::date,v_facilitator_ids,(v_row->>'total_participants')::integer,v_kind,v_school_id,array_remove(array(select btrim(item) from unnest(string_to_array(replace(coalesce(v_row->>'details_of_engagement', ''), ';', ','), ',')) as item),''),v_mode,nullif(btrim(coalesce(v_row->>'plan_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),'') is not null,nullif(btrim(coalesce(v_row->>'successes','')),''),nullif(btrim(coalesce(v_row->>'challenges','')),''),nullif(btrim(coalesce(v_row->>'family_engagement','')),'')::smallint,nullif(btrim(coalesce(v_row->>'communication_dignity','')),'')::smallint,nullif(btrim(coalesce(v_row->>'partnerships','')),'')::smallint,nullif(btrim(coalesce(v_row->>'school_management_committee','')),'')::smallint,nullif(btrim(coalesce(v_row->>'resources_to_share','')),''),nullif(btrim(coalesce(v_row->>'school_action_items','')),''),nullif(btrim(coalesce(v_row->>'suggestions_testimonials','')),''),nullif(btrim(coalesce(v_row->>'other_notes','')),''));
    end if;
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id,action,entity_type,after_data) values (auth.uid(),'import',p_kind,jsonb_build_object('imported_rows',v_imported));
  return jsonb_build_object('imported_rows',v_imported);
end;
$$;

revoke all on function public.import_engagement_csv_import(text, jsonb) from public, anon;
grant execute on function public.import_engagement_csv_import(text, jsonb) to authenticated;
