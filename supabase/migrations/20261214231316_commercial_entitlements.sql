BEGIN;

SET LOCAL lock_timeout = '3s';

CREATE SCHEMA commercial;
REVOKE ALL ON SCHEMA commercial FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA commercial TO service_role;

CREATE TABLE commercial.plans (
  id text PRIMARY KEY,
  display_name text NOT NULL,
  currency text NOT NULL CHECK (currency = 'USD'),
  monthly_price_minor integer NOT NULL CHECK (monthly_price_minor >= 0),
  discovery_limit integer NOT NULL CHECK (discovery_limit > 0),
  scan_limit integer NOT NULL CHECK (scan_limit > 0),
  validation_limit integer NOT NULL CHECK (validation_limit > 0),
  quota_period text NOT NULL CHECK (quota_period IN ('utc_month','paid_month')),
  public_available boolean NOT NULL,
  public_purchase_available boolean NOT NULL DEFAULT false,
  features jsonb NOT NULL,
  -- Discovery can dispatch four SerpApi queries and one optional X query.
  model_slots integer GENERATED ALWAYS AS (discovery_limit + 2 * scan_limit) STORED,
  search_slots integer GENERATED ALWAYS AS (5 * discovery_limit) STORED
);
ALTER TABLE commercial.plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial.plans FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO commercial.plans
  (id, display_name, currency, monthly_price_minor, discovery_limit, scan_limit,
   validation_limit, quota_period, public_available, features)
SELECT id, label, 'USD', cents, admissions, admissions, experiments, period, available,
  '{"weekly":true,"weeklyArchive":true,"reports":"existing_eligibility","pdf":"existing_eligibility",
    "researchHistory":true,"professionalInquiry":"separate"}'::jsonb
FROM (VALUES
  ('free','Free',0,3,2,'utc_month',true),
  ('starter','Starter',1900,15,10,'paid_month',false),
  ('pro','Pro',3900,40,30,'paid_month',false)
) AS catalog(id,label,cents,admissions,experiments,period,available);

CREATE TABLE commercial.paid_periods (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  plan_id text NOT NULL REFERENCES commercial.plans(id) CHECK (plan_id IN ('starter','pro')),
  subscription_ref text NOT NULL CHECK (length(subscription_ref) BETWEEN 1 AND 200),
  revision bigint NOT NULL CHECK (revision > 0),
  payment_state text NOT NULL CHECK (payment_state IN ('pending','failed','confirmed','revoked')),
  next_plan_id text REFERENCES commercial.plans(id) CHECK (next_plan_id IN ('free','starter')),
  usage_start timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, period_start),
  CHECK (isfinite(period_start) AND isfinite(period_end)
    AND extract(epoch FROM period_end - period_start) BETWEEN 2419200 AND 2678400),
  CHECK (usage_start IS NULL OR usage_start <= period_start),
  CHECK (payment_state <> 'confirmed' OR usage_start IS NOT NULL)
);
ALTER TABLE commercial.paid_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial.paid_periods FROM PUBLIC, anon, authenticated, service_role;

CREATE INDEX commercial_paid_subscription_idx ON commercial.paid_periods(subscription_ref,user_id);
CREATE INDEX scan_commercial_usage_idx ON public.scan(user_id, created_at);

CREATE FUNCTION commercial.lock_account(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Commercial writes require read committed isolation' USING ERRCODE = '25000';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('commercial:' || p_user_id::text, 0));
END;
$$;

-- This is a verified-payment projection, behind the server role. The billing
-- reconciler supplies ordered revisions from authoritative evidence for each period.
CREATE FUNCTION public.application_record_paid_period(
  p_user_id uuid, p_start timestamptz, p_end timestamptz, p_plan text,
  p_subscription_ref text, p_revision bigint, p_payment_state text, p_next_plan text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prior commercial.paid_periods;
  usage_start timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_start IS NULL OR p_end IS NULL OR p_revision IS NULL OR p_revision <= 0
    OR p_plan IS NULL OR p_plan NOT IN ('starter','pro')
    OR p_subscription_ref IS NULL OR length(p_subscription_ref) NOT BETWEEN 1 AND 200
    OR p_payment_state IS NULL OR p_payment_state NOT IN ('pending','failed','confirmed','revoked')
    OR (p_next_plan IS NOT NULL AND p_next_plan <> 'free' AND (p_next_plan <> 'starter' OR p_plan <> 'pro'))
  THEN RAISE EXCEPTION 'Invalid paid period' USING ERRCODE = '22023'; END IF;

  PERFORM commercial.lock_account(p_user_id);
  PERFORM pg_advisory_xact_lock(hashtextextended('commercial-subscription:' || p_subscription_ref, 0));
  IF EXISTS (SELECT 1 FROM commercial.paid_periods
    WHERE subscription_ref=p_subscription_ref AND user_id<>p_user_id)
  THEN RAISE EXCEPTION 'Subscription belongs to another account' USING ERRCODE = '23505'; END IF;
  SELECT * INTO prior FROM commercial.paid_periods
    WHERE user_id = p_user_id AND period_start = p_start;
  IF FOUND THEN
    IF p_revision < prior.revision THEN RETURN 'stale'; END IF;
    IF p_revision = prior.revision THEN
      IF (p_end,p_plan,p_subscription_ref,p_payment_state,p_next_plan) IS NOT DISTINCT FROM
        (prior.period_end,prior.plan_id,prior.subscription_ref,prior.payment_state,prior.next_plan_id)
      THEN RETURN 'duplicate'; END IF;
      RAISE EXCEPTION 'Paid period revision conflicts' USING ERRCODE = '23505';
    END IF;
    IF prior.usage_start IS NOT NULL AND (
      p_end <> prior.period_end OR (prior.plan_id = 'pro' AND p_plan <> 'pro')
      OR p_payment_state IN ('pending','failed')
    )
    THEN RAISE EXCEPTION 'Invalid paid period transition' USING ERRCODE = '22023'; END IF;
  END IF;
  -- An abandoned or delayed unpaid invoice must not block a later valid
  -- period. Once a period has conferred entitlement, its dates stay fenced.
  IF p_payment_state = 'confirmed' AND EXISTS (
    SELECT 1 FROM commercial.paid_periods
    WHERE user_id=p_user_id AND paid_periods.usage_start IS NOT NULL
      AND period_start<>p_start AND period_start<p_end AND period_end>p_start
  ) THEN
    RAISE EXCEPTION 'Paid periods cannot overlap' USING ERRCODE = '23P01';
  END IF;

  usage_start := prior.usage_start;
  IF usage_start IS NULL AND p_payment_state = 'confirmed' THEN
    -- Carry the Free portion of the UTC month into an initial or returning
    -- paid period. A consecutive renewal starts at its verified boundary.
    SELECT greatest(date_trunc('month', p_start, 'UTC'), max(period_end))
      INTO usage_start FROM commercial.paid_periods period
      WHERE period.user_id = p_user_id AND period.period_end <= p_start AND period.usage_start IS NOT NULL;
  END IF;

  INSERT INTO commercial.paid_periods
    (user_id,period_start,period_end,plan_id,subscription_ref,revision,payment_state,next_plan_id,usage_start)
  VALUES (p_user_id,p_start,p_end,p_plan,p_subscription_ref,p_revision,p_payment_state,p_next_plan,usage_start)
  ON CONFLICT (user_id, period_start) DO UPDATE SET
    period_end = excluded.period_end, plan_id = excluded.plan_id, subscription_ref = excluded.subscription_ref,
    revision = excluded.revision, payment_state = excluded.payment_state,
    next_plan_id = excluded.next_plan_id, usage_start = excluded.usage_start, updated_at = clock_timestamp();
  RETURN 'recorded';
END;
$$;

CREATE FUNCTION commercial.entitlement(p_user_id uuid, p_at timestamptz)
RETURNS TABLE (allowed boolean, owner_admin boolean, unlimited_scans boolean, plan_id text,
  discovery_limit integer, scan_limit integer, validation_limit integer, period_start timestamptz,
  period_end timestamptz, usage_start timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT access.allowed, access.allowed AND access.owner_admin,
    access.allowed AND (access.owner_admin OR EXISTS (
      SELECT 1 FROM public.application_user_access a WHERE a.user_id=p_user_id
      AND a.access_role='internal_tester' AND a.is_active AND a.unlimited_scans
      AND (a.expires_at IS NULL OR a.expires_at > p_at)
    )),
    plan.id, plan.discovery_limit,
    CASE WHEN plan.id='free' AND profile.user_id IS NOT NULL
      THEN least(plan.scan_limit, greatest(0,profile.scan_limit)) ELSE plan.scan_limit END,
    plan.validation_limit, coalesce(paid.period_start, month.start),
    coalesce(paid.period_end, ((month.start AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC'),
    coalesce(paid.usage_start, month.start)
  FROM (SELECT public.application_beta_member(p_user_id) IS TRUE AS allowed,
    public.application_owner_administrator(p_user_id) AS owner_admin) access
  CROSS JOIN (SELECT date_trunc('month', p_at, 'UTC') AS start) month
  LEFT JOIN LATERAL (
    SELECT period.plan_id, period.period_start, period.period_end, period.usage_start
    FROM commercial.paid_periods period
    WHERE access.allowed AND period.user_id=p_user_id AND period.payment_state='confirmed'
      AND period.period_start <= p_at AND p_at < period.period_end
    ORDER BY period.period_start DESC LIMIT 1
  ) paid ON true
  JOIN commercial.plans plan ON plan.id=coalesce(paid.plan_id,'free')
  LEFT JOIN public.user_profiles profile ON profile.user_id=p_user_id;
$$;

CREATE FUNCTION commercial.admissions_used(p_user_id uuid, p_workflow text, p_start timestamptz, p_end timestamptz)
RETURNS bigint LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE p_workflow
    WHEN 'scan' THEN (SELECT count(*) FROM public.scan
      WHERE user_id=p_user_id AND created_at >= p_start AND created_at < p_end)
    WHEN 'discovery' THEN (SELECT count(*) FROM public.application_discovery_admissions
      WHERE user_id=p_user_id AND admitted_at >= p_start AND admitted_at < p_end)
  END;
$$;

CREATE FUNCTION public.application_commercial_catalog()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_object_agg(p.id, to_jsonb(p) - ARRAY['model_slots','search_slots'])
  FROM commercial.plans p;
$$;

CREATE FUNCTION public.application_commercial_entitlements(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('accountId', p_user_id, 'allowed', e.allowed,
    'isOwnerAdministrator', e.owner_admin, 'unlimitedScans', e.unlimited_scans,
    'plan', e.plan_id, 'status', CASE WHEN NOT e.allowed THEN 'restricted'
      WHEN e.plan_id='free' THEN 'free' ELSE 'verified_paid' END,
    'periodStart', e.period_start, 'periodEnd', e.period_end,
    'scan', jsonb_build_object('limit', CASE WHEN NOT e.unlimited_scans THEN e.scan_limit END,
      'used', usage.scan, 'remaining', CASE WHEN NOT e.allowed THEN 0
        WHEN NOT e.unlimited_scans THEN greatest(0,e.scan_limit-usage.scan) END),
    'discovery', jsonb_build_object('limit', CASE WHEN NOT e.owner_admin THEN e.discovery_limit END,
      'used', usage.discovery, 'remaining', CASE WHEN NOT e.allowed THEN 0
        WHEN NOT e.owner_admin THEN greatest(0,e.discovery_limit-usage.discovery) END),
    'utcMonthUsage', jsonb_build_object(
      'scan', commercial.admissions_used(p_user_id,'scan',month.start,month.finish),
      'discovery', commercial.admissions_used(p_user_id,'discovery',month.start,month.finish)),
    'validationPerMethod', CASE WHEN NOT e.owner_admin THEN e.validation_limit END,
    'validationRemaining', CASE WHEN e.allowed THEN public.validation_experiment_remaining(p_user_id) END)
  FROM commercial.entitlement(p_user_id,statement_timestamp()) e
  CROSS JOIN (SELECT date_trunc('month',statement_timestamp(),'UTC') AS start,
    (date_trunc('month',statement_timestamp() AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC' AS finish) month
  CROSS JOIN LATERAL (SELECT
    commercial.admissions_used(p_user_id,'scan',e.usage_start,e.period_end) AS scan,
    commercial.admissions_used(p_user_id,'discovery',e.usage_start,e.period_end) AS discovery
  ) usage;
$$;

CREATE FUNCTION public.application_admit_discovery_details(p_user_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e record;
  admitted timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_request_id IS NULL THEN RETURN jsonb_build_object('status','account_denied'); END IF;
  PERFORM commercial.lock_account(p_user_id);
  admitted := clock_timestamp();
  SELECT * INTO STRICT e FROM commercial.entitlement(p_user_id,admitted);
  IF NOT e.allowed THEN RETURN jsonb_build_object('status','account_denied'); END IF;
  IF EXISTS (SELECT 1 FROM public.application_discovery_admissions
    WHERE user_id=p_user_id AND request_id=p_request_id) THEN RETURN jsonb_build_object('status','already_admitted'); END IF;
  IF NOT e.owner_admin AND
    commercial.admissions_used(p_user_id,'discovery',e.usage_start,e.period_end) >= e.discovery_limit
  THEN RETURN jsonb_build_object('status','limit_exceeded'); END IF;
  INSERT INTO public.application_discovery_admissions(user_id,request_id,admitted_at)
    VALUES(p_user_id,p_request_id,admitted);
  RETURN jsonb_build_object('status','admitted','plan',e.plan_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.application_admit_discovery(p_user_id uuid,p_request_id uuid)
RETURNS text LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.application_admit_discovery_details(p_user_id,p_request_id)->>'status';
$$;

CREATE OR REPLACE FUNCTION public.validation_experiment_remaining(p_owner_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN e.owner_admin THEN NULL ELSE (
    SELECT jsonb_object_agg(method.family, CASE WHEN e.allowed
      THEN greatest(0,e.validation_limit - coalesce(used.count,0)) ELSE 0 END)
    FROM (VALUES ('customer_interview'), ('survey'), ('landing_waitlist'),
                 ('interactive_prototype'), ('external_mvp'), ('commercial_intent')) AS method(family)
    LEFT JOIN (
      SELECT family, count(DISTINCT experiment_id) AS count
      FROM public.validation_experiment_versions
      WHERE owner_id=p_owner_id
      GROUP BY family
    ) used USING (family)
  ) END
  FROM commercial.entitlement(p_owner_id,statement_timestamp()) e;
$$;

CREATE OR REPLACE FUNCTION public.validation_guard_experiment_allowance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE e record;
BEGIN
  -- Match the existing idempotent creation RPC's lock order.
  PERFORM pg_advisory_xact_lock(hashtextextended('validation-experiment:' || NEW.owner_id::text, 0));
  PERFORM commercial.lock_account(NEW.owner_id);
  SELECT * INTO STRICT e FROM commercial.entitlement(NEW.owner_id,clock_timestamp());

  IF EXISTS (SELECT 1 FROM public.application_user_access
    WHERE user_id=NEW.owner_id AND (account_suspended OR deletion_requested_at IS NOT NULL))
  THEN RAISE EXCEPTION 'Account access denied' USING ERRCODE = '42501'; END IF;
  IF NOT e.owner_admin AND NEW.family <> 'social_validation_post'
    AND NOT EXISTS (
      SELECT 1 FROM public.validation_experiment_versions
      WHERE owner_id=NEW.owner_id AND experiment_id=NEW.experiment_id AND family=NEW.family
    ) AND (
      SELECT count(DISTINCT experiment_id) FROM public.validation_experiment_versions
      WHERE owner_id=NEW.owner_id AND family=NEW.family
    ) >= e.validation_limit
  THEN RAISE EXCEPTION 'Experiment allowance reached' USING ERRCODE = 'PVA01'; END IF;
  RETURN NEW;
END;
$$;

-- Keep the existing configured Free budget. Verified periods that have begun
-- in or span this UTC month contribute bounded additional product capacity.
-- A cancellation or revocation cannot erase existing reservation consumption.
CREATE FUNCTION commercial.provider_limit(p_user_id uuid, p_provider text, p_base integer, p_at timestamptz)
RETURNS bigint LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN p_base=0 THEN 0 ELSE p_base + coalesce(sum(CASE WHEN p_provider='openrouter' THEN plan.model_slots ELSE plan.search_slots END),0) END
  FROM commercial.paid_periods period
  JOIN commercial.plans plan ON plan.id=period.plan_id
  WHERE period.user_id=p_user_id AND period.usage_start IS NOT NULL
    AND period.period_start <= p_at AND period.period_end > date_trunc('month',p_at,'UTC');
$$;

CREATE OR REPLACE FUNCTION public.accept_scan_request_v2(
  p_user_id uuid,
  p_request_fingerprint text,
  p_market text,
  p_audience text,
  p_region text,
  p_evidence text
)
RETURNS TABLE(
  accepted boolean,
  scan_id uuid,
  disposition text,
  existing_status text,
  execution_claim_required boolean,
  unlimited_entitlement_used boolean,
  rejection_code text,
  attempt_number integer,
  retry_of_scan_id uuid
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  entitlement record;
  admitted timestamptz;
  v_existing public.scan%ROWTYPE;
  v_scan_id uuid;
  v_attempt integer := 1;
  v_unlimited boolean := false;
  v_retry_of uuid;
  v_disposition text := 'created';
  v_existing_status text;
BEGIN
  IF p_user_id IS NULL OR p_request_fingerprint IS NULL OR p_request_fingerprint !~ '^[0-9a-f]{64}$' THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, false, false, 'invalid_request_fingerprint', NULL::integer, NULL::uuid;
    RETURN;
  END IF;

  PERFORM commercial.lock_account(p_user_id);
  admitted := clock_timestamp();
  SELECT * INTO STRICT entitlement FROM commercial.entitlement(p_user_id,admitted);
  IF NOT entitlement.allowed THEN
    RAISE EXCEPTION 'Account access denied' USING ERRCODE='42501';
  END IF;

  PERFORM 1 FROM public.user_profiles WHERE user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, false, false, 'profile_not_found', NULL::integer, NULL::uuid;
    RETURN;
  END IF;
  v_unlimited := entitlement.unlimited_scans;

  SELECT * INTO v_existing FROM public.scan s
   WHERE s.user_id = p_user_id AND s.request_fingerprint = p_request_fingerprint
   ORDER BY s.attempt_number DESC, s.created_at DESC, s.id DESC LIMIT 1;

  IF FOUND AND v_existing.status = 'pending' THEN
    RETURN QUERY SELECT true, v_existing.id, 'reused_pending', 'pending', true, v_unlimited, NULL::text, v_existing.attempt_number, v_existing.retry_of_scan_id;
    RETURN;
  ELSIF FOUND AND v_existing.status = 'processing' THEN
    RETURN QUERY SELECT true, v_existing.id, 'already_processing', 'processing', false, v_unlimited, NULL::text, v_existing.attempt_number, v_existing.retry_of_scan_id;
    RETURN;
  ELSIF FOUND AND v_existing.status = 'completed' THEN
    RETURN QUERY SELECT true, v_existing.id, 'already_completed', 'completed', false, v_unlimited, NULL::text, v_existing.attempt_number, v_existing.retry_of_scan_id;
    RETURN;
  ELSIF FOUND AND v_existing.status = 'failed' THEN
    v_attempt := v_existing.attempt_number + 1;
    v_retry_of := v_existing.id;
    v_existing_status := 'failed';
    v_disposition := 'retry_created';
  ELSIF FOUND THEN
    RETURN QUERY SELECT false, v_existing.id, NULL::text, v_existing.status, false, v_unlimited, 'invalid_existing_status', v_existing.attempt_number, v_existing.retry_of_scan_id;
    RETURN;
  END IF;

  -- A retry is a new execution attempt and consumes ordinary quota; no refund is added here.
  IF NOT v_unlimited AND commercial.admissions_used(p_user_id,'scan',entitlement.usage_start,entitlement.period_end)
    >= entitlement.scan_limit THEN
    RETURN QUERY SELECT false, NULL::uuid, 'rejected_limit', v_existing_status, false, false, 'scan_limit_exceeded', NULL::integer, v_retry_of;
    RETURN;
  END IF;
  v_scan_id := gen_random_uuid();
  IF NOT public.application_reserve_provider(p_user_id,'scan',v_scan_id::text,'openrouter',2) THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, v_existing_status, false, v_unlimited, 'global_budget_unavailable', NULL::integer, v_retry_of;
    RETURN;
  END IF;
  IF NOT v_unlimited THEN
    UPDATE public.user_profiles SET scans_used = scans_used + 1, updated_at = now() WHERE user_id = p_user_id;
  END IF;

  INSERT INTO public.scan(id, user_id, market, audience, region, evidence, file_url, status, request_fingerprint, attempt_number, retry_of_scan_id, created_at)
  VALUES (v_scan_id, p_user_id, p_market, p_audience, p_region, p_evidence, NULL, 'pending', p_request_fingerprint, v_attempt, v_retry_of, admitted)
  RETURNING id INTO v_scan_id;

  RETURN QUERY SELECT true, v_scan_id, v_disposition, v_existing_status, true, v_unlimited, NULL::text, v_attempt, v_retry_of;
END;
$$;


CREATE OR REPLACE FUNCTION public.accept_scan_request(
  p_user_id uuid,
  p_market text,
  p_audience text,
  p_region text,
  p_evidence text
)
RETURNS TABLE(scan_id uuid, status text, accepted boolean, rejection_code text, unlimited_entitlement_used boolean)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  existing public.scan%ROWTYPE;
  admission record;
BEGIN
  PERFORM commercial.lock_account(p_user_id);
  IF public.application_beta_member(p_user_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Account access denied' USING ERRCODE='42501';
  END IF;
  SELECT s.* INTO existing FROM public.scan s
    WHERE s.user_id=p_user_id
      AND coalesce(s.market,'')=coalesce(p_market,'')
      AND coalesce(s.audience,'')=coalesce(p_audience,'')
      AND coalesce(s.region,'')=coalesce(p_region,'')
      AND coalesce(s.evidence,'')=coalesce(p_evidence,'')
    ORDER BY s.created_at,s.id LIMIT 1;
  IF FOUND THEN
    RETURN QUERY SELECT existing.id, existing.status::text, true, NULL::text, false;
    RETURN;
  END IF;

  SELECT * INTO STRICT admission FROM public.accept_scan_request_v2(p_user_id,
    encode(sha256(convert_to(jsonb_build_array('legacy-scan',p_market,p_audience,p_region,p_evidence)::text,'UTF8')),'hex'),
    p_market,p_audience,p_region,p_evidence);
  RETURN QUERY SELECT admission.scan_id,
    CASE WHEN admission.accepted THEN coalesce(admission.existing_status,'pending') END,
    admission.accepted, admission.rejection_code, admission.unlimited_entitlement_used;
END;
$$;

CREATE OR REPLACE FUNCTION public.application_reserve_founder_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slots integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE policy public.application_spending_policy%ROWTYPE;
  month_start timestamptz;
  budget_at timestamptz;
  n_aux bigint; individual_limit bigint; base_limit integer;
  discovery record;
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

  -- Auxiliary X should not use the four primary search slots needed by each
  -- remaining Discovery. Apply this to real admitted Discovery identities.
  IF p_workflow='discovery' AND p_provider='x' AND EXISTS (
    SELECT 1 FROM public.application_discovery_admissions
    WHERE user_id=p_user_id AND request_id=CASE
      WHEN split_part(p_request_id,':',1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN split_part(p_request_id,':',1)::uuid END
  ) THEN
    SELECT * INTO STRICT discovery FROM commercial.entitlement(p_user_id,budget_at);
    IF NOT discovery.owner_admin AND n_user+p_slots + 4 * greatest(0, discovery.discovery_limit -
      commercial.admissions_used(p_user_id,'discovery',discovery.usage_start,discovery.period_end)) > individual_limit
    THEN RETURN false; END IF;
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

CREATE OR REPLACE FUNCTION public.application_reserve_provider(
  p_user_id uuid, p_workflow text, p_request_id text, p_provider text, p_slots integer
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  policy public.application_spending_policy%ROWTYPE;
  founder_total bigint;
  founder_provider bigint;
  founder_search bigint;
  reserved_weekly_provider integer;
  provider_limit integer;
BEGIN
  IF p_user_id IS NULL OR p_workflow = 'weekly' OR current_setting('transaction_isolation') <> 'read committed'
  THEN RETURN false; END IF;
  PERFORM commercial.lock_account(p_user_id);
  SELECT * INTO policy FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT policy.enabled THEN RETURN false; END IF;

  IF p_provider IN ('openrouter', 'serpapi', 'x') AND p_slots > 0 THEN
    SELECT count(*), count(*) FILTER (WHERE provider=p_provider),
      count(*) FILTER (WHERE provider IN ('serpapi', 'x'))
      INTO founder_total, founder_provider, founder_search
    FROM public.application_provider_reservations
    WHERE weekly_edition_id IS NULL
      AND reserved_at >= date_trunc('month', clock_timestamp(), 'UTC');

    reserved_weekly_provider := CASE p_provider
      WHEN 'openrouter' THEN policy.weekly_openrouter_requests
      WHEN 'serpapi' THEN policy.weekly_serpapi_requests ELSE 0 END;
    provider_limit := CASE p_provider
      WHEN 'openrouter' THEN policy.openrouter_requests
      WHEN 'serpapi' THEN policy.serpapi_requests ELSE policy.x_requests END;

    IF founder_total + p_slots + policy.weekly_openrouter_requests + policy.weekly_serpapi_requests > policy.total_requests
      OR founder_provider + p_slots + reserved_weekly_provider > provider_limit
      OR (p_provider <> 'openrouter' AND founder_search + p_slots + policy.weekly_serpapi_requests > policy.search_requests)
    THEN RETURN false; END IF;
  END IF;

  RETURN public.application_reserve_founder_provider(p_user_id,p_workflow,p_request_id,p_provider,p_slots);
END;
$$;

CREATE OR REPLACE FUNCTION public.application_dispatch_founder_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE policy public.application_spending_policy%ROWTYPE;
  budget_at timestamptz;
  month_start timestamptz;
  base_limit integer;
BEGIN
  -- A waiter must see the preceding lock holder's committed ledger writes.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
  SELECT * INTO policy FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT policy.enabled OR public.application_beta_member(p_user_id) IS NOT TRUE THEN RETURN false; END IF;
  budget_at := clock_timestamp();
  month_start := date_trunc('month',budget_at,'UTC');
  base_limit := CASE WHEN p_provider='openrouter' THEN policy.user_ai_requests ELSE policy.user_search_requests END;
  -- Count live work across months. Recheck monthly spending against all charged reservations.
  -- A configuration edit cannot make previously reserved work ignore the new ceiling.
  IF (SELECT count(*) FROM public.application_provider_reservations WHERE dispatched_at IS NOT NULL AND finished_at IS NULL)>=policy.max_concurrent
    OR (SELECT count(*) FROM public.application_provider_reservations WHERE reserved_at >= month_start)>policy.total_requests
    OR (SELECT count(*) FROM public.application_provider_reservations WHERE provider=p_provider AND reserved_at >= month_start)>
      (CASE p_provider WHEN 'openrouter' THEN policy.openrouter_requests WHEN 'serpapi' THEN policy.serpapi_requests ELSE policy.x_requests END)
    OR (p_provider<>'openrouter' AND (SELECT count(*) FROM public.application_provider_reservations WHERE provider IN ('serpapi','x') AND reserved_at >= month_start)>policy.search_requests)
    OR (SELECT count(*) FROM public.application_provider_reservations WHERE user_id=p_user_id AND (provider='openrouter')=(p_provider='openrouter') AND reserved_at >= month_start)>
      commercial.provider_limit(p_user_id,p_provider,base_limit,budget_at)
    OR (p_workflow IN ('collect-sources','x-search') AND (
      SELECT count(*) FROM public.application_provider_reservations
      WHERE user_id=p_user_id AND (provider='openrouter')=(p_provider='openrouter')
        AND workflow IN ('collect-sources','x-search') AND reserved_at>=month_start
    )>base_limit)
  THEN RETURN false; END IF;
  UPDATE public.application_provider_reservations SET dispatched_at=budget_at
    WHERE user_id=p_user_id AND workflow=p_workflow AND request_id=p_request_id AND provider=p_provider AND slot=p_slot
      AND dispatched_at IS NULL AND finished_at IS NULL
      AND reserved_at >= month_start;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.application_dispatch_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_user_id IS NULL OR p_workflow = 'weekly' OR current_setting('transaction_isolation') <> 'read committed'
  THEN RETURN false; END IF;
  PERFORM commercial.lock_account(p_user_id);
  RETURN public.application_dispatch_founder_provider(p_user_id,p_workflow,p_request_id,p_provider,p_slot);
END;
$$;

CREATE OR REPLACE FUNCTION public.application_manage_user(p_actor uuid, p_target uuid, p_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('owner-bootstrap',0));
  IF NOT public.application_owner_administrator(p_actor) THEN
    RAISE EXCEPTION 'Owner authorization required' USING ERRCODE='42501';
  END IF;
  IF p_actor=p_target OR EXISTS (SELECT 1 FROM public.application_user_access a
    WHERE a.user_id=p_target AND a.owner_administrator) THEN
    RAISE EXCEPTION 'Owner accounts require offline owner recovery' USING ERRCODE='42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('suspend','reactivate','request_deletion') THEN
    RAISE EXCEPTION 'Unsupported administration action' USING ERRCODE='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id=p_target) THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE='22023';
  END IF;
  PERFORM commercial.lock_account(p_target);
  INSERT INTO public.application_user_access(user_id,access_role,is_active,unlimited_scans)
    VALUES(p_target,'beta_member',false,false) ON CONFLICT(user_id) DO NOTHING;
  -- Serialize status changes. Deletion review cannot be undone by reactivation.
  PERFORM 1 FROM public.application_user_access WHERE user_id=p_target FOR UPDATE;
  IF p_action='reactivate' AND EXISTS (SELECT 1 FROM public.application_user_access
    WHERE user_id=p_target AND deletion_requested_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Deletion review requires offline owner resolution' USING ERRCODE='42501';
  END IF;
  UPDATE public.application_user_access SET
    account_suspended=(p_action <> 'reactivate'),
    deletion_requested_at=CASE WHEN p_action='request_deletion' THEN coalesce(deletion_requested_at,now()) ELSE deletion_requested_at END,
    updated_at=now() WHERE user_id=p_target;
  INSERT INTO public.application_admin_audit(actor_id,target_id,action) VALUES(p_actor,p_target,p_action);
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA commercial FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION commercial.lock_account(uuid), commercial.entitlement(uuid,timestamptz),
  commercial.admissions_used(uuid,text,timestamptz,timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.application_record_paid_period(uuid,timestamptz,timestamptz,text,text,bigint,text,text),
  public.application_commercial_catalog(), public.application_commercial_entitlements(uuid),
  public.application_admit_discovery_details(uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.application_record_paid_period(uuid,timestamptz,timestamptz,text,text,bigint,text,text),
  public.application_commercial_catalog(), public.application_commercial_entitlements(uuid),
  public.application_admit_discovery_details(uuid,uuid) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
