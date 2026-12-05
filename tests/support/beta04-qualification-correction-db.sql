-- Use the independently verified B4.2 disposable fixture with minted snapshots.
\set ON_ERROR_STOP on
begin;
do $$
declare
  qualified public.validation_evidence_promotions;
  candidate public.validation_evidence_promotions;
  before_snapshot jsonb;
  appended jsonb;
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> 60
    or session_user <> 'postgres' then
    raise exception 'Unexpected qualification fixture';
  end if;
  for candidate in
    select p.*
    from public.validation_evidence_promotions p
    join public.validation_evidence_classifications c on c.id=p.classification_id
    join public.validation_participants participant on participant.id=p.participant_id and participant.status='active'
    join public.validation_evidence_consumption_authority a on a.promotion_id=p.id
    where p.owner_id='10000000-0000-0000-0000-000000000001'
      and a.authority_state='withheld' and c.classification_source='user_supplied'
      and not exists (
        select from public.validation_evidence_classifications successor
        where successor.supersedes_classification_id=c.id
      )
    order by p.id
  loop
    -- The B4.2 suite also seeds intentionally inconsistent populations. Use a
    -- complete, trusted WITHHELD read as the starting point of this check.
    begin
      if public.validation_b43_read_current_evidence(candidate.canonical_problem_id)
        = '{"complete":true,"observations":[]}'::jsonb then
        qualified := candidate;
        exit;
      end if;
    exception when sqlstate 'P0001' then null;
    end;
  end loop;
  if qualified.id is null then
    raise exception 'No complete trusted population in the disposable fixture';
  end if;
  select to_jsonb(s) into strict before_snapshot from public.validation_qualified_evidence_snapshots s
  where s.promotion_id=qualified.id;
  if not public.validation_b42_snapshot_verified(qualified) then
    raise exception 'Fixture has no valid qualified snapshot';
  end if;

  set local role service_role;
  appended := public.validation_insert_founder_classification(
    qualified.owner_id, qualified.observation_id, 'neutral', 'Synthetic correction', qualified.classification_id
  );
  perform public.validation_update_participant_status(
    qualified.owner_id, qualified.participant_id, 'active', 'withdrawn'
  );
  reset role;
  if appended->>'classification_source' is distinct from 'user_supplied'
    or appended->>'supersedes_classification_id' is distinct from qualified.classification_id::text
    or not exists (
      select from public.validation_evidence_source_restrictions
      where scope_kind='classification' and scope_id=qualified.classification_id
        and owner_id=qualified.owner_id and reason_code='classification_superseded'
    ) then
    raise exception 'Correction did not establish the trusted restriction';
  end if;
  if not exists (
    select from public.validation_evidence_source_restrictions
    where scope_kind='participant' and scope_id=qualified.participant_id
      and contribution_observation_id=qualified.observation_id
      and owner_id=qualified.owner_id and reason_code='participant_withdrawn'
  ) then
    raise exception 'Participant withdrawal did not establish the trusted restriction';
  end if;
  if not public.validation_b42_snapshot_verified(qualified)
    or (select to_jsonb(s) from public.validation_qualified_evidence_snapshots s where s.promotion_id=qualified.id)
      is distinct from before_snapshot then
    raise exception 'Correction altered qualified history';
  end if;
  if public.validation_b43_read_current_evidence(qualified.canonical_problem_id)
    is distinct from '{"complete":true,"observations":[]}'::jsonb then
    raise exception 'Withheld qualified evidence became available';
  end if;
  if exists (
    select from unnest(array['anon','authenticated','service_role','authenticator']) r
    where has_function_privilege(r, 'public.validation_b43_read_current_evidence(uuid)', 'execute')
      or has_table_privilege(r, 'public.validation_evidence_source_restrictions', 'select')
      or has_table_privilege(r, 'public.validation_evidence_consumption_authority', 'select')
  ) then
    raise exception 'A runtime role can read private trust state';
  end if;
end;
$$;
rollback;
