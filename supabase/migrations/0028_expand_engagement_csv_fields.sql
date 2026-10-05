-- Store every educator and caregiver engagement field included in their CSV templates.

alter function public.validate_activity_csv_import(text, jsonb)
  rename to validate_activity_csv_import_base;

create or replace function public.validate_activity_csv_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_row jsonb;
  v_errors jsonb;
  v_row_errors text[];
  v_row_number integer := 0;
  v_column text;
  v_value text;
begin
  v_result := public.validate_activity_csv_import_base(p_kind, p_rows);
  v_errors := coalesce(v_result->'errors', '[]'::jsonb);
  if p_kind not in ('educator_engagements', 'caregiver_engagements') then return v_result; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_number := v_row_number + 1;
    v_row_errors := array[]::text[];
    if p_kind = 'educator_engagements' then
      foreach v_column in array array['school_vision_values','school_culture','professional_development','pedagogical_approach','child_protection','systems_structures_evaluation','infrastructure_usability'] loop
        v_value := nullif(btrim(coalesce(v_row->>v_column, '')), '');
        if v_value is not null and v_value !~ '^[1-5]$' then v_row_errors := array_append(v_row_errors, v_column || ' must be a rating from 1 to 5 when supplied.'); end if;
      end loop;
    else
      foreach v_column in array array['family_engagement','communication_dignity','partnerships','school_management_committee'] loop
        v_value := nullif(btrim(coalesce(v_row->>v_column, '')), '');
        if v_value is not null and v_value !~ '^[1-5]$' then v_row_errors := array_append(v_row_errors, v_column || ' must be a rating from 1 to 5 when supplied.'); end if;
      end loop;
    end if;
    if cardinality(v_row_errors) > 0 then v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', v_row_number + 1, 'errors', to_jsonb(v_row_errors))); end if;
  end loop;
  v_result := jsonb_set(v_result, '{errors}', v_errors, true);
  v_result := jsonb_set(v_result, '{valid}', to_jsonb(jsonb_array_length(v_errors) = 0), true);
  v_result := jsonb_set(v_result, '{summary,error_rows}', to_jsonb(jsonb_array_length(v_errors)), true);
  v_result := jsonb_set(v_result, '{summary,valid_rows}', to_jsonb((v_result->'summary'->>'total_rows')::integer - jsonb_array_length(v_errors)), true);
  return v_result;
end;
$$;

revoke all on function public.validate_activity_csv_import(text, jsonb) from public, anon;
grant execute on function public.validate_activity_csv_import(text, jsonb) to authenticated;
revoke all on function public.import_activity_csv_import(text, jsonb) from public, anon;
grant execute on function public.import_activity_csv_import(text, jsonb) to authenticated;

create or replace function public.import_activity_csv_import(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_validation jsonb; v_row jsonb; v_school_id uuid; v_group_id uuid; v_session_id uuid; v_educator_id uuid; v_facilitator_id uuid; v_facilitator_ids uuid[]; v_imported integer := 0; v_mode text; v_type text;
  v_rating smallint;
begin
  if auth.uid() is null or not public.is_programme_admin() then raise exception 'Only programme administrators can import activity records'; end if;
  v_validation := public.validate_activity_csv_import(p_kind, p_rows);
  if not coalesce((v_validation->>'valid')::boolean, false) then raise exception 'Activity import validation failed' using detail = v_validation::text; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    if p_kind = 'classroom_conversations' then
      select g.id into v_group_id from public.groups g join public.school_grade_divisions d on d.id = g.school_grade_division_id join public.schools_partners sp on sp.id = d.school_partner_id where sp.assigned_code = upper(btrim(v_row->>'school_partner_code')) and upper(g.group_name) = upper(btrim(v_row->>'group_name')) and g.status = 'active' limit 1;
      insert into public.classroom_conversations (group_id, conversation_date, conversation_month, conversation_notes, evidence_link) values (v_group_id, btrim(v_row->>'conversation_date')::date, date_trunc('month', btrim(v_row->>'conversation_date')::date)::date, btrim(v_row->>'conversation_notes'), nullif(btrim(coalesce(v_row->>'evidence_link','')),'')) on conflict (group_id, conversation_date) do update set conversation_month = excluded.conversation_month, conversation_notes = excluded.conversation_notes, evidence_link = excluded.evidence_link, updated_at = now();
    elsif p_kind in ('educator_engagements', 'caregiver_engagements') then
      select id into v_school_id from public.schools_partners where assigned_code = upper(btrim(v_row->>'school_partner_code')) and status = 'active';
      select coalesce(array_agg(id), '{}') into v_facilitator_ids from public.staff where lower(work_email) = any(array_remove(regexp_split_to_array(lower(btrim(v_row->>'facilitator_emails')), '\s*[,;]\s*'), '')) and status = 'active';
      v_mode := lower(replace(replace(btrim(v_row->>'mode_of_engagement'),'-','_'),' ','_')); if v_mode = 'whatsapp_based_engagement' then v_mode := 'whatsapp_based'; end if;
      v_type := lower(replace(replace(btrim(v_row->>'engagement_type'),'-','_'),' ','_')); if v_type = '1_on_1' then v_type := 'one_to_one'; end if;
      if p_kind = 'educator_engagements' then
        insert into public.educator_engagements (engagement_date,facilitator_ids,total_participants,engagement_type,school_partner_id,engagement_details,engagement_mode,plan_link,media_link,photo_uploaded,successes,challenges,school_vision_values,school_culture,professional_development,pedagogical_approach,child_protection,systems_structures_evaluation,infrastructure_usability,resources_to_share,school_action_items,suggestions_testimonials,other_notes)
        values (btrim(v_row->>'engagement_date')::date,v_facilitator_ids,(v_row->>'total_participants')::integer,v_type,v_school_id,array_remove(regexp_split_to_array(btrim(coalesce(v_row->>'details_of_engagement','')), '\s*[,;]\s*'),''),v_mode,nullif(btrim(coalesce(v_row->>'plan_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),'') is not null,nullif(btrim(coalesce(v_row->>'successes','')),''),nullif(btrim(coalesce(v_row->>'challenges','')),''),nullif(btrim(coalesce(v_row->>'school_vision_values','')),'')::smallint,nullif(btrim(coalesce(v_row->>'school_culture','')),'')::smallint,nullif(btrim(coalesce(v_row->>'professional_development','')),'')::smallint,nullif(btrim(coalesce(v_row->>'pedagogical_approach','')),'')::smallint,nullif(btrim(coalesce(v_row->>'child_protection','')),'')::smallint,nullif(btrim(coalesce(v_row->>'systems_structures_evaluation','')),'')::smallint,nullif(btrim(coalesce(v_row->>'infrastructure_usability','')),'')::smallint,nullif(btrim(coalesce(v_row->>'resources_to_share','')),''),nullif(btrim(coalesce(v_row->>'school_action_items','')),''),nullif(btrim(coalesce(v_row->>'suggestions_testimonials','')),''),nullif(btrim(coalesce(v_row->>'other_notes','')),''));
      else
        insert into public.caregiver_engagements (engagement_date,facilitator_ids,total_participants,engagement_type,school_partner_id,engagement_details,engagement_mode,plan_link,media_link,photo_uploaded,successes,challenges,family_engagement,communication_dignity,partnerships,school_management_committee,resources_to_share,school_action_items,suggestions_testimonials,other_notes)
        values (btrim(v_row->>'engagement_date')::date,v_facilitator_ids,(v_row->>'total_participants')::integer,v_type,v_school_id,array_remove(regexp_split_to_array(btrim(coalesce(v_row->>'details_of_engagement','')), '\s*[,;]\s*'),''),v_mode,nullif(btrim(coalesce(v_row->>'plan_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),''),nullif(btrim(coalesce(v_row->>'media_link','')),'') is not null,nullif(btrim(coalesce(v_row->>'successes','')),''),nullif(btrim(coalesce(v_row->>'challenges','')),''),nullif(btrim(coalesce(v_row->>'family_engagement','')),'')::smallint,nullif(btrim(coalesce(v_row->>'communication_dignity','')),'')::smallint,nullif(btrim(coalesce(v_row->>'partnerships','')),'')::smallint,nullif(btrim(coalesce(v_row->>'school_management_committee','')),'')::smallint,nullif(btrim(coalesce(v_row->>'resources_to_share','')),''),nullif(btrim(coalesce(v_row->>'school_action_items','')),''),nullif(btrim(coalesce(v_row->>'suggestions_testimonials','')),''),nullif(btrim(coalesce(v_row->>'other_notes','')),''));
      end if;
    else
      select s.id into v_session_id from public.sessions s where s.session_uid = upper(btrim(v_row->>'session_uid')) and s.delivery_status = 'completed'; select d.school_partner_id,s.group_id into v_school_id,v_group_id from public.sessions s join public.groups g on g.id=s.group_id join public.school_grade_divisions d on d.id=g.school_grade_division_id where s.id=v_session_id; select id into v_educator_id from public.educators where lower(email)=lower(btrim(v_row->>'educator_email')) and status='active'; select id into v_facilitator_id from public.staff where lower(work_email)=lower(btrim(coalesce(v_row->>'facilitator_email',v_row->>'facilitator_emails'))) and status='active'; insert into public.cofacilitation_records(school_partner_id,group_id,educator_id,facilitator_id,session_id,cofacilitation_date,plan_link,topic_covered,cofacilitation_notes,classroom_conversation) select v_school_id,v_group_id,v_educator_id,v_facilitator_id,v_session_id,s.session_date,nullif(btrim(coalesce(v_row->>'plan_link','')),''),btrim(v_row->>'topic'),nullif(btrim(coalesce(v_row->>'notes','')),''),nullif(btrim(coalesce(v_row->>'classroom_conversation','')),'') from public.sessions s where s.id=v_session_id;
    end if;
    v_imported := v_imported + 1;
  end loop;
  insert into public.audit_log (actor_user_id,action,entity_type,after_data) values (auth.uid(),'import',p_kind,jsonb_build_object('imported_rows',v_imported));
  return jsonb_build_object('imported_rows',v_imported);
end;
$$;
