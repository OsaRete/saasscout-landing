-- Run only against an independently verified disposable BETA-04 fixture.
\set ON_ERROR_STOP on
begin;
do $$
declare
  founder constant uuid := 'b04a0000-0000-4000-8000-000000000001';
  stranger constant uuid := 'b04a0000-0000-4000-8000-000000000002';
  submission uuid;
  plan uuid;
  outcome jsonb;
  role_name text;
  entry record;
  table_name text;
  row_owner uuid;
  rows_remaining integer;
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> 60
    or (select max(version) from supabase_migrations.schema_migrations) <> '20261128103020'
    or (select enabled from public.application_spending_policy)
    or exists (select 1 from public.application_provider_reservations) then
    raise exception 'Fixture safety state was unexpected';
  end if;
  foreach role_name in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(role_name, 'public.validation_erase_public_response(text,uuid,uuid)', 'execute') then
      raise exception 'Runtime role has erasure authority';
    end if;
  end loop;
  foreach role_name in array array['anon', 'authenticated'] loop
    if has_function_privilege(role_name, 'public.validation_insert_founder_classification(uuid,uuid,text,text,uuid)', 'execute')
      or has_function_privilege(role_name, 'public.validation_insert_classification(uuid,uuid,text,text,text,text,uuid)', 'execute')
      or has_function_privilege(role_name, 'public.validation_survey_questionnaire_results(uuid,uuid,integer)', 'execute')
      or has_function_privilege(role_name, 'public.validation_take_owner_write_slot(uuid)', 'execute')
      or has_column_privilege(role_name, 'public.validation_interview_sessions', 'notes', 'select')
      or has_table_privilege(role_name, 'public.validation_qualified_evidence_snapshots', 'select')
      or has_table_privilege(role_name, 'public.validation_evidence_classifications', 'insert')
      or has_table_privilege(role_name, 'public.validation_owner_write_budget', 'select') then
      raise exception 'Browser role has privileged research or write access';
    end if;
  end loop;
  if has_table_privilege('service_role', 'public.validation_qualified_evidence_snapshots', 'insert')
    or has_table_privilege('service_role', 'public.validation_qualified_evidence_snapshots', 'update')
    or has_table_privilege('service_role', 'public.application_beta_release', 'update') then
    raise exception 'Accepted qualification or release privilege changed';
  end if;

  insert into auth.users (id, email, aud, role, email_confirmed_at) values
    (stranger, 'b04-db-budget@example.test', 'authenticated', 'authenticated', now());
  for attempt in 1..181 loop
    if public.validation_take_owner_write_slot(stranger) is distinct from (attempt <= 180) then
      raise exception 'Write budget admitted an incorrect number of requests';
    end if;
  end loop;
  update public.validation_owner_write_budget
  set window_started_at = window_started_at - interval '1 hour' where owner_id = stranger;
  if not public.validation_take_owner_write_slot(stranger) then
    raise exception 'Budget did not open the next window';
  end if;
  if (select commands from public.validation_owner_write_budget where owner_id = stranger) <> 1 then
    raise exception 'Budget did not reset';
  end if;

  select id, survey_plan_version_id into submission, plan
  from public.validation_survey_submissions where owner_id = founder and idempotency_key = 'beta04-upgrade-first';
  if submission is not null then
    outcome := public.validation_survey_questionnaire_results(founder, plan);
    if outcome->>'submissionCount' is distinct from '1'
      or outcome->'questions'->0->'values' is distinct from '["Synthetic manual review."]'::jsonb
      or (outcome->'questions'->1->'numbers'->>'mean')::numeric is distinct from 2.5 then
      raise exception 'Populated upgrade changed historical results';
    end if;
    if public.validation_survey_questionnaire_results(stranger, plan) is not null
      or public.validation_erase_public_response('survey', stranger, submission) then
      raise exception 'Wrong-owner survey access';
    end if;
    if not public.validation_erase_public_response('survey', founder, submission) then
      raise exception 'Scoped survey erasure failed';
    end if;
    if (public.validation_survey_questionnaire_results(founder, plan)->>'submissionCount')::int <> 0
      or exists (select 1 from public.validation_survey_answers where submission_id = submission)
      or not exists (select 1 from public.validation_survey_publications where survey_plan_version_id = plan and state = 'revoked') then
      raise exception 'Erased survey answers survived in current results or link remains usable';
    end if;
    begin
      perform public.validation_submit_public_survey(repeat('a',64), 'beta04-upgrade-first', repeat('b',64),
        '[{"questionRef":"manual_note","value":"Synthetic manual review."},{"questionRef":"hours_spent","value":2.5}]',
        repeat('c',64), 'survey-participation-v1');
      raise exception 'Revoked link allowed erased history to return';
    exception when no_data_found then null;
    end;
  end if;
  for entry in select * from (values
    ('interactive_prototype', 'validation_prototype_submissions'),
    ('external_mvp', 'validation_external_mvp_submissions'),
    ('commercial_intent', 'validation_commercial_intent_submissions')
  ) methods(method, submissions) loop
    table_name := entry.submissions;
    execute format('select owner_id, id from public.%I order by submitted_at desc limit 1', table_name)
      into row_owner, submission;
    if submission is null then
      continue;
    end if;
    if public.validation_erase_public_response(entry.method, stranger, submission)
      or not public.validation_erase_public_response(entry.method, row_owner, submission) then
      raise exception 'Scoped public feedback erasure failed for %', entry.method;
    end if;
    execute format('select count(*) from public.%I where id = $1', table_name)
      into rows_remaining using submission;
    if rows_remaining <> 0 then
      raise exception 'Erased public feedback remained present';
    end if;
    raise notice 'Verified scoped erasure for %', entry.method;
  end loop;
end;
$$;
rollback;
