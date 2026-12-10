\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  name text;
  role_name text;
  edition uuid;
  second uuid;
  retry_count integer;
  editor constant uuid := 'f5050000-0000-4000-8000-000000000098';
  founder constant uuid := 'f5050000-0000-4000-8000-000000000099';
  month_start constant timestamptz := date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  period_time constant timestamptz := '2031-01-06T07:05:00Z';
BEGIN
  IF current_database() NOT IN ('postgres','beta05_populated')
    OR NOT EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = '20261128170349')
  THEN RAISE EXCEPTION 'Unexpected BETA-05 migration ledger'; END IF;
  FOREACH name IN ARRAY ARRAY['problem_intelligence','opportunity_intelligence','weekly_reports','weekly_niches'] LOOP
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(role_name,'public.' || name,'SELECT') THEN RAISE EXCEPTION 'Quarantine was changed on %',name; END IF;
    END LOOP;
  END LOOP;
  IF has_table_privilege('authenticated','public.weekly_editorial_editions','SELECT')
    OR has_table_privilege('service_role','public.weekly_editorial_editions','UPDATE')
    OR has_table_privilege('service_role','public.application_beta_release','UPDATE')
    OR has_function_privilege('service_role','public.claim_weekly_intelligence_run(uuid,timestamptz,timestamptz,text,timestamptz)','EXECUTE')
    OR has_function_privilege('anon','public.weekly_editorial_archive(date)','EXECUTE')
    OR has_function_privilege('authenticated','public.weekly_editorial_reader_eligible()','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.weekly_editorial_archive(date)','EXECUTE')
    OR has_function_privilege('authenticated','public.weekly_editorial_claim(timestamptz)','EXECUTE')
    OR has_function_privilege('authenticated','public.weekly_editorial_publish(timestamptz)','EXECUTE')
    OR has_function_privilege('authenticated','public.weekly_editorial_resolve(uuid,uuid)','EXECUTE')
    OR has_function_privilege('service_role','public.application_dispatch_founder_provider(uuid,text,text,text,integer)','EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected Weekly privilege'; END IF;
  UPDATE public.application_spending_policy SET enabled=true,weekly_max_executions=2,
    total_requests=10000,openrouter_requests=10000,serpapi_requests=10000,search_requests=10000,max_concurrent=10000,
    weekly_serpapi_requests=10000,weekly_openrouter_requests=10000;
  SELECT id INTO edition FROM public.weekly_editorial_claim(period_time);
  IF edition IS NULL OR EXISTS (SELECT 1 FROM public.weekly_editorial_claim(period_time + interval '7 days')) THEN
    RAISE EXCEPTION 'Expected exactly one live system claim across periods';
  END IF;
  UPDATE public.weekly_editorial_editions SET lease_until = clock_timestamp() - interval '1 second' WHERE id=edition;
  SELECT id,attempt INTO second,retry_count FROM public.weekly_editorial_claim(period_time);
  IF second IS DISTINCT FROM edition OR retry_count <> 2
    OR public.weekly_editorial_complete(edition,1,'{}',NULL)
    OR public.weekly_editorial_dispatch(edition,1,'serpapi',1)
  THEN RAISE EXCEPTION 'Uncharged stale work did not recover with lease fencing'; END IF;
  IF NOT public.weekly_editorial_dispatch(edition,2,'serpapi',1)
    OR public.weekly_editorial_dispatch(edition,2,'serpapi',1)
    OR public.weekly_editorial_dispatch(edition,2,'x',1)
    OR public.weekly_editorial_dispatch(edition,2,'serpapi',3)
  THEN RAISE EXCEPTION 'Dispatch uniqueness or provider hard caps were violated'; END IF;
  UPDATE public.weekly_editorial_editions SET lease_until = clock_timestamp() - interval '1 second' WHERE id=edition;
  IF EXISTS (SELECT 1 FROM public.weekly_editorial_claim(period_time)) THEN
    RAISE EXCEPTION 'Charged stale work was reclaimed';
  END IF;
  IF (SELECT state FROM public.weekly_editorial_editions WHERE id=edition) <> 'withheld' OR
    NOT EXISTS (SELECT 1 FROM public.application_provider_reservations WHERE weekly_edition_id=edition AND user_id IS NULL AND dispatched_at IS NOT NULL AND finished_at IS NULL)
  THEN RAISE EXCEPTION 'Charged stale work was reclaimed or settled'; END IF;
  SELECT id INTO second FROM public.weekly_editorial_claim(period_time + interval '7 days');
  IF second IS NULL OR NOT public.weekly_editorial_complete(second,1,
    '{"version":1,"opportunities":[{"key":"invoice-reconciliation"}]}'::jsonb,NULL)
  THEN RAISE EXCEPTION 'Expected a ready edition'; END IF;
  IF to_regprocedure('public.guard_weekly_editorial_approval()') IS NOT NULL THEN
    INSERT INTO auth.users (id,email,aud,role,email_confirmed_at)
      VALUES (editor,'beta05-editor@example.test','authenticated','authenticated',now());
    INSERT INTO public.application_user_access (user_id,access_role,owner_administrator)
      VALUES (editor,'beta_member',true);
    INSERT INTO public.operational_events (workflow,event_type,status,user_id,request_id,safe_metadata)
      SELECT 'weekly_intelligence','editorial_approved','completed',editor,id::text,
        jsonb_build_object('attempt',attempt,'contentSha256',encode(sha256(convert_to(content::text,'UTF8')),'hex'))
      FROM public.weekly_editorial_editions WHERE id=second;
  END IF;
  IF public.weekly_editorial_publish(period_time + interval '7 days 1 hour') IS NOT NULL OR
    public.weekly_editorial_publish(period_time + interval '7 days 2 hours') IS DISTINCT FROM second OR
    public.weekly_editorial_publish(period_time + interval '7 days 3 hours') IS NOT NULL OR
    public.weekly_editorial_complete(second,1,NULL,'quality')
  THEN RAISE EXCEPTION 'Early, duplicate, or mutable publication'; END IF;

  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES(founder,'beta05-budget-isolation@example.test','authenticated','authenticated',now());
  UPDATE public.application_beta_release SET open_free_beta=true;
  SELECT id INTO second FROM public.weekly_editorial_claim(period_time + interval '14 days');
  UPDATE public.application_spending_policy SET weekly_serpapi_requests=0,
    user_search_requests=10000, user_ai_requests=10000;
  IF public.weekly_editorial_dispatch(second,1,'serpapi',1)
    OR NOT public.application_reserve_provider(founder,'discovery','beta05-interactive-search','serpapi',1)
    OR public.application_reserve_provider(founder,'weekly','beta05-legacy-weekly','serpapi',1)
    OR public.application_dispatch_provider(founder,'weekly','beta05-legacy-weekly','serpapi',1)
  THEN RAISE EXCEPTION 'Weekly limits or legacy containment interfered with interactive spending'; END IF;
  UPDATE public.application_spending_policy SET weekly_serpapi_requests=10000,
    total_requests=(SELECT count(*) FROM public.application_provider_reservations WHERE reserved_at >= month_start);
  IF public.weekly_editorial_dispatch(second,1,'serpapi',1)
    OR EXISTS (SELECT 1 FROM public.application_provider_reservations WHERE weekly_edition_id=second)
  THEN RAISE EXCEPTION 'System Weekly bypassed the shared global request limit'; END IF;
END $$;
ROLLBACK;
