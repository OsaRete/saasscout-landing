-- Disposable databases only. All grants, policy edits and synthetic rows roll back.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL plpgsql.check_asserts=on;
CREATE OR REPLACE FUNCTION weekly_private.instant() RETURNS timestamptz LANGUAGE sql VOLATILE
SET search_path=pg_catalog,pg_temp AS $$ SELECT '2035-01-01 07:20Z'::timestamptz $$;
DO $$
DECLARE fn record; e public.weekly_editorial_editions;
  plan jsonb:='[{"beat":"a","host":"a.example.org"},{"beat":"a","host":"b.example.net"}]';
  deploy text:='dpl_fixture'; monday date:='2035-01-01';
BEGIN
  ASSERT (SELECT count(*) FROM supabase_migrations.schema_migrations)=69;
  ASSERT NOT has_schema_privilege('service_role','weekly_private','USAGE');
  ASSERT NOT has_schema_privilege('authenticated','weekly_private','USAGE');
  ASSERT NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='weekly_private'::regnamespace AND relkind='r' AND NOT relrowsecurity);
  FOR fn IN SELECT p.oid,p.proname,p.prosecdef,pg_get_userbyid(p.proowner) AS owner,p.proconfig FROM pg_proc p
    WHERE pronamespace='public'::regnamespace AND proname IN ('weekly_review_ticket','weekly_owner_review','weekly_confirm_review',
    'weekly_reader_status','weekly_phase_event','weekly_begin','weekly_editorial_dispatch','weekly_document_allowed','weekly_record_step',
    'weekly_receipt','weekly_finalize','weekly_release','weekly_editorial_archive') LOOP
    ASSERT fn.owner='postgres' AND fn.prosecdef AND fn.proconfig @> ARRAY['search_path=pg_catalog, pg_temp'],fn.proname;
    ASSERT NOT has_function_privilege('anon',fn.oid,'EXECUTE'),fn.proname;
    ASSERT has_function_privilege('authenticated',fn.oid,'EXECUTE')=(fn.proname IN ('weekly_reader_status','weekly_confirm_review','weekly_editorial_archive')),fn.proname;
    ASSERT has_function_privilege('service_role',fn.oid,'EXECUTE')=(fn.proname NOT IN ('weekly_reader_status','weekly_confirm_review','weekly_editorial_archive')),fn.proname;
  END LOOP;
  ASSERT NOT has_function_privilege('service_role','weekly_editorial_claim(timestamptz)','EXECUTE');
  ASSERT NOT has_function_privilege('service_role','weekly_editorial_complete(uuid,int,jsonb,text)','EXECUTE');
  ASSERT NOT has_table_privilege('service_role','weekly_editorial_editions','UPDATE');
  ASSERT NOT has_table_privilege('authenticated','weekly_editorial_editions','SELECT');
  UPDATE application_spending_policy SET enabled=true,weekly_max_executions=2,max_concurrent=4,weekly_serpapi_requests=8,
    weekly_openrouter_requests=10,total_requests=1227,serpapi_requests=614,openrouter_requests=613,search_requests=614;
  INSERT INTO weekly_private.cycles(period,deployment,plan,model_limit,expires_at) VALUES
    (monday,deploy,plan||plan||plan,2,'2035-01-01 19:00Z'),(monday+7,deploy,plan||plan||plan,2,'2035-01-08 19:00Z');
  ASSERT NOT EXISTS(SELECT FROM weekly_begin(monday,deploy,plan,'[]'));
  ASSERT NOT EXISTS(SELECT FROM weekly_begin(monday,'dpl_mismatch',plan||plan||plan,'[]'));
  SELECT * INTO STRICT e FROM weekly_begin(monday,deploy,plan||plan||plan,'[]');
  ASSERT NOT weekly_document_allowed(e.id,1,1,'https://a.example.org/');
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  ASSERT NOT weekly_editorial_dispatch(e.id,2,'serpapi',1);
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'openrouter',1);
  -- One unrelated active slot at concurrency one must prevent a Weekly debit.
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at) VALUES
    ('f0130000-0000-4000-8000-000000000099','wi013-busy@example.test','authenticated','authenticated',now());
  INSERT INTO application_provider_reservations(user_id,workflow,request_id,provider,slot,dispatched_at)
    VALUES('f0130000-0000-4000-8000-000000000099','discovery','synthetic-busy','openrouter',1,now());
  UPDATE application_spending_policy SET max_concurrent=1;
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',1);
  UPDATE application_spending_policy SET max_concurrent=4;
  ASSERT weekly_editorial_dispatch(e.id,1,'serpapi',1);
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',1);
  ASSERT NOT weekly_record_step(e.id,1,'serpapi',1,'{}',false);
  ASSERT weekly_receipt(e.id,1,'serpapi',1,'123456789000000000000001');
  ASSERT weekly_editorial_finish(e.id,'serpapi',1);
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  ASSERT weekly_record_step(e.id,1,'serpapi',1,'{}',false);
  UPDATE application_spending_policy SET total_requests=9;
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  UPDATE application_spending_policy SET total_requests=1227,search_requests=7;
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  UPDATE application_spending_policy SET search_requests=614,serpapi_requests=7;
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  UPDATE application_spending_policy SET serpapi_requests=614;
  ASSERT weekly_editorial_dispatch(e.id,1,'serpapi',2);
  ASSERT weekly_receipt(e.id,1,'serpapi',2,'123456789000000000000002');
  ASSERT weekly_editorial_finish(e.id,'serpapi',2);
  ASSERT NOT weekly_record_step(e.id,1,'serpapi',2,'{}',true);
  ASSERT weekly_record_step(e.id,1,'serpapi',2,'{}',false);
  -- Two used plus six earmarked consumes the complete Weekly limit of eight.
  ASSERT NOT weekly_editorial_dispatch(e.id,1,'serpapi',3);
  BEGIN
    PERFORM weekly_finalize(e.id,1,NULL,NULL,NULL);
    RAISE EXCEPTION 'Unexpected successful coverage';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='Incomplete acquisition'; END;
  ASSERT weekly_finalize(e.id,1,NULL,'budget','budget')='budget';
  ASSERT NOT EXISTS(SELECT FROM weekly_begin(monday,deploy,plan||plan||plan,'[]'));
  ASSERT weekly_release(deploy,true)='publication_unauthorized';
  UPDATE weekly_private.cycles SET revoked=true WHERE period=monday;
  ASSERT weekly_release(deploy,true)='publication_unauthorized';
  SET LOCAL ROLE service_role;
  BEGIN
    INSERT INTO operational_events(workflow,event_type,status,request_id)
      VALUES('weekly_intelligence','coverage_policy_authorized','completed',e.id::text);
    RAISE EXCEPTION 'Service forged a policy event';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
END;
$$;
ROLLBACK;
