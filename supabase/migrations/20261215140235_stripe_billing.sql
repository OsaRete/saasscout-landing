BEGIN;

SET LOCAL lock_timeout = '3s';

CREATE TABLE commercial.stripe_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  realm text NOT NULL,
  customer_ref text UNIQUE CHECK (customer_ref ~ '^cus_[A-Za-z0-9]+$'),
  customer_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  lease uuid,
  lease_until timestamptz,
  status text NOT NULL DEFAULT 'free'
    CHECK (status IN ('free','checkout','pending','payment_failed','active','expired','payment_exception')),
  next_plan text CHECK (next_plan IN ('free','starter')),
  change_at timestamptz,
  payment_invoice text CHECK (payment_invoice ~ '^in_[A-Za-z0-9]+$'),
  has_subscription boolean NOT NULL DEFAULT false
);

CREATE TABLE commercial.stripe_checkouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES commercial.stripe_accounts(user_id),
  attempt_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  plan text NOT NULL REFERENCES commercial.plans(id) CHECK (plan IN ('starter','pro')),
  expires_at timestamptz NOT NULL,
  session_ref text UNIQUE CHECK (session_ref ~ '^cs_(test|live)_[A-Za-z0-9]+$'),
  subscription_ref text UNIQUE CHECK (subscription_ref ~ '^sub_[A-Za-z0-9]+$'),
  CHECK (subscription_ref IS NULL OR session_ref IS NOT NULL)
);
CREATE INDEX stripe_checkouts_user_idx ON commercial.stripe_checkouts(user_id, attempt_number DESC);

CREATE TABLE commercial.stripe_payment_exceptions (
  user_id uuid NOT NULL REFERENCES commercial.stripe_accounts(user_id),
  exception_ref text NOT NULL CHECK (exception_ref ~ '^(dp|re)_[A-Za-z0-9]+$'),
  open boolean NOT NULL,
  PRIMARY KEY (user_id,exception_ref)
);

CREATE TABLE commercial.stripe_events (
  realm text NOT NULL,
  event_ref text NOT NULL,
  event_type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  processed_at timestamptz,
  PRIMARY KEY (realm, event_ref)
);

-- This records the invoice references supporting a period in the existing
-- projection. Only commercial.paid_periods is used to resolve entitlements.
CREATE TABLE commercial.stripe_period_proofs (
  user_id uuid NOT NULL,
  period_start timestamptz NOT NULL,
  base_invoice text NOT NULL CHECK (base_invoice ~ '^in_[A-Za-z0-9]+$'),
  upgrade_invoice text CHECK (upgrade_invoice ~ '^in_[A-Za-z0-9]+$'),
  PRIMARY KEY (user_id, period_start),
  FOREIGN KEY (user_id, period_start) REFERENCES commercial.paid_periods(user_id, period_start)
);

ALTER TABLE commercial.stripe_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial.stripe_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial.stripe_payment_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial.stripe_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE commercial.stripe_period_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial.stripe_accounts, commercial.stripe_checkouts, commercial.stripe_events, commercial.stripe_payment_exceptions,
  commercial.stripe_period_proofs FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE commercial.stripe_checkouts_attempt_number_seq FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.application_stripe_account(p_realm text, p_user uuid, p_customer text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT user_id FROM commercial.stripe_accounts
  WHERE realm=p_realm AND (p_user IS NULL OR user_id=p_user)
    AND (p_customer IS NULL OR customer_ref=p_customer)
    AND (p_user IS NOT NULL OR p_customer IS NOT NULL);
$$;

CREATE FUNCTION public.application_stripe_begin(p_realm text, p_user uuid, p_lease uuid, p_create boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE account commercial.stripe_accounts;
BEGIN
  PERFORM commercial.lock_account(p_user);
  IF p_create THEN
    IF public.application_beta_member(p_user) IS NOT TRUE THEN
      RAISE EXCEPTION 'Billing account access denied' USING ERRCODE='42501';
    END IF;
    INSERT INTO commercial.stripe_accounts(user_id,realm) VALUES(p_user,p_realm) ON CONFLICT DO NOTHING;
  END IF;
  UPDATE commercial.stripe_accounts SET lease=p_lease, lease_until=clock_timestamp()+interval '90 seconds'
    WHERE user_id=p_user AND realm=p_realm AND (lease IS NULL OR lease_until <= clock_timestamp())
    RETURNING * INTO account;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('customer',account.customer_ref,'customerKey',account.customer_key,
    'createdAt',account.created_at,'status',account.status,
    'openExceptions',coalesce((SELECT jsonb_agg(exception_ref) FROM commercial.stripe_payment_exceptions
      WHERE user_id=p_user AND open),'[]'::jsonb),
    'lastCheckout', (
      SELECT to_jsonb(c) - ARRAY['user_id','attempt_number'] FROM commercial.stripe_checkouts c
      WHERE c.user_id=p_user ORDER BY c.attempt_number DESC LIMIT 1
    ));
END;
$$;

CREATE FUNCTION commercial.stripe_guard(p_user uuid, p_lease uuid)
RETURNS commercial.stripe_accounts LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE account commercial.stripe_accounts;
BEGIN
  PERFORM commercial.lock_account(p_user);
  SELECT * INTO account FROM commercial.stripe_accounts WHERE user_id=p_user
    AND lease=p_lease AND lease_until > clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Billing lease expired' USING ERRCODE='55000'; END IF;
  RETURN account;
END;
$$;

CREATE FUNCTION public.application_stripe_release(p_user uuid, p_lease uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE commercial.stripe_accounts SET lease=NULL,lease_until=NULL WHERE user_id=p_user AND lease=p_lease;
$$;

CREATE FUNCTION public.application_stripe_bind_customer(p_user uuid,p_lease uuid,p_customer text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  UPDATE commercial.stripe_accounts SET customer_ref=p_customer
    WHERE user_id=p_user AND (customer_ref IS NULL OR customer_ref=p_customer) AND p_customer IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer binding conflict' USING ERRCODE='23505'; END IF;
END;
$$;

CREATE FUNCTION public.application_stripe_checkout(p_user uuid, p_lease uuid, p_plan text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE attempt commercial.stripe_checkouts;
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  IF public.application_beta_member(p_user) IS NOT TRUE THEN
    RAISE EXCEPTION 'Billing account access denied' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM commercial.paid_periods WHERE user_id=p_user AND usage_start IS NOT NULL
    AND period_start<=clock_timestamp() AND period_end>clock_timestamp())
  THEN RAISE EXCEPTION 'An existing paid interval must end before a new Checkout' USING ERRCODE='55000'; END IF;
  INSERT INTO commercial.stripe_checkouts(user_id,plan,expires_at)
    VALUES(p_user,p_plan,date_trunc('second',clock_timestamp())+interval '2 hours') RETURNING * INTO attempt;
  UPDATE commercial.stripe_accounts SET status='checkout' WHERE user_id=p_user;
  RETURN to_jsonb(attempt)-ARRAY['user_id','attempt_number'];
END;
$$;

CREATE FUNCTION public.application_stripe_bind_checkout(p_user uuid, p_lease uuid, p_attempt uuid,
  p_session text, p_subscription text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  UPDATE commercial.stripe_checkouts SET session_ref=p_session,
    subscription_ref=coalesce(p_subscription,subscription_ref)
    WHERE user_id=p_user AND id=p_attempt AND p_session IS NOT NULL
      AND (session_ref=p_session OR (session_ref IS NULL AND p_subscription IS NULL))
      AND (subscription_ref IS NULL OR p_subscription IS NULL OR subscription_ref=p_subscription);
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.application_stripe_payment_exception(p_user uuid,p_lease uuid,p_exception text,p_open boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  INSERT INTO commercial.stripe_payment_exceptions(user_id,exception_ref,open) VALUES(p_user,p_exception,p_open)
    ON CONFLICT (user_id,exception_ref) DO UPDATE SET open=excluded.open;
END;
$$;

CREATE FUNCTION public.application_stripe_event(p_realm text, p_event text, p_type text, p_done boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO commercial.stripe_events(realm,event_ref,event_type)
    VALUES(p_realm,p_event,p_type) ON CONFLICT DO NOTHING;
  IF p_done THEN
    UPDATE commercial.stripe_events SET processed_at=coalesce(processed_at,clock_timestamp())
      WHERE realm=p_realm AND event_ref=p_event;
  END IF;
  RETURN EXISTS (SELECT 1 FROM commercial.stripe_events
    WHERE realm=p_realm AND event_ref=p_event AND processed_at IS NOT NULL);
END;
$$;

CREATE FUNCTION public.application_stripe_context(p_user uuid, p_lease uuid, p_subscription text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  SELECT jsonb_build_object('trusted',EXISTS(SELECT 1 FROM commercial.stripe_checkouts
      WHERE user_id=p_user AND subscription_ref=p_subscription),
    'periods', coalesce((
      SELECT jsonb_agg(jsonb_build_object('start',p.period_start,'end',p.period_end,
        'plan',p.plan_id,'state',p.payment_state,'base',proof.base_invoice,'upgrade',proof.upgrade_invoice))
      FROM commercial.paid_periods p
      JOIN commercial.stripe_period_proofs proof USING (user_id,period_start)
      WHERE p.user_id=p_user AND p.subscription_ref=p_subscription AND p.period_end > statement_timestamp()
    ),'[]'::jsonb)) INTO result;
  RETURN result;
END;
$$;

CREATE FUNCTION public.application_stripe_commit(p_user uuid,p_lease uuid,p_sub text,
  p_status text,p_next_plan text,p_change_at timestamptz,p_payment_invoice text,p_has_subscription boolean,
  p_periods jsonb,p_event text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  account commercial.stripe_accounts;
  candidate record;
  prior commercial.paid_periods;
BEGIN
  account := commercial.stripe_guard(p_user,p_lease);
  IF jsonb_array_length(p_periods)>4 THEN RAISE EXCEPTION 'Too many billing periods'; END IF;
  IF jsonb_array_length(p_periods)>0 AND NOT EXISTS (
    SELECT 1 FROM commercial.stripe_checkouts WHERE user_id=p_user AND subscription_ref=p_sub
  ) THEN RAISE EXCEPTION 'Unbound Stripe subscription' USING ERRCODE='42501'; END IF;

  FOR candidate IN SELECT c."start" AS period_start,c."end" AS period_end,c.plan,c.state,c.next,c.base,c.upgrade
    FROM jsonb_to_recordset(p_periods) AS c(
      "start" timestamptz,"end" timestamptz,plan text,state text,next text,base text,upgrade text
    ) ORDER BY "start"
  LOOP
    SELECT * INTO prior FROM commercial.paid_periods WHERE user_id=p_user AND period_start=candidate.period_start;
    IF prior.usage_start IS NOT NULL AND prior.subscription_ref<>p_sub THEN
      RAISE EXCEPTION 'Verified billing period belongs to another subscription' USING ERRCODE='23505';
    END IF;
    IF (prior.period_end,prior.plan_id,prior.payment_state,prior.next_plan_id,prior.subscription_ref)
      IS DISTINCT FROM (candidate.period_end,candidate.plan,candidate.state,candidate.next,p_sub) THEN
      PERFORM public.application_record_paid_period(p_user,candidate.period_start,candidate.period_end,candidate.plan,
        p_sub,coalesce(prior.revision,0)+1,candidate.state,candidate.next);
    END IF;
    INSERT INTO commercial.stripe_period_proofs(user_id,period_start,base_invoice,upgrade_invoice)
      VALUES(p_user,candidate.period_start,candidate.base,candidate.upgrade)
    ON CONFLICT (user_id,period_start) DO UPDATE SET base_invoice=excluded.base_invoice,
      upgrade_invoice=excluded.upgrade_invoice
    WHERE (stripe_period_proofs.base_invoice,stripe_period_proofs.upgrade_invoice)
      IS DISTINCT FROM (excluded.base_invoice,excluded.upgrade_invoice);
  END LOOP;

  IF p_status IS NOT NULL THEN
    UPDATE commercial.stripe_accounts SET status=p_status,next_plan=p_next_plan,change_at=p_change_at,
      payment_invoice=p_payment_invoice,has_subscription=p_has_subscription WHERE user_id=p_user;
  END IF;
  IF p_event IS NOT NULL THEN
    UPDATE commercial.stripe_events SET processed_at=coalesce(processed_at,clock_timestamp())
      WHERE realm=account.realm AND event_ref=p_event;
    IF NOT FOUND THEN RAISE EXCEPTION 'Billing event not recorded'; END IF;
  END IF;
END;
$$;

CREATE FUNCTION public.application_stripe_billing(p_user uuid, p_realm text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('entitlement',public.application_commercial_entitlements(p_user),
    'hasCustomer', a.customer_ref IS NOT NULL,'hasSubscription',coalesce(a.has_subscription,false),
    'billingStatus',coalesce(
      CASE
        WHEN a.status='checkout' AND c.expires_at<=statement_timestamp() THEN 'free'
        WHEN a.status='active' AND e.plan_id='free' THEN 'expired'
        ELSE a.status END,'free'),
    'nextPlan',CASE WHEN a.change_at>statement_timestamp() THEN a.next_plan END,
    'changeAt',CASE WHEN a.change_at>statement_timestamp() THEN a.change_at END,
    'canPayInvoice',a.payment_invoice IS NOT NULL,
    'purchaseAvailableAt',(SELECT max(period_end) FROM commercial.paid_periods
      WHERE user_id=p_user AND usage_start IS NOT NULL
        AND period_start<=statement_timestamp() AND period_end>statement_timestamp()),
    'validationUsed',coalesce((SELECT jsonb_object_agg(method.family,method.used) FROM (
      SELECT family,count(DISTINCT experiment_id) AS used FROM public.validation_experiment_versions
      WHERE owner_id=p_user GROUP BY family
    ) method),'{}'::jsonb))
  FROM commercial.entitlement(p_user,statement_timestamp()) e
  LEFT JOIN commercial.stripe_accounts a ON a.user_id=p_user AND a.realm=p_realm
  LEFT JOIN LATERAL (
    SELECT expires_at FROM commercial.stripe_checkouts WHERE user_id=p_user
    ORDER BY attempt_number DESC LIMIT 1
  ) c ON true;
$$;

REVOKE ALL ON FUNCTION commercial.stripe_guard(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.application_stripe_account(text,uuid,text),
  public.application_stripe_begin(text,uuid,uuid,boolean), public.application_stripe_release(uuid,uuid),
  public.application_stripe_bind_customer(uuid,uuid,text), public.application_stripe_checkout(uuid,uuid,text),
  public.application_stripe_bind_checkout(uuid,uuid,uuid,text,text),
  public.application_stripe_payment_exception(uuid,uuid,text,boolean),
  public.application_stripe_event(text,text,text,boolean), public.application_stripe_context(uuid,uuid,text),
  public.application_stripe_commit(uuid,uuid,text,text,text,timestamptz,text,boolean,jsonb,text),
  public.application_stripe_billing(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.application_stripe_account(text,uuid,text),
  public.application_stripe_begin(text,uuid,uuid,boolean), public.application_stripe_release(uuid,uuid),
  public.application_stripe_bind_customer(uuid,uuid,text), public.application_stripe_checkout(uuid,uuid,text),
  public.application_stripe_bind_checkout(uuid,uuid,uuid,text,text),
  public.application_stripe_payment_exception(uuid,uuid,text,boolean),
  public.application_stripe_event(text,text,text,boolean), public.application_stripe_context(uuid,uuid,text),
  public.application_stripe_commit(uuid,uuid,text,text,text,timestamptz,text,boolean,jsonb,text),
  public.application_stripe_billing(uuid,text) TO service_role;

-- Discovery can make one metered replacement call. Scan reservations remain two
-- per accepted attempt. Keep the Free base and all global limits operator-owned.
CREATE OR REPLACE FUNCTION commercial.provider_limit(p_user_id uuid,p_provider text,p_base integer,p_at timestamptz)
RETURNS bigint LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_base=0 THEN 0 ELSE p_base + coalesce(sum(
    CASE WHEN p_provider='openrouter' THEN plan.model_slots + plan.discovery_limit ELSE plan.search_slots END),0) END
  FROM commercial.paid_periods period
  JOIN commercial.plans plan ON plan.id=period.plan_id
  WHERE period.user_id=p_user_id AND period.usage_start IS NOT NULL
    AND period.period_start <= p_at AND period.period_end > date_trunc('month',p_at,'UTC');
$$;

CREATE OR REPLACE FUNCTION public.application_reserve_founder_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slots integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE policy public.application_spending_policy%ROWTYPE;
  month_start timestamptz;
  budget_at timestamptz;
  n_aux bigint; individual_limit bigint; base_limit integer;
  discovery record;
  pending_primary bigint;
  request_root text;
  n_total bigint; n_provider bigint; n_search bigint; n_user bigint; provider_limit integer;
BEGIN
  -- A waiter must see the preceding lock holder's committed ledger writes.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
  SELECT * INTO policy FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT policy.enabled OR public.application_beta_member(p_user_id) IS NOT TRUE
    OR p_workflow IS NULL OR p_workflow NOT IN ('scan','discovery','collect-sources','x-search')
    OR p_provider IS NULL OR p_provider NOT IN ('openrouter','serpapi','x')
    OR p_request_id IS NULL OR length(p_request_id) NOT BETWEEN 1 AND 200
    OR p_slots IS NULL OR p_slots NOT BETWEEN 1 AND 20 THEN RETURN false; END IF;
  budget_at := clock_timestamp();
  month_start := date_trunc('month',budget_at,'UTC');
  -- Never reserve an already-seen identity again, including after a month boundary.
  IF EXISTS(SELECT 1 FROM public.application_provider_reservations WHERE user_id=p_user_id AND workflow=p_workflow AND request_id=p_request_id AND provider=p_provider) THEN RETURN false; END IF;
  SELECT count(*),count(*) FILTER(WHERE provider=p_provider),count(*) FILTER(WHERE provider IN ('serpapi','x')),
    count(*) FILTER(WHERE user_id=p_user_id AND (provider='openrouter')=(p_provider='openrouter')),
    count(*) FILTER(WHERE user_id=p_user_id AND (provider='openrouter')=(p_provider='openrouter')
      AND workflow IN ('collect-sources','x-search'))
  INTO n_total,n_provider,n_search,n_user,n_aux FROM public.application_provider_reservations WHERE reserved_at>=month_start;
  provider_limit := CASE p_provider WHEN 'openrouter' THEN policy.openrouter_requests WHEN 'serpapi' THEN policy.serpapi_requests ELSE policy.x_requests END;
  base_limit := CASE WHEN p_provider='openrouter' THEN policy.user_ai_requests ELSE policy.user_search_requests END;
  individual_limit := commercial.provider_limit(p_user_id,p_provider,base_limit,budget_at);
  IF p_workflow IN ('collect-sources','x-search') AND n_aux+p_slots>base_limit THEN RETURN false; END IF;

  -- X uses surplus combined-search capacity. Include earlier admitted requests
  -- still collecting primary evidence, as well as unspent future admissions.
  IF p_provider='x' THEN
    IF n_provider+p_slots > greatest(0,policy.search_requests-policy.serpapi_requests)
    THEN RETURN false; END IF;

    request_root := split_part(p_request_id,':',1);
    SELECT * INTO STRICT discovery FROM commercial.entitlement(p_user_id,budget_at);
    IF NOT discovery.owner_admin THEN
      SELECT coalesce(sum(greatest(0,4-coalesce(r.slots,0))),0) INTO pending_primary
      FROM public.application_discovery_admissions a
      LEFT JOIN LATERAL (
        SELECT count(*) AS slots FROM public.application_provider_reservations reservation
        WHERE reservation.user_id=p_user_id AND reservation.workflow='discovery'
          AND reservation.provider='serpapi' AND reservation.reserved_at>=month_start
          AND reservation.request_id LIKE a.request_id::text || ':%'
      ) r ON true
      WHERE a.user_id=p_user_id AND a.status='admitted'
        AND a.admitted_at>=budget_at-interval '10 minutes'
        AND (p_workflow<>'discovery' OR a.request_id::text<>request_root);

      IF n_user+p_slots+pending_primary+4*greatest(0,discovery.discovery_limit-
        commercial.admissions_used(p_user_id,'discovery',discovery.usage_start,discovery.period_end)) > individual_limit
      THEN RETURN false; END IF;
    END IF;
  END IF;

  IF n_total+p_slots>policy.total_requests OR n_provider+p_slots>provider_limit
    OR (p_provider<>'openrouter' AND n_search+p_slots>policy.search_requests)
    OR n_user+p_slots>individual_limit
  THEN RETURN false; END IF;
  INSERT INTO public.application_provider_reservations(user_id,workflow,request_id,provider,slot,reserved_at)
    SELECT p_user_id,p_workflow,p_request_id,p_provider,i,budget_at FROM generate_series(1,p_slots) i;
  RETURN true;
END;
$$;

COMMIT;
