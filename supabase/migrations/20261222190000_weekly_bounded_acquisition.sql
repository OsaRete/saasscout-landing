BEGIN;
SET LOCAL lock_timeout = '3s';

-- No rows are seeded. Only a database operator can authorize one Bahia Monday.
CREATE SCHEMA weekly_private;
REVOKE ALL ON SCHEMA weekly_private FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION weekly_private.instant() RETURNS timestamptz LANGUAGE sql VOLATILE
SET search_path = pg_catalog, pg_temp AS $$ SELECT clock_timestamp() $$;
CREATE FUNCTION weekly_private.digest(value jsonb) RETURNS text LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, pg_temp AS $$ SELECT encode(sha256(convert_to(value::text,'UTF8')),'hex') $$;

CREATE TABLE weekly_private.cycles (
  period date PRIMARY KEY CHECK (extract(isodow FROM period)=1),
  deployment text NOT NULL CHECK (deployment ~ '^dpl_[A-Za-z0-9]{6,80}$'),
  plan jsonb NOT NULL CHECK (jsonb_typeof(plan)='array' AND jsonb_array_length(plan) BETWEEN 2 AND 6 AND octet_length(plan::text)<=12000),
  documents jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(documents)='array' AND jsonb_array_length(documents)<=2 AND octet_length(documents::text)<=12000),
  model_limit int NOT NULL CHECK (model_limit BETWEEN 0 AND 2),
  expires_at timestamptz NOT NULL CHECK (expires_at > (period + time '04:00') AT TIME ZONE 'America/Bahia'
    AND expires_at <= (period+7)::timestamp AT TIME ZONE 'America/Bahia'),
  revoked boolean NOT NULL DEFAULT false,
  allow_publication boolean NOT NULL DEFAULT false,
  coverage_policy text CHECK (coverage_policy IN ('empty-v1','empty-and-pending-v1')),
  plan_hash text GENERATED ALWAYS AS (weekly_private.digest(plan || documents)) STORED
);

-- Serialize authorizations with all provider debits. A claimed plan cannot be repointed.
CREATE FUNCTION weekly_private.fence_cycle() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND (OLD.revoked OR
    (NEW.plan,NEW.documents,NEW.period,NEW.deployment,NEW.model_limit,NEW.expires_at)
    IS DISTINCT FROM (OLD.plan,OLD.documents,OLD.period,OLD.deployment,OLD.model_limit,OLD.expires_at))) THEN
    RAISE EXCEPTION 'Cycle authorizations are fixed';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER fence_cycle BEFORE INSERT OR UPDATE OR DELETE ON weekly_private.cycles
FOR EACH ROW EXECUTE FUNCTION weekly_private.fence_cycle();

CREATE TABLE weekly_private.attempts (
  edition uuid REFERENCES public.weekly_editorial_editions ON DELETE RESTRICT,
  attempt smallint CHECK (attempt IN (1,2)),
  plan_hash text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(edition,attempt)
);
CREATE TABLE weekly_private.steps (
  edition uuid NOT NULL, attempt smallint NOT NULL,
  provider text NOT NULL CHECK(provider IN ('serpapi','openrouter','document')),
  slot smallint NOT NULL CHECK(slot BETWEEN 1 AND 6),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reasons text[] NOT NULL CHECK(cardinality(reasons)<=8 AND reasons <@ ARRAY[
    'problem','context','duplicate','historical','irrelevant','noise','unsafe','unverified_date','outside_window','no_finding']),
  sufficient boolean NOT NULL,
  PRIMARY KEY(edition,attempt,provider,slot),
  FOREIGN KEY(edition,attempt) REFERENCES weekly_private.attempts
);
CREATE TABLE weekly_private.receipts (
  edition uuid NOT NULL, attempt smallint NOT NULL, provider text NOT NULL, slot smallint NOT NULL,
  receipt text NOT NULL CHECK ((provider='serpapi' AND receipt ~ '^[a-f0-9]{24}$')
    OR (provider='openrouter' AND receipt ~ '^gen-[A-Za-z0-9_-]{1,120}$')),
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(edition,provider,slot), UNIQUE(provider,receipt),
  FOREIGN KEY(edition,attempt) REFERENCES weekly_private.attempts
);
CREATE TABLE weekly_private.phases (
  invocation uuid NOT NULL, period date NOT NULL, phase text NOT NULL CHECK (phase IN ('prepare','publish','reconcile')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  started boolean NOT NULL, preparation text NOT NULL CHECK(preparation ~ '^[a-z_]{1,48}$'),
  publication text NOT NULL CHECK(publication ~ '^[a-z_]{1,48}$'),
  PRIMARY KEY(invocation,started)
);
CREATE INDEX weekly_phase_history ON weekly_private.phases(period,occurred_at DESC);
CREATE TABLE weekly_private.outcomes (
  edition uuid NOT NULL, attempt smallint NOT NULL, finished_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  kind text NOT NULL CHECK (kind IN ('coverage','opportunity','monitoring','failure')),
  facts jsonb NOT NULL, content_hash text,
  PRIMARY KEY(edition,attempt), FOREIGN KEY(edition,attempt) REFERENCES weekly_private.attempts
);
ALTER TABLE public.weekly_editorial_editions DROP CONSTRAINT weekly_editorial_editions_state_check,
  ADD CONSTRAINT weekly_editorial_editions_state_check CHECK(state IN ('processing','retryable','withheld','ready','published','coverage_complete'));

CREATE FUNCTION public.weekly_phase_event(p_invocation uuid,p_phase text,p_started boolean,p_preparation text,p_publication text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO weekly_private.phases(invocation,period,phase,started,preparation,publication)
  VALUES (p_invocation,date_trunc('week',weekly_private.instant() AT TIME ZONE 'America/Bahia')::date,
          p_phase,p_started,p_preparation,p_publication) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;

-- Restrict the old claim/complete internals to wrappers. No legacy entry may skip a cycle grant.
REVOKE EXECUTE ON FUNCTION public.weekly_editorial_claim(timestamptz),
  public.weekly_editorial_complete(uuid,integer,jsonb,text) FROM service_role, PUBLIC, anon, authenticated;

CREATE FUNCTION public.weekly_begin(p_period date,p_deployment text,p_plan jsonb,p_documents jsonb)
RETURNS SETOF public.weekly_editorial_editions LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c weekly_private.cycles; e public.weekly_editorial_editions; t timestamptz;
BEGIN
  PERFORM 1 FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  SELECT * INTO c FROM weekly_private.cycles WHERE period=p_period AND deployment=p_deployment
    AND plan=p_plan AND documents=p_documents AND NOT revoked FOR SHARE;
  t:=weekly_private.instant();
  IF c.period IS NULL OR c.expires_at < t+interval '170 seconds' OR (t AT TIME ZONE 'America/Bahia')::date<>p_period THEN RETURN; END IF;
  SELECT * INTO e FROM public.weekly_editorial_claim(t);
  IF e.id IS NULL THEN RETURN; END IF;
  INSERT INTO weekly_private.attempts(edition,attempt,plan_hash) VALUES(e.id,e.attempt,c.plan_hash);
  RETURN NEXT e;
END;
$$;

-- Recheck revocation and expiry before each unmetered original or attachment.
CREATE FUNCTION public.weekly_document_allowed(p_edition uuid,p_attempt int,p_slot int,p_url text)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM weekly_private.cycles c JOIN public.weekly_editorial_editions e USING(period)
    JOIN weekly_private.attempts a ON a.edition=e.id AND a.attempt=e.attempt AND a.plan_hash=c.plan_hash
    WHERE e.id=p_edition AND e.attempt=p_attempt AND e.state='processing' AND NOT c.revoked
      AND e.lease_until>clock_timestamp()+interval '18 seconds' AND c.expires_at>weekly_private.instant()+interval '18 seconds'
      AND p_slot BETWEEN 1 AND jsonb_array_length(c.documents)
      AND p_url IN (c.documents->(p_slot-1)->>'url',c.documents->(p_slot-1)->>'pdfUrl')
      AND NOT EXISTS(SELECT FROM weekly_private.steps WHERE edition=e.id AND attempt=p_attempt AND provider='document' AND slot=p_slot))
$$;

CREATE OR REPLACE FUNCTION public.weekly_editorial_dispatch(p_edition uuid,p_attempt integer,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE policy public.application_spending_policy; c weekly_private.cycles; n int; models int;
  n_total int; n_provider int; n_search int; n_weekly int; other_search int; other_model int; month_start timestamptz;
  enough boolean; other int; t timestamptz;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' OR p_provider IS NULL
    OR p_provider NOT IN ('serpapi','openrouter') OR p_slot IS NULL OR p_slot < 1 THEN RETURN false; END IF;
  SELECT * INTO policy FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT policy.enabled OR policy.weekly_max_executions < p_attempt THEN RETURN false; END IF;
  t:=weekly_private.instant();
  SELECT g.* INTO c FROM weekly_private.cycles g JOIN public.weekly_editorial_editions e USING(period)
    JOIN weekly_private.attempts a ON a.edition=e.id AND a.attempt=e.attempt AND a.plan_hash=g.plan_hash
    WHERE e.id=p_edition AND e.state='processing' AND e.attempt=p_attempt AND NOT g.revoked
    AND least(e.lease_until-clock_timestamp(),g.expires_at-t) > CASE WHEN p_provider='serpapi' THEN interval '12 seconds' ELSE interval '55 seconds' END
    AND (t AT TIME ZONE 'America/Bahia')::date=e.period FOR SHARE OF g;
  IF NOT FOUND OR EXISTS(SELECT FROM public.application_provider_reservations WHERE weekly_edition_id=p_edition AND finished_at IS NULL)
    OR (SELECT count(*) FROM public.application_provider_reservations WHERE dispatched_at IS NOT NULL AND finished_at IS NULL)>=policy.max_concurrent
    THEN RETURN false; END IF;
  SELECT count(*) FILTER(WHERE provider='serpapi'),count(*) FILTER(WHERE provider='openrouter'),coalesce(bool_or(sufficient),false)
    INTO n,models,enough FROM weekly_private.steps WHERE edition=p_edition AND attempt=p_attempt;
  IF (SELECT count(*) FROM weekly_private.steps WHERE edition=p_edition AND attempt=p_attempt AND provider='document')<>jsonb_array_length(c.documents)
    OR (p_provider='serpapi' AND (p_slot<>n+1 OR p_slot>jsonb_array_length(c.plan) OR enough OR models>0))
    OR (p_provider='openrouter' AND (p_slot<>models+1 OR p_slot>c.model_limit OR n<2 OR (NOT enough AND n<>jsonb_array_length(c.plan))
      OR NOT EXISTS(SELECT FROM weekly_private.steps WHERE edition=p_edition AND attempt=p_attempt AND reasons && ARRAY['problem','context'])))
    THEN RETURN false; END IF;

  month_start:=date_trunc('month',t,'UTC');
  SELECT count(*),count(*) FILTER(WHERE provider=p_provider),count(*) FILTER(WHERE provider IN ('serpapi','x')),
    count(*) FILTER(WHERE provider=p_provider AND workflow='weekly')
    INTO n_total,n_provider,n_search,n_weekly FROM public.application_provider_reservations WHERE reserved_at>=month_start AND reserved_at<month_start+interval '1 month';
  -- Earmark the unused caps of every other unexpired authorization in this UTC month.
  SELECT coalesce(sum(greatest(0,jsonb_array_length(g.plan)-r.s)),0),coalesce(sum(greatest(0,g.model_limit-r.m)),0)
    INTO other_search,other_model FROM weekly_private.cycles g
    LEFT JOIN public.weekly_editorial_editions e USING(period)
    CROSS JOIN LATERAL (SELECT count(*) FILTER(WHERE provider='serpapi') s,count(*) FILTER(WHERE provider='openrouter') m
      FROM public.application_provider_reservations WHERE weekly_edition_id=e.id) r
    WHERE g.period<>c.period AND NOT g.revoked AND g.expires_at>t AND date_trunc('month',g.period::timestamp)=month_start AT TIME ZONE 'UTC'
      AND (e.id IS NULL OR e.state IN ('processing','retryable'));
  other:=CASE WHEN p_provider='serpapi' THEN other_search ELSE other_model END;
  IF n_total+other_search+other_model>=policy.total_requests OR
     n_provider+other >= (CASE WHEN p_provider='serpapi' THEN policy.serpapi_requests ELSE policy.openrouter_requests END) OR
     n_weekly+other >= (CASE WHEN p_provider='serpapi' THEN policy.weekly_serpapi_requests ELSE policy.weekly_openrouter_requests END) OR
     (p_provider='serpapi' AND n_search+other_search>=policy.search_requests) THEN RETURN false; END IF;
  INSERT INTO public.application_provider_reservations(weekly_edition_id,workflow,request_id,provider,slot,reserved_at,dispatched_at)
    VALUES (p_edition,'weekly',p_edition::text,p_provider,p_slot,t,t) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.weekly_receipt(p_edition uuid,p_attempt int,p_provider text,p_slot int,p_receipt text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO weekly_private.receipts(edition,attempt,provider,slot,receipt)
    SELECT e.id,e.attempt,p_provider,p_slot,p_receipt
    FROM public.weekly_editorial_editions e JOIN public.application_provider_reservations r ON r.weekly_edition_id=e.id
    WHERE e.id=p_edition AND e.attempt=p_attempt AND r.provider=p_provider AND r.slot=p_slot
      AND r.dispatched_at IS NOT NULL AND r.finished_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO public.operational_events(workflow,event_type,status,request_id,safe_metadata)
    VALUES ('weekly_intelligence',CASE WHEN p_provider='serpapi' THEN 'provider_search_received' ELSE 'provider_generation_received' END,
      'processing',p_edition::text,jsonb_build_object('slot',p_slot,CASE WHEN p_provider='serpapi' THEN 'searchId' ELSE 'generationId' END,p_receipt));
  RETURN true;
END;
$$;

CREATE FUNCTION public.weekly_record_step(p_edition uuid,p_attempt int,p_provider text,p_slot int,p_reasons text[],p_sufficient boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE c weekly_private.cycles;
BEGIN
  SELECT g.* INTO c FROM weekly_private.cycles g JOIN public.weekly_editorial_editions e USING(period)
    JOIN weekly_private.attempts a ON a.edition=e.id AND a.attempt=e.attempt AND a.plan_hash=g.plan_hash
    WHERE e.id=p_edition AND e.state='processing' AND e.attempt=p_attempt AND NOT g.revoked
      AND e.lease_until>clock_timestamp() AND g.expires_at>weekly_private.instant() FOR UPDATE OF e;
  IF NOT FOUND OR array_position(p_reasons,NULL) IS NOT NULL OR
    (p_sufficient AND (p_provider<>'serpapi' OR p_slot<2)) THEN RETURN false; END IF;
  IF p_provider='document' THEN
    IF cardinality(p_reasons) NOT BETWEEN 1 AND 2 OR p_slot>jsonb_array_length(c.documents) THEN RETURN false; END IF;
  ELSIF NOT EXISTS(SELECT FROM weekly_private.receipts a JOIN public.application_provider_reservations r
    ON r.weekly_edition_id=a.edition AND r.slot=a.slot AND r.provider=a.provider
    WHERE a.edition=p_edition AND a.attempt=p_attempt AND a.slot=p_slot AND a.provider=p_provider AND r.finished_at IS NOT NULL)
    OR (p_provider='openrouter' AND cardinality(p_reasons)<>0) THEN RETURN false;
  END IF;
  IF p_sufficient AND NOT EXISTS(
    WITH observed AS (
      SELECT CASE WHEN provider='document' THEN c.documents->(slot-1) ELSE c.plan->(slot-1) END scope
        FROM weekly_private.steps WHERE edition=p_edition AND attempt=p_attempt AND 'problem'=ANY(reasons)
      UNION ALL SELECT c.plan->(p_slot-1) WHERE 'problem'=ANY(p_reasons)
    ) SELECT FROM observed GROUP BY scope->>'beat' HAVING count(DISTINCT scope->>'host')>=2
  ) THEN RETURN false; END IF;
  INSERT INTO weekly_private.steps(edition,attempt,provider,slot,reasons,sufficient)
    VALUES(p_edition,p_attempt,p_provider,p_slot,p_reasons,p_sufficient);
  RETURN true;
END;
$$;

CREATE FUNCTION weekly_private.facts(p_edition uuid,p_attempt int) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH steps AS (
    SELECT * FROM weekly_private.steps WHERE edition=p_edition AND attempt=p_attempt
  ), counts AS (
    SELECT reason,count(*) n FROM steps,unnest(reasons) reason GROUP BY reason
  )
  SELECT jsonb_build_object(
    'searches',count(*) FILTER(WHERE provider='serpapi'),
    'documents',count(*) FILTER(WHERE provider='document'),
    'models',count(*) FILTER(WHERE provider='openrouter'),
    'sufficient',coalesce(bool_or(sufficient),false),
    'candidates',coalesce(sum(cardinality(reasons)),0),
    'eligible',coalesce((SELECT sum(n) FROM counts WHERE reason IN ('problem','context')),0),
    'excluded',coalesce((SELECT jsonb_object_agg(reason,n) FROM counts WHERE reason NOT IN ('problem','context')),'{}'::jsonb)
  ) FROM steps
$$;

CREATE FUNCTION public.weekly_finalize(p_edition uuid,p_attempt int,p_content jsonb,p_failure text,p_code text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e public.weekly_editorial_editions; c weekly_private.cycles; f jsonb; kind text; n int; eligible int; body jsonb;
BEGIN
  PERFORM 1 FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  SELECT * INTO e FROM public.weekly_editorial_editions WHERE id=p_edition AND attempt=p_attempt AND state='processing'
    AND lease_until>clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN 'claim_expired'; END IF;
  f:=weekly_private.facts(p_edition,p_attempt);
  n:=(f->>'searches')::int;
  eligible:=(f->>'eligible')::int;
  IF p_failure IS NOT NULL THEN
    IF p_code IS NULL OR p_code !~ '^[a-z_]{1,48}$' OR NOT public.weekly_editorial_complete(e.id,p_attempt,NULL,p_failure) THEN RETURN 'claim_expired'; END IF;
    kind:='failure';
    f:=f||jsonb_build_object('error',p_code);
  ELSE
    SELECT g.* INTO c FROM weekly_private.cycles g JOIN weekly_private.attempts a ON a.plan_hash=g.plan_hash
      WHERE g.period=e.period AND a.edition=e.id AND a.attempt=e.attempt AND NOT g.revoked AND g.expires_at>weekly_private.instant() FOR SHARE OF g;
    IF NOT FOUND OR n<2 OR (n<>jsonb_array_length(c.plan) AND NOT ((f->>'sufficient')::boolean AND eligible>=2))
      OR (f->>'documents')::int<>jsonb_array_length(c.documents)
      OR (eligible=0) IS DISTINCT FROM (p_content IS NULL)
      OR (eligible=0) IS DISTINCT FROM ((f->>'models')::int=0)
      OR EXISTS(SELECT FROM public.application_provider_reservations r WHERE r.weekly_edition_id=e.id AND
        (r.finished_at IS NULL OR NOT EXISTS(SELECT FROM weekly_private.steps s WHERE s.edition=e.id AND s.attempt=e.attempt
          AND s.provider=r.provider AND s.slot=r.slot)))
    THEN RAISE EXCEPTION 'Incomplete acquisition'; END IF;

    f:=f||jsonb_build_object('stop',CASE WHEN (f->>'sufficient')::boolean THEN 'sufficient' ELSE 'plan_complete' END,'planHash',c.plan_hash,'selected',least(eligible,8),'truncated',greatest(eligible-8,0),
      'scope',(SELECT jsonb_agg(jsonb_build_object('beat',v->>'beat','host',v->>'host') ORDER BY ord)
        FROM jsonb_array_elements(c.plan) WITH ORDINALITY q(v,ord) WHERE ord<=n),
      'originals',(SELECT coalesce(jsonb_agg(jsonb_build_object('beat',v->>'beat','host',v->>'host')),'[]'::jsonb)
        FROM jsonb_array_elements(c.documents) v));
    IF eligible=0 THEN
      kind:='coverage';
      UPDATE public.weekly_editorial_editions SET state='coverage_complete',lease_until=NULL WHERE id=e.id;
    ELSE
      kind:=CASE WHEN jsonb_array_length(p_content->'opportunities')>0 THEN 'opportunity' ELSE 'monitoring' END;
      IF jsonb_array_length(p_content->'sources') IS DISTINCT FROM least(eligible,8)
        OR coalesce(jsonb_array_length(p_content->'brief'),0) NOT BETWEEN 1 AND 3
        OR jsonb_typeof(p_content->'opportunities') IS DISTINCT FROM 'array' OR p_content ? 'synthetic'
        OR (kind='opportunity' AND (eligible>8 OR NOT (f->>'sufficient')::boolean))
      THEN RAISE EXCEPTION 'Invalid editorial outcome'; END IF;
      body:=p_content||jsonb_build_object('kind',kind,'factsDigest',weekly_private.digest(f));
      IF NOT public.weekly_editorial_complete(e.id,p_attempt,body,NULL) THEN RETURN 'claim_expired'; END IF;
    END IF;
  END IF;
  INSERT INTO weekly_private.outcomes(edition,attempt,kind,facts,content_hash)
    VALUES(e.id,e.attempt,kind,f,weekly_private.digest(body));
  RETURN CASE WHEN kind='failure' THEN p_code ELSE kind END;
END;
$$;

-- Only these narrowly scoped operations are callable by the trusted scheduler.
DO $$
DECLARE fn regprocedure; tab regclass;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.weekly_phase_event(uuid,text,boolean,text,text)'::regprocedure,
    'public.weekly_document_allowed(uuid,int,int,text)'::regprocedure,
    'public.weekly_begin(date,text,jsonb,jsonb)'::regprocedure,'public.weekly_receipt(uuid,int,text,int,text)'::regprocedure,
    'public.weekly_record_step(uuid,int,text,int,text[],boolean)'::regprocedure,
    'public.weekly_finalize(uuid,int,jsonb,text,text)'::regprocedure] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',fn);
  END LOOP;
  FOR tab IN SELECT oid::regclass FROM pg_class WHERE relnamespace='weekly_private'::regnamespace AND relkind='r' LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tab);
  END LOOP;
END;
$$;
REVOKE ALL ON ALL TABLES IN SCHEMA weekly_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA weekly_private FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
