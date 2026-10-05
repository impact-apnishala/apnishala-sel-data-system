-- PostgreSQL regular expressions use [0-9], rather than the double-escaped
-- pattern that was previously stored in the activity importer.

alter function public.validate_activity_csv_import_base(text, jsonb)
  rename to validate_activity_csv_import_legacy;

create or replace function public.validate_activity_csv_import_base(p_kind text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_item jsonb;
  v_row jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_messages jsonb;
  v_row_number integer := 0;
  v_participants text;
begin
  v_result := public.validate_activity_csv_import_legacy(p_kind, p_rows);

  -- Remove the legacy false positive while preserving all of its other checks.
  for v_item in select value from jsonb_array_elements(coalesce(v_result->'errors', '[]'::jsonb)) loop
    select coalesce(jsonb_agg(message), '[]'::jsonb)
      into v_messages
      from jsonb_array_elements_text(v_item->'errors') as message
      where message <> 'Total participants must be a whole number of zero or more.';
    if jsonb_array_length(v_messages) > 0 then
      v_errors := v_errors || jsonb_build_array(jsonb_set(v_item, '{errors}', v_messages));
    end if;
  end loop;

  -- Reapply the intended rule: a blank value or non-integer is rejected.
  if p_kind in ('educator_engagements', 'caregiver_engagements') then
    for v_row in select value from jsonb_array_elements(p_rows) loop
      v_row_number := v_row_number + 1;
      v_participants := nullif(btrim(coalesce(v_row->>'total_participants', '')), '');
      if v_participants is null or v_participants !~ '^[0-9]+$' then
        v_errors := v_errors || jsonb_build_array(jsonb_build_object(
          'row', v_row_number + 1,
          'errors', jsonb_build_array('Total participants must be a whole number of zero or more.')
        ));
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'valid', jsonb_array_length(v_errors) = 0,
    'summary', jsonb_build_object(
      'total_rows', jsonb_array_length(p_rows),
      'valid_rows', jsonb_array_length(p_rows) - jsonb_array_length(v_errors),
      'error_rows', jsonb_array_length(v_errors)
    ),
    'errors', v_errors
  );
end;
$$;

revoke all on function public.validate_activity_csv_import_base(text, jsonb) from public, anon;
grant execute on function public.validate_activity_csv_import_base(text, jsonb) to authenticated;
