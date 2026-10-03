-- Operational integrity for the Apni Shala SEL data system.
-- Created manually because the Supabase CLI is not installed in this workspace.

create table if not exists public.academic_year_plans (
  academic_year_id uuid primary key references public.academic_years(id) on delete cascade,
  sessions_per_group_annual smallint not null default 40 check (sessions_per_group_annual > 0),
  classroom_conversations_per_group_monthly smallint not null default 1 check (classroom_conversations_per_group_monthly > 0),
  one_to_one_conversations_per_student_term smallint not null default 1 check (one_to_one_conversations_per_student_term > 0),
  educator_engagements_per_school_monthly smallint not null default 1 check (educator_engagements_per_school_monthly > 0),
  caregiver_engagements_per_group_monthly smallint not null default 1 check (caregiver_engagements_per_group_monthly > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.academic_year_plans (academic_year_id)
select id from public.academic_years
on conflict (academic_year_id) do nothing;

alter table public.cofacilitation_records add column if not exists session_id uuid references public.sessions(id);
create index if not exists cofacilitation_records_session_id_idx on public.cofacilitation_records(session_id);
alter table public.cofacilitation_records drop constraint if exists cofacilitation_session_required;
alter table public.cofacilitation_records add constraint cofacilitation_session_required check (session_id is not null) not valid;

create index if not exists user_school_partner_access_profile_idx on public.user_school_partner_access(profile_id, school_partner_id);
create index if not exists user_group_access_profile_idx on public.user_group_access(profile_id, group_id);
create index if not exists groups_school_grade_division_idx on public.groups(school_grade_division_id);
create index if not exists sessions_group_date_idx on public.sessions(group_id, session_date desc);
create index if not exists student_enrolments_group_status_idx on public.student_enrolments(group_id, status);

create or replace function public.is_org_wide_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
      and role in ('programme_lead', 'admin', 'director', 'co_director')
  );
$$;

create or replace function public.can_access_school(p_school_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select public.is_org_wide_user())
    or exists (select 1 from public.user_school_partner_access where profile_id = auth.uid() and school_partner_id = p_school_id)
    or exists (
      select 1 from public.user_group_access uga
      join public.groups g on g.id = uga.group_id
      join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where uga.profile_id = auth.uid() and sgd.school_partner_id = p_school_id
    );
$$;

create or replace function public.can_access_group(p_group_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select (select public.is_org_wide_user())
    or exists (select 1 from public.user_group_access where profile_id = auth.uid() and group_id = p_group_id)
    or exists (
      select 1 from public.user_school_partner_access usa
      join public.groups g on g.id = p_group_id
      join public.school_grade_divisions sgd on sgd.id = g.school_grade_division_id
      where usa.profile_id = auth.uid() and usa.school_partner_id = sgd.school_partner_id
    );
$$;

create or replace function public.can_access_session(p_session_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sessions where id = p_session_id and public.can_access_group(group_id));
$$;

create or replace function public.record_session_with_attendance(
  p_group_id uuid, p_facilitator_id uuid, p_session_date date, p_topic text,
  p_delivery_status public.delivery_status, p_attendance jsonb
)
returns table(session_id uuid, session_uid text, attendance_count integer)
language plpgsql security definer set search_path = public as $$
declare v_session_id uuid; v_session_uid text; v_row jsonb; v_count integer := 0;
begin
  if auth.uid() is null or not public.can_access_group(p_group_id) then raise exception 'You do not have access to this group'; end if;
  if jsonb_typeof(p_attendance) <> 'array' then raise exception 'Attendance must be an array'; end if;
  v_session_uid := 'SES-' || to_char(p_session_date, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.sessions (session_uid, group_id, facilitator_id, session_date, topic, delivery_status)
  values (v_session_uid, p_group_id, p_facilitator_id, p_session_date, nullif(trim(p_topic), ''), p_delivery_status)
  returning id into v_session_id;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    insert into public.session_attendance (session_id, student_enrolment_id, attendance_uid, status)
    values (v_session_id, (v_row->>'student_enrolment_id')::uuid, 'ATT-' || v_session_uid || '-' || lpad((v_count + 1)::text, 3, '0'), (v_row->>'status')::public.attendance_status);
    v_count := v_count + 1;
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  values (auth.uid(), 'create', 'session_with_attendance', v_session_id, jsonb_build_object('attendance_count', v_count));
  return query select v_session_id, v_session_uid, v_count;
end;
$$;

create or replace function public.record_caregiver_attendance(
  p_school_id uuid, p_group_id uuid, p_facilitator_ids uuid[], p_attendance_date date, p_attendance jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_row jsonb;
begin
  if auth.uid() is null or not public.can_access_group(p_group_id) or not public.can_access_school(p_school_id) then raise exception 'You do not have access to this group'; end if;
  insert into public.caregiver_attendance_sessions (attendance_date, school_partner_id, group_id, facilitator_ids)
  values (p_attendance_date, p_school_id, p_group_id, p_facilitator_ids) returning id into v_id;
  for v_row in select value from jsonb_array_elements(p_attendance) loop
    insert into public.caregiver_attendance_records (attendance_session_id, student_enrolment_id, status)
    values (v_id, (v_row->>'student_enrolment_id')::uuid, (v_row->>'status')::public.attendance_status);
  end loop;
  insert into public.audit_log (actor_user_id, action, entity_type, entity_id, after_data)
  values (auth.uid(), 'create', 'caregiver_attendance', v_id, jsonb_build_object('attendance_count', jsonb_array_length(p_attendance)));
  return v_id;
end;
$$;

create or replace function public.log_export(p_filters jsonb, p_row_count integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.audit_log (actor_user_id, action, entity_type, after_data)
  values (auth.uid(), 'export', 'programme_data', jsonb_build_object('filters', p_filters, 'row_count', p_row_count));
end;
$$;

revoke execute on function public.record_session_with_attendance(uuid, uuid, date, text, public.delivery_status, jsonb) from public, anon;
revoke execute on function public.record_caregiver_attendance(uuid, uuid, uuid[], date, jsonb) from public, anon;
revoke execute on function public.log_export(jsonb, integer) from public, anon;
grant execute on function public.record_session_with_attendance(uuid, uuid, date, text, public.delivery_status, jsonb) to authenticated;
grant execute on function public.record_caregiver_attendance(uuid, uuid, uuid[], date, jsonb) to authenticated;
grant execute on function public.log_export(jsonb, integer) to authenticated;

create or replace function public.dashboard_kqs(
  p_academic_year_id uuid, p_month date default current_date, p_school_id uuid default null, p_group_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_start date; v_end date; v_term_start date; v_term_end date; v_plan public.academic_year_plans%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_group_id is not null and not public.can_access_group(p_group_id) then raise exception 'You do not have access to this group'; end if;
  if p_school_id is not null and not public.can_access_school(p_school_id) then raise exception 'You do not have access to this School/Partner'; end if;
  select * into v_plan from public.academic_year_plans where academic_year_id = p_academic_year_id;
  select start_date, end_date, case when p_month >= coalesce(term_2_start, 'infinity'::date) then term_2_start else term_1_start end into v_start, v_end, v_term_start from public.academic_years where id = p_academic_year_id;
  v_term_end := case when p_month >= coalesce((select term_2_start from public.academic_years where id = p_academic_year_id), 'infinity'::date) then v_end else coalesce((select term_2_start from public.academic_years where id = p_academic_year_id) - 1, v_end) end;
  return jsonb_build_object(
    'academic_year_id', p_academic_year_id,
    'month', date_trunc('month', p_month)::date,
    'rules', jsonb_build_object('sessions_per_group_annual', coalesce(v_plan.sessions_per_group_annual, 40), 'classroom_conversations_per_group_monthly', coalesce(v_plan.classroom_conversations_per_group_monthly, 1), 'one_to_one_conversations_per_student_term', coalesce(v_plan.one_to_one_conversations_per_student_term, 1), 'educator_engagements_per_school_monthly', coalesce(v_plan.educator_engagements_per_school_monthly, 1), 'caregiver_engagements_per_group_monthly', coalesce(v_plan.caregiver_engagements_per_group_monthly, 1)),
    'schools', coalesce((select jsonb_agg(row_to_json(x)) from (
      select sp.id, sp.name,
        count(distinct g.id) filter(where g.status='active') as active_groups,
        count(distinct se.id) filter(where se.status='active' and st.status='active') as active_students,
        count(distinct s.id) filter(where s.delivery_status='completed' and date_trunc('month', s.session_date)=date_trunc('month', p_month)) as completed_sessions,
        count(distinct s.id) filter(where s.delivery_status='completed' and date_trunc('month', s.session_date)=date_trunc('month', p_month))::numeric / nullif(count(distinct g.id) filter(where g.status='active') * 4, 0) * 100 as session_completion_rate,
        coalesce(avg(case when sa.status='P' then 1.0 when sa.status='A' then 0.0 end) filter(where date_trunc('month', s.session_date)=date_trunc('month', p_month)), 0) * 100 as attendance_rate,
        count(distinct cc.id) filter(where date_trunc('month', cc.conversation_date)=date_trunc('month', p_month))::numeric / nullif(count(distinct g.id) filter(where g.status='active'), 0) * 100 as classroom_completion_rate,
        count(distinct ee.id) filter(where date_trunc('month', ee.engagement_date)=date_trunc('month', p_month))::numeric / nullif(1, 0) * 100 as educator_completion_rate,
        count(distinct ce.id) filter(where date_trunc('month', ce.engagement_date)=date_trunc('month', p_month))::numeric / nullif(count(distinct g.id) filter(where g.status='active'), 0) * 100 as caregiver_completion_rate,
        count(distinct cr.id) filter(where date_trunc('month', cr.cofacilitation_date)=date_trunc('month', p_month)) as cofacilitated_sessions
      from public.schools_partners sp
      left join public.school_grade_divisions sgd on sgd.school_partner_id=sp.id and sgd.academic_year_id=p_academic_year_id
      left join public.groups g on g.school_grade_division_id=sgd.id and (p_group_id is null or g.id=p_group_id)
      left join public.student_enrolments se on se.group_id=g.id and se.academic_year_id=p_academic_year_id
      left join public.students st on st.id=se.student_id
      left join public.sessions s on s.group_id=g.id
      left join public.session_attendance sa on sa.session_id=s.id
      left join public.classroom_conversations cc on cc.group_id=g.id
      left join public.educator_engagements ee on ee.school_partner_id=sp.id
      left join public.caregiver_engagements ce on ce.school_partner_id=sp.id
      left join public.cofacilitation_records cr on cr.group_id=g.id
      where sp.status='active' and (p_school_id is null or sp.id=p_school_id) and public.can_access_school(sp.id)
      group by sp.id, sp.name
      order by sp.name
    ) x), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.dashboard_kqs(uuid, date, uuid, uuid) from public, anon;
grant execute on function public.dashboard_kqs(uuid, date, uuid, uuid) to authenticated;
