BEGIN;

SET LOCAL lock_timeout = '3s';

-- Keep the historically verified plan for provider capacity and the existing
-- period accounting. Only verified Stripe proof can restore Starter coverage
-- after payment for a Pro upgrade is refunded.
ALTER TABLE commercial.paid_periods
  ADD COLUMN starter_coverage boolean NOT NULL DEFAULT false
    CHECK (NOT starter_coverage OR plan_id='pro');

CREATE OR REPLACE FUNCTION commercial.entitlement(p_user_id uuid, p_at timestamptz)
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
    SELECT CASE WHEN period.starter_coverage THEN 'starter' ELSE period.plan_id END AS plan_id, period.period_start, period.period_end, period.usage_start
    FROM commercial.paid_periods period
    WHERE access.allowed AND period.user_id=p_user_id AND period.payment_state='confirmed'
      AND period.period_start <= p_at AND p_at < period.period_end
    ORDER BY period.period_start DESC LIMIT 1
  ) paid ON true
  JOIN commercial.plans plan ON plan.id=coalesce(paid.plan_id,'free')
  LEFT JOIN public.user_profiles profile ON profile.user_id=p_user_id;
$$;

CREATE FUNCTION public.application_stripe_context(p_user uuid, p_lease uuid, p_subscription text, p_refund_invoices text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE result jsonb;
BEGIN
  PERFORM commercial.stripe_guard(p_user,p_lease);
  SELECT jsonb_build_object('trusted',EXISTS(SELECT 1 FROM commercial.stripe_checkouts
      WHERE user_id=p_user AND subscription_ref=p_subscription),
    'periods', coalesce((
      SELECT jsonb_agg(jsonb_build_object('start',p.period_start,'end',p.period_end,
        'plan',p.plan_id,'state',p.payment_state,'base',proof.base_invoice,'upgrade',proof.upgrade_invoice,
        'starterCoverage',p.starter_coverage))
      FROM commercial.paid_periods p
      JOIN commercial.stripe_period_proofs proof USING (user_id,period_start)
      WHERE p.user_id=p_user AND p.subscription_ref=p_subscription AND (
        p.period_end > statement_timestamp() OR proof.base_invoice=ANY(p_refund_invoices)
        OR proof.upgrade_invoice=ANY(p_refund_invoices)
      )
    ),'[]'::jsonb)) INTO result;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.application_stripe_context(p_user uuid, p_lease uuid, p_subscription text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.application_stripe_context(p_user,p_lease,p_subscription,ARRAY[]::text[]);
$$;

REVOKE ALL ON FUNCTION public.application_stripe_context(uuid,uuid,text,text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.application_stripe_context(uuid,uuid,text,text[]) TO service_role;

CREATE OR REPLACE FUNCTION public.application_stripe_commit(p_user uuid,p_lease uuid,p_sub text,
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

  FOR candidate IN SELECT c."start" AS period_start,c."end" AS period_end,c.plan,c.state,c.next,c.base,c.upgrade,coalesce(c."starterCoverage",false) AS starter_coverage
    FROM jsonb_to_recordset(p_periods) AS c(
      "start" timestamptz,"end" timestamptz,plan text,state text,next text,base text,upgrade text,"starterCoverage" boolean
    ) ORDER BY "start"
  LOOP
    SELECT * INTO prior FROM commercial.paid_periods WHERE user_id=p_user AND period_start=candidate.period_start;
    IF prior.usage_start IS NOT NULL AND prior.subscription_ref<>p_sub THEN
      RAISE EXCEPTION 'Verified billing period belongs to another subscription' USING ERRCODE='23505';
    END IF;
    IF candidate.starter_coverage AND (candidate.plan<>'pro' OR candidate.state<>'confirmed'
      OR prior.usage_start IS NULL OR prior.plan_id<>'pro' OR NOT EXISTS (
        SELECT 1 FROM commercial.stripe_period_proofs proof
        WHERE proof.user_id=p_user AND proof.period_start=candidate.period_start
          AND proof.base_invoice=candidate.base AND proof.upgrade_invoice=candidate.upgrade
      ))
    THEN RAISE EXCEPTION 'Missing verified Stripe upgrade history' USING ERRCODE='22023'; END IF;
    IF (prior.period_end,prior.plan_id,prior.payment_state,prior.next_plan_id,prior.subscription_ref,prior.starter_coverage)
      IS DISTINCT FROM (candidate.period_end,candidate.plan,candidate.state,candidate.next,p_sub,candidate.starter_coverage) THEN
      PERFORM public.application_record_paid_period(p_user,candidate.period_start,candidate.period_end,candidate.plan,
        p_sub,coalesce(prior.revision,0)+1,candidate.state,candidate.next);
      UPDATE commercial.paid_periods SET starter_coverage=candidate.starter_coverage
        WHERE user_id=p_user AND period_start=candidate.period_start
          AND starter_coverage IS DISTINCT FROM candidate.starter_coverage;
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

COMMIT;
