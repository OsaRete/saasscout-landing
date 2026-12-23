\set ON_ERROR_STOP on
BEGIN;

INSERT INTO auth.users (id, email, aud, role, email_confirmed_at) VALUES
  ('f7200000-0000-4000-8000-000000000001', 'quota-one@example.test', 'authenticated', 'authenticated', now()),
  ('f7200000-0000-4000-8000-000000000002', 'quota-two@example.test', 'authenticated', 'authenticated', now());
INSERT INTO public.application_beta_release (singleton, open_free_beta) VALUES (true,true)
  ON CONFLICT (singleton) DO UPDATE SET open_free_beta=true;

DO $$
DECLARE
  founder constant uuid := 'f7200000-0000-4000-8000-000000000001';
  other constant uuid := 'f7200000-0000-4000-8000-000000000002';
  first_key constant uuid := 'f7200000-0000-4000-8000-000000000003';
  subjects uuid[] := '{}';
  hypotheses uuid[] := '{}';
  i integer;
  method text;
  created jsonb;
  replay jsonb;
  root_id uuid;
BEGIN
  IF has_function_privilege('authenticated','public.validation_experiment_remaining(uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.validation_create_experiment_idempotent(uuid,uuid,uuid,text,jsonb,text,jsonb,jsonb,text,uuid,uuid)','EXECUTE')
  THEN RAISE EXCEPTION 'Quota commands must not be directly accessible to founders'; END IF;

  SET LOCAL ROLE service_role;
  FOR i IN 1..3 LOOP
    created := public.validation_create_subject(CASE WHEN i=3 THEN other ELSE founder END,'user_entered','Fixture','{}');
    subjects := array_append(subjects,(created->>'id')::uuid);
    created := public.validation_create_hypothesis(CASE WHEN i=3 THEN other ELSE founder END,
      subjects[i],'segment','problem','behavior',NULL,'["support"]','["contradict"]','["inconclusive"]','["in scope"]','["out of scope"]');
    hypotheses := array_append(hypotheses,(created #>> '{version,id}')::uuid);
  END LOOP;

  FOREACH method IN ARRAY ARRAY['customer_interview','survey','landing_waitlist','interactive_prototype','external_mvp','commercial_intent'] LOOP
    created := public.validation_create_experiment_idempotent(founder,subjects[1],hypotheses[1],method,
      '["audience"]','method','{}','[]','identified_with_explicit_consent',NULL,
      CASE WHEN method='survey' THEN first_key ELSE gen_random_uuid() END);
    root_id := (created #>> '{experiment,id}')::uuid;

    -- A version of the same root/method is not another experiment.
    PERFORM public.validation_append_experiment_version(founder,root_id,hypotheses[1],method,
      '["audience"]','updated method','{}','[]','identified_with_explicit_consent');
    IF (public.validation_experiment_remaining(founder)->>method)::integer <> 1 THEN
      RAISE EXCEPTION 'An experiment version changed quota for %', method;
    END IF;
    UPDATE public.validation_experiments SET visibility='archived', archived_at=now() WHERE id=root_id;

    -- Another study uses the same account-wide allowance.
    PERFORM public.validation_create_experiment(founder,subjects[2],hypotheses[2],method,
      '["audience"]','method','{}','[]','identified_with_explicit_consent');
    IF (public.validation_experiment_remaining(founder)->>method)::integer <> 0
      OR (public.validation_experiment_remaining(other)->>method)::integer <> 2
    THEN RAISE EXCEPTION 'Allowance was recycled or mixed across founders for %', method; END IF;

    BEGIN
      PERFORM public.validation_create_experiment(founder,subjects[1],hypotheses[1],method,
        '["audience"]','method','{}','[]','identified_with_explicit_consent');
      RAISE EXCEPTION 'A third experiment was admitted for %', method;
    EXCEPTION WHEN SQLSTATE 'PVA01' THEN NULL;
    END;

    IF method='survey' THEN
      replay := public.validation_create_experiment_idempotent(founder,subjects[1],hypotheses[1],method,
        '["audience"]','method','{}','[]','identified_with_explicit_consent',NULL,first_key);
      IF (replay #>> '{experiment,id}')::uuid IS DISTINCT FROM root_id THEN
        RAISE EXCEPTION 'Exact retry did not return the original experiment';
      END IF;
      BEGIN
        PERFORM public.validation_create_experiment_idempotent(founder,subjects[1],hypotheses[1],method,
          '["different"]','method','{}','[]','identified_with_explicit_consent',NULL,first_key);
        RAISE EXCEPTION 'A changed replay was accepted';
      EXCEPTION WHEN SQLSTATE 'PVA02' THEN NULL;
      END;
    END IF;
  END LOOP;

  BEGIN
    PERFORM public.validation_append_experiment_version(founder,root_id,hypotheses[1],'survey',
      '["audience"]','method','{}','[]','identified_with_explicit_consent');
    RAISE EXCEPTION 'A cross-method version bypassed the allowance';
  EXCEPTION WHEN SQLSTATE 'PVA01' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.validation_experiments WHERE id=root_id;
    RAISE EXCEPTION 'Deleting an experiment released quota';
  EXCEPTION WHEN SQLSTATE '55000' OR foreign_key_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM public.validation_experiments WHERE owner_id=founder) <> 12 THEN
    RAISE EXCEPTION 'Expected exactly 12 logical experiment roots';
  END IF;
  RESET ROLE;
END;
$$;

INSERT INTO public.application_spending_policy
  (singleton,enabled,total_requests,openrouter_requests,serpapi_requests,search_requests,user_ai_requests,
   user_search_requests,max_concurrent,weekly_max_executions,weekly_openrouter_requests,weekly_serpapi_requests)
VALUES (true,true,8,4,4,4,4,2,2,1,2,2)
ON CONFLICT (singleton) DO UPDATE SET enabled=true,total_requests=8,openrouter_requests=4,serpapi_requests=4,
  search_requests=4,user_ai_requests=4,user_search_requests=2,max_concurrent=2,weekly_max_executions=1,weekly_openrouter_requests=2,weekly_serpapi_requests=2;

-- Synthetic Monday inside this accounting month. ROLLBACK restores the real clock.
CREATE OR REPLACE FUNCTION weekly_private.instant() RETURNS timestamptz LANGUAGE sql VOLATILE
SET search_path=pg_catalog,pg_temp AS $$
  SELECT (date_trunc('week',date_trunc('month',now() AT TIME ZONE 'UTC')+interval '6 days')
    +interval '7 hours 5 minutes') AT TIME ZONE 'UTC'
$$;
INSERT INTO weekly_private.cycles(period,deployment,plan,model_limit,expires_at)
VALUES ((weekly_private.instant() AT TIME ZONE 'UTC')::date,'dpl_fixture',
  '[{"host":"a.example.org"},{"host":"b.example.org"}]',2,weekly_private.instant()+interval '6 hours');
DO $$
DECLARE
  founder constant uuid := 'f7200000-0000-4000-8000-000000000001';
  edition uuid;
  cycle weekly_private.cycles;
  provider text;
BEGIN
  SELECT * INTO STRICT cycle FROM weekly_private.cycles WHERE deployment='dpl_fixture';
  SET LOCAL ROLE service_role;
  SELECT id INTO STRICT edition FROM public.weekly_begin(cycle.period,cycle.deployment,cycle.plan,cycle.documents);
  IF NOT public.application_reserve_provider(founder,'scan','valid-scan','openrouter',2)
    OR public.application_reserve_provider(founder,'discovery','over-share','openrouter',1)
    OR NOT public.application_reserve_provider(founder,'discovery','valid-search','serpapi',2)
    OR public.application_reserve_provider(founder,'discovery','over-search','serpapi',1)
  THEN RAISE EXCEPTION 'The founder cap did not protect Weekly capacity'; END IF;
  FOREACH provider IN ARRAY ARRAY['serpapi','openrouter'] LOOP
    FOR slot IN 1..2 LOOP
      IF NOT public.weekly_editorial_dispatch(edition,1,provider,slot)
        OR NOT public.weekly_receipt(edition,1,provider,slot,
          CASE WHEN provider='serpapi' THEN lpad(slot::text,24,'0') ELSE 'gen-fixture-'||slot END)
        OR NOT public.weekly_editorial_finish(edition,provider,slot)
        OR NOT public.weekly_record_step(edition,1,provider,slot,
          CASE WHEN provider='serpapi' THEN ARRAY['context'] ELSE ARRAY[]::text[] END,false)
      THEN RAISE EXCEPTION 'The founder cap did not protect Weekly % slot %',provider,slot; END IF;
    END LOOP;
  END LOOP;
END;
$$;
RESET ROLE;

ROLLBACK;
