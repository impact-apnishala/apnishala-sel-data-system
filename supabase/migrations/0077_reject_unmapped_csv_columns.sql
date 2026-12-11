-- Never accept CSV keys that an import path does not map. This makes an
-- unsupported extra column an explicit preflight error instead of dropping it.
create or replace function public.assert_bulk_import_columns(p_kind text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_column text;
  v_allowed text[];
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Bulk import rows must be a JSON array.';
  end if;

  v_allowed := case p_kind
    when 'academic-years' then array['academic_year','start_date','term_1_start','term_2_start','end_date','status','sessions_per_group_annual','classroom_conversations_per_group_monthly','one_to_one_conversations_per_student_term','educator_engagements_per_school_monthly','caregiver_engagements_per_group_monthly']
    when 'schools' then array['school_partner_name','assigned_code','academic_years','address','map_location','programme_start_date','sel_transformation_phase','coordinator_name','coordinator_email','coordinator_phone','status']
    when 'grade-divisions' then array['school_partner_code','academic_year','grade','division','status','group_reference','staff_manager_email','facilitator_email','session_day','session_start_time','session_end_time']
    when 'staff' then array['staff_uid','staff_name','work_email','role','status','assigned_school_partner_codes','assigned_group_names']
    when 'enrolments' then array['student_uid','school_partner_code','academic_year','academic_group_name','programme_group_name','enrolment_status']
    when 'groups' then array['group_reference','school_partner_code','academic_year','grade','division','group_name','staff_manager_email','facilitator_email','session_day','session_start_time','session_end_time','status']
    when 'legacy-groups' then array['school_partner','academic_year','group_name']
    when 'educators' then array['educator_uid','educator_name','phone','email','designation','school_partner_code','group_names','status']
    when 'students' then array['student_uid','student_name','gender','school_partner_code','grade','division','group_name','programme_group_name','academic_year','joining_date','leaving_date','enrolment_status']
    when 'sessions' then array['session_uid','school_partner_code','academic_year','group_name','session_date','facilitator_email','topic','delivery_status']
    when 'attendance' then array['attendance_uid','session_uid','student_uid','attendance_status']
    when 'classroom_conversations' then array['school_partner_code','group_name','conversation_date','conversation_notes','evidence_link']
    when 'one_to_one_conversations' then array['student_uid','academic_year','term','conversation_date','conversation_notes','evidence_link']
    when 'educator_engagements' then array['engagement_date','school_partner_code','facilitator_emails','total_participants','engagement_type','details_of_engagement','mode_of_engagement','plan_link','media_link','successes','challenges','school_vision_values','school_culture','professional_development','pedagogical_approach','child_protection','systems_structures_evaluation','infrastructure_usability','resources_to_share','school_action_items','suggestions_testimonials','other_notes']
    when 'caregiver_engagements' then array['engagement_date','school_partner_code','facilitator_emails','total_participants','engagement_type','details_of_engagement','mode_of_engagement','plan_link','media_link','successes','challenges','family_engagement','communication_dignity','partnerships','school_management_committee','resources_to_share','school_action_items','suggestions_testimonials','other_notes']
    when 'cofacilitation' then array['session_uid','educator_email','facilitator_email','plan_link','topic','notes','classroom_conversation']
    when 'assessments' then array['student_uid','academic_year','group_name','assessment_type','assessment_stage','assessment_date','item_responses']
    else null
  end;

  if v_allowed is null then
    raise exception 'No bulk import column mapping is configured for type %.', p_kind;
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'Every imported row must be a JSON object.';
    end if;
    for v_column in select jsonb_object_keys(v_row) loop
      if not v_column = any(v_allowed) then
        raise exception 'Unmapped CSV column "%" for import type "%". Add a database mapping before importing; no rows were saved.', v_column, p_kind;
      end if;
    end loop;
  end loop;
end;
$$;

revoke all on function public.assert_bulk_import_columns(text,jsonb) from public,anon,authenticated;

do $$
declare
  v_signature regprocedure;
  v_kind text;
  v_definition text;
  v_updated text;
  v_position integer;
  v_call text;
begin
  for v_signature, v_kind in
    select * from (values
      ('public.validate_directory_csv_import(text,jsonb)'::regprocedure, 'directory'),
      ('public.validate_group_csv_import(jsonb)'::regprocedure, 'legacy-groups'),
      ('public.validate_groups_template_csv_import(jsonb)'::regprocedure, 'groups'),
      ('public.validate_educator_csv_import(jsonb)'::regprocedure, 'educators'),
      ('public.validate_student_csv_import(jsonb)'::regprocedure, 'students'),
      ('public.validate_assessment_csv_import(jsonb)'::regprocedure, 'assessments'),
      ('public.validate_one_to_one_conversations_csv_import(jsonb)'::regprocedure, 'one_to_one_conversations'),
      ('public.validate_activity_csv_import(text,jsonb)'::regprocedure, 'activity'),
      ('public.validate_sessions_attendance_csv_import(jsonb,jsonb)'::regprocedure, 'sessions_attendance')
    ) as validators(signature, kind)
  loop
    v_definition := pg_get_functiondef(v_signature);
    v_position := strpos(v_definition, chr(10) || 'begin' || chr(10));
    if v_position = 0 then raise exception 'Could not locate the validation entry point for %.', v_signature; end if;

    if v_kind = 'directory' then
      v_call := chr(10) || 'begin' || chr(10) || '  perform public.assert_bulk_import_columns(p_kind, p_rows);' || chr(10);
    elsif v_kind = 'activity' then
      v_call := chr(10) || 'begin' || chr(10) || '  perform public.assert_bulk_import_columns(p_kind, p_rows);' || chr(10);
    elsif v_kind = 'sessions_attendance' then
      v_call := chr(10) || 'begin' || chr(10)
        || '  perform public.assert_bulk_import_columns(''sessions'', p_sessions);' || chr(10)
        || '  perform public.assert_bulk_import_columns(''attendance'', p_attendance);' || chr(10);
    else
      v_call := chr(10) || 'begin' || chr(10)
        || '  perform public.assert_bulk_import_columns(''' || v_kind || ''', p_rows);' || chr(10);
    end if;

    v_updated := overlay(v_definition placing v_call from v_position for length(chr(10) || 'begin' || chr(10)));
    execute v_updated;
  end loop;
end;
$$;
