-- Run as the local fixture database owner at the accepted 56-migration baseline.
\set ON_ERROR_STOP on
do $$
declare
  founder constant uuid := 'b04a0000-0000-4000-8000-000000000001';
  subject jsonb;
  hypothesis jsonb;
  experiment uuid;
  plan uuid;
begin
  if (select count(*) from supabase_migrations.schema_migrations) <> 56
    or (select max(version) from supabase_migrations.schema_migrations) <> '20261127180000' then
    raise exception 'Wrong upgrade fixture ledger';
  end if;
  insert into auth.users (
    id, instance_id, email, aud, role, email_confirmed_at, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    raw_app_meta_data, raw_user_meta_data
  ) values (
    founder, '00000000-0000-0000-0000-000000000000', 'b04-upgrade-founder@example.test',
    'authenticated', 'authenticated', now(), now(), now(), '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{}'
  );
  subject := public.validation_create_subject(founder, 'user_entered', 'BETA-04 survey upgrade fixture', '{}');
  hypothesis := public.validation_create_hypothesis(
    founder, (subject->>'id')::uuid, 'Operators', 'Weekly reporting is slow',
    'Two exports are reconciled manually', null, '["Reports routinely delayed"]',
    '["Reports ready automatically"]', '["Has not handled reports"]', '[]', '[]'
  );
  experiment := (public.validation_create_experiment(
    founder, (subject->>'id')::uuid, (hypothesis->'version'->>'id')::uuid, 'survey',
    '["Operators"]', 'Local survey', '{}', '[]', 'anonymous_notes'
  )->'version'->>'id')::uuid;
  perform public.validation_transition_experiment_version(founder, experiment, 'draft', 'ready');
  perform public.validation_transition_experiment_version(founder, experiment, 'ready', 'running');
  plan := (public.validation_create_survey_plan(
    founder, experiment, 'Upgrade questionnaire', 'Investigate a weekly workflow',
    '[{"questionRef":"manual_note","prompt":"What happens?","type":"short_text","required":true},
      {"questionRef":"hours_spent","prompt":"How many hours?","type":"number","required":false,"min":0,"max":10}]'
  )->>'id')::uuid;
  perform public.validation_publish_survey(founder, plan, repeat('a',64));
  perform public.validation_submit_public_survey(
    repeat('a',64), 'beta04-upgrade-first', repeat('b',64),
    '[{"questionRef":"manual_note","value":"Synthetic manual review."},{"questionRef":"hours_spent","value":2.5}]',
    repeat('c',64), 'survey-participation-v1'
  );
  if (select count(*) from public.validation_survey_answers where owner_id=founder) <> 2 then
    raise exception 'Historical survey fixture did not persist';
  end if;
end;
$$;
