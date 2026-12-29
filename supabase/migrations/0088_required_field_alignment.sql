-- Align non-admin record constraints with the reviewed Required column.
-- Historical sessions with no facilitator remain readable; new writes must supply one.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.sessions'::regclass
      and conname = 'sessions_facilitator_required'
  ) then
    alter table public.sessions
      add constraint sessions_facilitator_required
      check (facilitator_id is not null) not valid;
  end if;
end $$;

-- Existing co-facilitation rows have a session; the existing
-- cofacilitation_session_required check already enforces future writes.
alter table public.cofacilitation_records
  alter column topic_covered drop not null;

alter table public.caregiver_engagements
  alter column photo_uploaded drop not null;

alter table public.educator_engagements
  alter column photo_uploaded drop not null;

alter table public.community_visits
  alter column plan_link drop not null,
  alter column photo_link drop not null,
  alter column community_learning drop not null,
  alter column successes drop not null,
  alter column challenges drop not null,
  alter column family_caregiver_engagement drop not null,
  alter column communication_with_dignity drop not null,
  alter column partnerships drop not null,
  alter column school_management_committee drop not null,
  alter column caregiver_observations drop not null,
  alter column resources_to_share drop not null,
  alter column school_action_items drop not null,
  alter column suggestions_testimonials drop not null,
  alter column other_notes drop not null;
