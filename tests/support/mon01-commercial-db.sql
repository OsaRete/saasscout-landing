-- Run with psql only against a disposable MON-01.1 Supabase database.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL plpgsql.check_asserts = on;

UPDATE public.application_beta_release SET open_free_beta=true;
UPDATE public.application_spending_policy SET enabled=true, total_requests=2000,
  openrouter_requests=800, serpapi_requests=800, x_requests=400, search_requests=1200,
  user_ai_requests=12, user_search_requests=12, max_concurrent=4,
  weekly_openrouter_requests=10, weekly_serpapi_requests=10;

DO $$
DECLARE
  founder uuid;
  owner_id uuid;
  target uuid;
  subject uuid;
  hypothesis uuid;
  root uuid;
  request_id uuid;
  scan_id uuid;
  key text;
  plan text;
  method text;
  result jsonb;
  catalog jsonb;
  admission record;
  starts timestamptz := now() - interval '1 day';
  finishes timestamptz := starts + interval '31 days';
  monthly integer;
  lifetime integer;
BEGIN
  FOR plan,monthly,lifetime IN VALUES ('free',3,2), ('starter',15,10), ('pro',40,30) LOOP
    founder := gen_random_uuid();
    INSERT INTO auth.users(id,email,aud,role,email_confirmed_at,raw_user_meta_data)
      VALUES(founder,plan||'@mon01.example.test','authenticated','authenticated',now(),
        '{"plan":"pro","owner_administrator":true,"scan_limit":1000}');
    UPDATE public.user_profiles SET plan='pro' WHERE user_id=founder;

    SET LOCAL ROLE service_role;
    catalog := public.application_commercial_catalog();
    ASSERT (catalog->plan->>'monthly_price_minor')::integer =
      CASE plan WHEN 'free' THEN 0 WHEN 'starter' THEN 1900 ELSE 3900 END, 'Price';
    ASSERT catalog->plan->>'currency' = 'USD' AND NOT (catalog->plan->>'public_purchase_available')::boolean;
    ASSERT catalog->'unknown' IS NULL AND (catalog->plan->>'validation_limit')::integer = lifetime;
    ASSERT public.application_commercial_entitlements(founder)->>'plan'='free', 'Historical plan or metadata granted paid access';

    IF plan <> 'free' THEN
      ASSERT public.application_record_paid_period(founder,starts,finishes,plan,'sub_'||plan,1,'pending',NULL)='recorded';
      ASSERT public.application_commercial_entitlements(founder)->>'plan'='free', 'Pending period granted paid access';
      ASSERT public.application_record_paid_period(founder,starts,finishes,plan,'sub_'||plan,2,'confirmed',NULL)='recorded';
    END IF;

    FOR i IN 1..monthly LOOP
      request_id := gen_random_uuid();
      ASSERT public.application_admit_discovery_details(founder,request_id)=jsonb_build_object('status','admitted','plan',plan),
        plan||' Discovery slot '||i;
      ASSERT public.application_admit_discovery(founder,request_id)='already_admitted';
      key := encode(sha256(convert_to(plan||i,'UTF8')),'hex');
      SELECT * INTO STRICT admission FROM public.accept_scan_request_v2(founder,key,'Market','Audience','Region','Research');
      ASSERT admission.accepted AND admission.disposition='created', plan||' Scan slot '||i;
      scan_id := admission.scan_id;
      SELECT * INTO STRICT admission FROM public.accept_scan_request_v2(founder,key,'Market','Audience','Region','Research');
      ASSERT admission.scan_id=scan_id AND admission.disposition='reused_pending';
    END LOOP;
    ASSERT public.application_admit_discovery(founder,gen_random_uuid())='limit_exceeded';
    SELECT * INTO STRICT admission FROM public.accept_scan_request_v2(founder,repeat('f',64),'Market','Audience','Region','Other evidence');
    ASSERT admission.rejection_code='scan_limit_exceeded';
    SELECT * INTO STRICT admission FROM public.accept_scan_request(founder,'Different','Audience','Region','Research');
    ASSERT admission.rejection_code='scan_limit_exceeded', 'Legacy Scan quota bypass';

    result := public.application_commercial_entitlements(founder);
    ASSERT result->>'plan'=plan AND NOT (result->>'isOwnerAdministrator')::boolean;
    ASSERT (result#>>'{scan,limit}')::integer=monthly AND (result#>>'{scan,used}')::integer=monthly;
    ASSERT (result#>>'{discovery,limit}')::integer=monthly AND (result#>>'{discovery,remaining}')::integer=0;

    subject := (public.validation_create_subject(founder,'user_entered','Quota fixture','{}')->>'id')::uuid;
    hypothesis := (public.validation_create_hypothesis(founder,subject,'segment','problem','behavior',NULL,
      '["support"]','["contradict"]','["inconclusive"]','[]','[]') #>> '{version,id}')::uuid;
    FOREACH method IN ARRAY ARRAY['customer_interview','survey','landing_waitlist','interactive_prototype','external_mvp','commercial_intent'] LOOP
      FOR i IN 1..lifetime LOOP
        request_id := gen_random_uuid();
        result := public.validation_create_experiment_idempotent(founder,subject,hypothesis,method,'["audience"]',
          'method','{}','[]','identified_with_explicit_consent',NULL,request_id);
        root := (result #>> '{experiment,id}')::uuid;
        ASSERT result=public.validation_create_experiment_idempotent(founder,subject,hypothesis,method,'["audience"]',
          'method','{}','[]','identified_with_explicit_consent',NULL,request_id);
      END LOOP;
      UPDATE public.validation_experiments SET visibility='archived',archived_at=now() WHERE id=root;
      PERFORM public.validation_append_experiment_version(founder,root,hypothesis,method,'["audience"]',
        'updated','{}','[]','identified_with_explicit_consent');
      ASSERT (public.validation_experiment_remaining(founder)->>method)::integer=0;
      BEGIN
        PERFORM public.validation_create_experiment(founder,subject,hypothesis,method,'["audience"]',
          'overflow','{}','[]','identified_with_explicit_consent');
        RAISE EXCEPTION 'Validation limit bypass';
      EXCEPTION WHEN SQLSTATE 'PVA01' THEN NULL;
      END;
      BEGIN
        DELETE FROM public.validation_experiment_versions v WHERE v.owner_id=founder AND v.experiment_id=root;
        RAISE EXCEPTION 'Experiment version could be deleted';
      EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '42501' THEN NULL;
      END;
    END LOOP;
    RAISE NOTICE '%: admissions, duplicate IDs, six cumulative methods and display agree', plan;
    RESET ROLE;
  END LOOP;

  target := founder;
  owner_id := gen_random_uuid();
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES(owner_id,'operator@mon01.example.test','authenticated','authenticated',now());
  INSERT INTO public.application_user_access(user_id,access_role,is_active,owner_administrator,unlimited_scans)
    VALUES(owner_id,'internal_tester',true,true,true);
  ASSERT (public.application_commercial_entitlements(owner_id)->>'isOwnerAdministrator')::boolean;
  ASSERT public.validation_experiment_remaining(owner_id) IS NULL;
  SET LOCAL ROLE service_role;

  BEGIN
    PERFORM public.application_record_paid_period(owner_id,starts,finishes,'pro','sub_pro',1,'confirmed',NULL);
    RAISE EXCEPTION 'Stripe subscription was linked to two accounts';
  EXCEPTION WHEN SQLSTATE '23505' THEN NULL;
  END;
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro',3,'confirmed','starter')='recorded';
  ASSERT public.application_commercial_entitlements(target)->>'plan'='pro';
  ASSERT public.application_record_paid_period(target,finishes,finishes+interval '30 days','starter','sub_pro',1,'failed',NULL)='recorded';
  RESET ROLE;
  ASSERT (SELECT plan_id FROM commercial.entitlement(target,finishes))='free', 'Failed renewal granted paid access';
  SET LOCAL ROLE service_role;
  ASSERT public.application_record_paid_period(target,finishes,finishes+interval '30 days','starter','sub_pro',2,'confirmed',NULL)='recorded';
  RESET ROLE;
  ASSERT (SELECT plan_id FROM commercial.entitlement(target,finishes-interval '1 microsecond'))='pro';
  ASSERT (SELECT plan_id FROM commercial.entitlement(target,finishes))='starter';
  ASSERT (SELECT usage_start FROM commercial.entitlement(target,finishes))=finishes, 'Renewal carried prior paid usage';
  ASSERT (SELECT plan_id FROM commercial.entitlement(target,finishes+interval '30 days'))='free';

  SET LOCAL ROLE service_role;
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro',4,'confirmed','free')='recorded';
  ASSERT public.application_commercial_entitlements(target)->>'plan'='pro', 'Scheduled cancellation ended access early';
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro',5,'revoked',NULL)='recorded';
  ASSERT public.application_commercial_entitlements(target)->>'plan'='free', 'Revocation ignored';
  ASSERT (public.application_commercial_entitlements(target)#>>'{discovery,remaining}')::integer=0, 'Revocation reset Free usage';
  PERFORM public.validation_append_experiment_version(target,root,hypothesis,'commercial_intent','["audience"]',
    'retained above downgraded allowance','{}','[]','identified_with_explicit_consent');
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro_recovered',6,'confirmed',NULL)='recorded';
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro_recovered',6,'confirmed',NULL)='duplicate';
  ASSERT public.application_record_paid_period(target,starts,finishes,'pro','sub_pro',5,'revoked',NULL)='stale';
  ASSERT public.application_admit_discovery(target,gen_random_uuid())='limit_exceeded';
  BEGIN
    PERFORM public.application_record_paid_period(target,starts+interval '1 second',finishes,'pro','sub_overlap',1,'confirmed',NULL);
    RAISE EXCEPTION 'Resubscription manufactured a new allowance';
  EXCEPTION WHEN SQLSTATE '23P01' THEN NULL;
  END;
  PERFORM public.application_manage_user(owner_id,target,'suspend');
  ASSERT public.application_commercial_entitlements(target)->>'status'='restricted';
  ASSERT public.application_admit_discovery(target,gen_random_uuid())='account_denied';
  ASSERT NOT public.application_reserve_provider(target,'discovery','suspended','openrouter',1);
  BEGIN
    PERFORM public.accept_scan_request_v2(target,repeat('b',64),'Market','Audience','Region','Research');
    RAISE EXCEPTION 'Paid Scan bypassed suspension';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  PERFORM public.application_manage_user(owner_id,target,'reactivate');
  ASSERT public.application_commercial_entitlements(target)->>'plan'='pro';
  RESET ROLE;

  FOREACH method IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    ASSERT NOT has_table_privilege(method,'commercial.paid_periods','INSERT');
    ASSERT NOT has_table_privilege(method,'commercial.paid_periods','UPDATE');
    IF method <> 'service_role' THEN
      ASSERT NOT has_function_privilege(method,
        'public.application_record_paid_period(uuid,timestamptz,timestamptz,text,text,bigint,text,text)','EXECUTE');
      ASSERT NOT has_function_privilege(method,'public.application_commercial_entitlements(uuid)','EXECUTE');
      ASSERT NOT has_function_privilege(method,'public.application_commercial_catalog()','EXECUTE');
      ASSERT NOT has_function_privilege(method,'public.application_admit_discovery_details(uuid,uuid)','EXECUTE');
    END IF;
  END LOOP;
  RAISE NOTICE 'Lifecycle, boundary, replay, suspension and grants verified';
END;
$$;

DO $$
DECLARE
  founder uuid := gen_random_uuid();
  starts timestamptz := statement_timestamp() - interval '1 second';
  finishes timestamptz := starts + interval '30 days';
  reservation_id uuid;
BEGIN
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES(founder,'continuity@mon01.example.test','authenticated','authenticated',now());
  PERFORM set_config('request.jwt.claim.sub',founder::text,true);

  FOR attempt IN 1..3 LOOP
    reservation_id := gen_random_uuid();
    ASSERT public.application_admit_discovery(founder,reservation_id)='admitted';
    FOR ordinal IN 1..4 LOOP
      ASSERT public.application_reserve_provider(founder,'discovery',reservation_id||':'||ordinal,'serpapi',1);
    END LOOP;
    ASSERT NOT public.application_reserve_provider(founder,'discovery',reservation_id||':1','x',1),
      'Optional X consumed search slots needed for primary Discovery';
  END LOOP;
  ASSERT commercial.provider_limit(founder,'serpapi',12,starts)=12;
  ASSERT public.application_record_paid_period(founder,starts,finishes,'starter','sub_upgrade',1,'confirmed',NULL)='recorded';
  -- Existing attempts fall deterministically inside the initial paid usage window.
  ASSERT (public.application_commercial_entitlements(founder)#>>'{discovery,used}')::integer=3;
  ASSERT public.application_record_paid_period(founder,starts,finishes,'pro','sub_upgrade',2,'confirmed',NULL)='recorded';
  ASSERT (public.application_commercial_entitlements(founder)#>>'{discovery,remaining}')::integer=37;
  ASSERT commercial.provider_limit(founder,'openrouter',12,starts)=132;
  ASSERT commercial.provider_limit(founder,'serpapi',12,starts)=212;
  ASSERT commercial.provider_limit(founder,'serpapi',0,starts)=0;
  ASSERT commercial.provider_limit(founder,'serpapi',12,finishes-interval '1 microsecond')=212;
  ASSERT commercial.provider_limit(founder,'serpapi',12,date_trunc('month',finishes,'UTC')+interval '32 days')=12;

  FOR slot IN 1..4 LOOP
    ASSERT public.application_reserve_provider(founder,'discovery','transit-'||slot,'openrouter',1);
    ASSERT public.application_dispatch_provider(founder,'discovery','transit-'||slot,'openrouter',1);
  END LOOP;
  ASSERT public.application_reserve_provider(founder,'discovery','transit-5','openrouter',1);
  ASSERT NOT public.application_dispatch_provider(founder,'discovery','transit-5','openrouter',1);
  ASSERT public.application_finish_provider(founder,'discovery','transit-1','openrouter',1);
  ASSERT NOT public.application_dispatch_provider(founder,'discovery','transit-1','openrouter',1);
  ASSERT public.application_dispatch_provider(founder,'discovery','transit-5','openrouter',1);

  -- A small global ceiling continues to fence a paid founder and protect Weekly.
  UPDATE public.application_spending_policy SET openrouter_requests=15;
  ASSERT NOT public.application_reserve_provider(founder,'discovery','weekly-protected','openrouter',1);
  RAISE NOTICE 'Free search allocation, paid UTC budgets, and dispatch protection verified';
END;
$$;

DO $$
DECLARE
  founder uuid := gen_random_uuid();
  first_start constant timestamptz := '2027-12-31T18:00Z';
  boundary constant timestamptz := '2028-01-31T18:00Z';
  leap_end constant timestamptz := '2028-02-29T18:00Z';
BEGIN
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES(founder,'leap@mon01.example.test','authenticated','authenticated',now());
  INSERT INTO public.application_discovery_admissions(user_id,request_id,admitted_at)
    VALUES(founder,gen_random_uuid(),'2027-12-16T18:00Z'),
          (founder,gen_random_uuid(),'2028-01-05T18:00Z'),
          (founder,gen_random_uuid(),boundary);

  ASSERT public.application_record_paid_period(founder,first_start-interval '1 hour',boundary-interval '1 hour',
    'starter','sub_abandoned',1,'pending',NULL)='recorded';
  ASSERT public.application_record_paid_period(founder,first_start,boundary,'starter','sub_calendar',1,'confirmed',NULL)='recorded';
  BEGIN
    PERFORM public.application_record_paid_period(founder,first_start-interval '1 hour',boundary-interval '1 hour',
      'starter','sub_abandoned',2,'confirmed',NULL);
    RAISE EXCEPTION 'Late confirmation overlapped an already verified period';
  EXCEPTION WHEN SQLSTATE '23P01' THEN NULL;
  END;
  ASSERT public.application_record_paid_period(founder,boundary,leap_end,'pro','sub_calendar',1,'confirmed',NULL)='recorded';
  ASSERT (SELECT plan_id FROM commercial.entitlement(founder,first_start-interval '1 microsecond'))='free';
  ASSERT (SELECT plan_id FROM commercial.entitlement(founder,first_start))='starter';
  ASSERT (SELECT plan_id FROM commercial.entitlement(founder,'2028-01-01T00:00Z'))='starter';
  ASSERT (SELECT commercial.admissions_used(founder,'discovery',usage_start,period_end)
    FROM commercial.entitlement(founder,boundary-interval '1 microsecond'))=2;
  ASSERT (SELECT commercial.admissions_used(founder,'discovery',usage_start,period_end)
    FROM commercial.entitlement(founder,boundary))=1;
  ASSERT (SELECT plan_id FROM commercial.entitlement(founder,leap_end))='free';
  ASSERT commercial.provider_limit(founder,'openrouter',12,boundary)=177;
  ASSERT commercial.provider_limit(founder,'serpapi',12,boundary)=287;
  ASSERT commercial.provider_limit(founder,'serpapi',12,'2028-02-01T00:00Z')=212;
  RAISE NOTICE 'UTC month/year rollover, leap renewal, half-open accounting and overlapping provider capacity verified';
END;
$$;

ROLLBACK;
