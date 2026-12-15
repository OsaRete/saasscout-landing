-- Run only against a disposable database with MON-01.2 applied.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL plpgsql.check_asserts=on;

UPDATE public.application_beta_release SET open_free_beta=true;

DO $$
DECLARE
  founder uuid := gen_random_uuid();
  other_founder uuid := gen_random_uuid();
  lease uuid := gen_random_uuid();
  second_lease uuid := gen_random_uuid();
  attempt uuid;
  replacement uuid;
  realm text := 'sandbox:acct_Fixture';
  starts timestamptz := date_trunc('second',now()-interval '1 minute');
  finishes timestamptz := starts+interval '30 days';
  proofs jsonb;
  view jsonb;
  starter_proofs jsonb;
BEGIN
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at,raw_user_meta_data) VALUES
    (founder,'stripe-founder@example.test','authenticated','authenticated',now(),'{"owner_administrator":true}'),
    (other_founder,'stripe-other@example.test','authenticated','authenticated',now(),'{}');

  ASSERT NOT has_function_privilege('anon','public.application_stripe_begin(text,uuid,uuid,boolean)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.application_stripe_billing(uuid,text)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.application_stripe_commit(uuid,uuid,text,text,text,timestamptz,text,boolean,jsonb,text)','EXECUTE');
  ASSERT NOT has_table_privilege('service_role','commercial.stripe_accounts','SELECT');
  ASSERT NOT has_function_privilege('authenticated','public.application_stripe_context(uuid,uuid,text,text[])','EXECUTE');
  ASSERT NOT has_table_privilege('authenticated','commercial.stripe_period_proofs','INSERT');
  ASSERT NOT has_sequence_privilege('authenticated','commercial.stripe_checkouts_attempt_number_seq','USAGE');
  ASSERT NOT has_table_privilege('anon','commercial.stripe_events','SELECT');

  SET LOCAL ROLE service_role;
  ASSERT public.application_stripe_begin(realm,founder,lease,true) IS NOT NULL;
  ASSERT public.application_stripe_begin(realm,founder,second_lease,true) IS NULL;
  ASSERT public.application_stripe_begin(realm,other_founder,second_lease,true) IS NOT NULL;
  PERFORM public.application_stripe_bind_customer(founder,lease,'cus_Founder');
  BEGIN
    PERFORM public.application_stripe_bind_customer(other_founder,second_lease,'cus_Founder');
    RAISE EXCEPTION 'Cross-account binding succeeded';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  ASSERT public.application_stripe_account(realm,NULL,'cus_Founder')=founder;
  ASSERT public.application_stripe_account('live:acct_Fixture',NULL,'cus_Founder') IS NULL;
  PERFORM public.application_stripe_payment_exception(founder,lease,'re_Fixture',true);
  PERFORM public.application_stripe_payment_exception(founder,lease,'dp_Fixture',true);
  PERFORM public.application_stripe_release(founder,lease);
  ASSERT jsonb_array_length(public.application_stripe_begin(realm,founder,lease,false)->'openExceptions')=2;
  PERFORM public.application_stripe_payment_exception(founder,lease,'re_Fixture',false);
  PERFORM public.application_stripe_release(founder,lease);
  ASSERT public.application_stripe_begin(realm,founder,lease,false)->'openExceptions'='["dp_Fixture"]'::jsonb;
  attempt := (public.application_stripe_checkout(founder,lease,'starter')->>'id')::uuid;
  ASSERT NOT public.application_stripe_bind_checkout(founder,lease,attempt,'cs_test_Forged','sub_Forged');
  ASSERT public.application_stripe_bind_checkout(founder,lease,attempt,'cs_test_Founder',NULL);
  ASSERT NOT public.application_stripe_bind_checkout(other_founder,second_lease,attempt,'cs_test_Founder','sub_Founder');
  ASSERT NOT public.application_stripe_bind_checkout(founder,lease,attempt,'cs_test_Forged','sub_Forged');
  ASSERT public.application_stripe_bind_checkout(founder,lease,attempt,'cs_test_Founder','sub_Founder');
  ASSERT NOT public.application_stripe_bind_checkout(founder,lease,attempt,'cs_test_Founder','sub_Replacement');
  replacement := (public.application_stripe_checkout(founder,lease,'pro')->>'id')::uuid;
  PERFORM public.application_stripe_release(founder,lease);
  ASSERT (public.application_stripe_begin(realm,founder,lease,false)#>>'{lastCheckout,id}')::uuid=replacement,
    'An immediate replacement must take precedence even when both Stripe expirations share the same second';
  ASSERT public.application_commercial_entitlements(founder)->>'plan'='free';
  ASSERT NOT (public.application_commercial_entitlements(founder)->>'isOwnerAdministrator')::boolean;
  ASSERT public.application_admit_discovery(founder,gen_random_uuid())='admitted';

  proofs:=jsonb_build_array(jsonb_build_object('start',starts,'end',finishes,'plan','starter',
    'state','confirmed','base','in_Initial'));
  ASSERT NOT public.application_stripe_event(realm,'evt_First','invoice.paid',false);
  BEGIN
    PERFORM public.application_stripe_commit(founder,lease,'sub_Unrelated','active',NULL,NULL,NULL,true,proofs,'evt_First');
    RAISE EXCEPTION 'Unbound subscription granted access';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  ASSERT NOT public.application_stripe_event(realm,'evt_First','invoice.paid',false);
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,proofs,'evt_First');
  ASSERT public.application_stripe_event(realm,'evt_First','invoice.paid',false);
  view:=public.application_stripe_billing(founder,realm);
  ASSERT view#>>'{entitlement,plan}'='starter' AND view#>>'{entitlement,discovery,remaining}'='14';
  ASSERT view#>>'{entitlement,validationPerMethod}'='10';

  proofs:=jsonb_set(jsonb_set(proofs,'{0,plan}','"pro"'),'{0,upgrade}','"in_Upgrade"');
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,proofs,NULL);
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,proofs,NULL);
  view:=public.application_stripe_billing(founder,realm);
  ASSERT view#>>'{entitlement,plan}'='pro' AND view#>>'{entitlement,discovery,remaining}'='39';
  ASSERT view#>>'{entitlement,validationPerMethod}'='30';

  starter_proofs:=jsonb_set(proofs,'{0,starterCoverage}','true');
  BEGIN
    PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','payment_exception',NULL,NULL,NULL,true,
      jsonb_set(starter_proofs,'{0,upgrade}','"in_Unrelated"'),NULL);
    RAISE EXCEPTION 'Unverified upgrade invoice changed paid access';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','payment_exception',NULL,NULL,NULL,true,starter_proofs,NULL);
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','payment_exception',NULL,NULL,NULL,true,starter_proofs,NULL);
  view:=public.application_stripe_billing(founder,realm);
  ASSERT view#>>'{entitlement,plan}'='starter' AND view#>>'{entitlement,discovery,remaining}'='14';
  ASSERT view#>>'{entitlement,validationPerMethod}'='10';
  ASSERT (public.application_stripe_context(founder,lease,'sub_Founder',ARRAY['in_Upgrade'])#>>'{periods,0,starterCoverage}')::boolean;
  ASSERT (view#>>'{entitlement,periodEnd}')::timestamptz=finishes;
  RESET ROLE;
  ASSERT commercial.provider_limit(founder,'openrouter',12,now())=172, 'Paid-period provider accounting changed';
  SET LOCAL ROLE service_role;
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,proofs,NULL);

  BEGIN
    PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,
      jsonb_set(proofs,'{0,end}',to_jsonb(finishes+interval '1 day')),NULL);
    RAISE EXCEPTION 'Paid period boundary was changed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','payment_exception',NULL,NULL,NULL,true,
    jsonb_set(proofs,'{0,state}','"revoked"'),NULL);
  ASSERT public.application_commercial_entitlements(founder)->>'plan'='free';
  ASSERT public.application_commercial_entitlements(founder)#>>'{discovery,used}'='1';
  ASSERT (public.application_stripe_billing(founder,realm)->>'purchaseAvailableAt')::timestamptz=finishes;
  BEGIN
    PERFORM public.application_stripe_checkout(founder,lease,'starter');
    RAISE EXCEPTION 'Overlapping resubscription offered Checkout';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;
  PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','active',NULL,NULL,NULL,true,proofs,NULL);
  ASSERT public.application_commercial_entitlements(founder)#>>'{discovery,used}'='1';

  PERFORM public.application_stripe_release(founder,lease);
  ASSERT public.application_stripe_begin(realm,founder,second_lease,false) IS NOT NULL;
  BEGIN
    PERFORM public.application_stripe_commit(founder,lease,'sub_Founder','free',NULL,NULL,NULL,false,'[]',NULL);
    RAISE EXCEPTION 'Stale reconciliation committed';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL;
  END;

  RESET ROLE;
  ASSERT (SELECT revision FROM commercial.paid_periods WHERE user_id=founder)=6;
  ASSERT (SELECT count(*) FROM commercial.stripe_period_proofs WHERE user_id=founder)=1;
  ASSERT (SELECT count(*) FROM commercial.stripe_events e WHERE e.realm='sandbox:acct_Fixture' AND processed_at IS NOT NULL)=1;
END;
$$;


DO $$
DECLARE
  founder uuid := gen_random_uuid();
  early uuid := gen_random_uuid();
  later uuid := gen_random_uuid();
BEGIN
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at)
    VALUES(founder,'stripe-primary-search@example.test','authenticated','authenticated',now());
  UPDATE public.application_spending_policy SET enabled=true,total_requests=1000,
    openrouter_requests=500,serpapi_requests=90,search_requests=100,x_requests=10,
    user_ai_requests=12,user_search_requests=12,max_concurrent=16,
    weekly_openrouter_requests=1,weekly_serpapi_requests=1;

  SET LOCAL ROLE service_role;
  ASSERT public.application_admit_discovery(founder,early)='admitted';
  ASSERT public.application_admit_discovery(founder,later)='admitted';
  FOR slot IN 1..4 LOOP
    ASSERT public.application_reserve_provider(founder,'discovery',early||':'||slot,'serpapi',1);
  END LOOP;
  ASSERT NOT public.application_reserve_provider(founder,'discovery',early||':1','x',1),
    'Optional X must leave room for the other admitted run and future primary search';
  RESET ROLE;

  UPDATE public.application_spending_policy SET user_search_requests=13,serpapi_requests=100;
  SET LOCAL ROLE service_role;
  ASSERT NOT public.application_reserve_provider(founder,'discovery',early||':1','x',1),
    'Optional X must leave the configured global primary allocation available';
  RESET ROLE;

  UPDATE public.application_spending_policy SET serpapi_requests=99;
  SET LOCAL ROLE service_role;
  ASSERT public.application_reserve_provider(founder,'discovery',early||':1','x',1);
  FOR slot IN 1..4 LOOP
    ASSERT public.application_reserve_provider(founder,'discovery',later||':'||slot,'serpapi',1);
  END LOOP;
END;
$$;

ROLLBACK;
