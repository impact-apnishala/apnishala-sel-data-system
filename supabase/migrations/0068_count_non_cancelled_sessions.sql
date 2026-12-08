-- Completed-session metrics include every planned/delivered status except Cancelled.
-- This keeps Completed, Rescheduled, and Pre-Scheduled sessions in the denominator.
do $$
declare
  v_function record;
  v_definition text;
begin
  for v_function in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('dashboard_metrics', 'dashboard_metrics_range')
  loop
    v_definition := pg_get_functiondef(v_function.oid);
    v_definition := replace(v_definition, 'delivery_status = ''completed''', 'delivery_status <> ''cancelled''');
    execute v_definition;
  end loop;
end;
$$;
