BEGIN;

CREATE TABLE public.weekly_editorial_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period date NOT NULL UNIQUE CHECK (extract(isodow FROM period) = 1),
  research_start timestamptz GENERATED ALWAYS AS (((period - 7) + time '04:00') AT TIME ZONE 'America/Bahia') STORED,
  research_end timestamptz GENERATED ALWAYS AS ((period + time '04:00') AT TIME ZONE 'America/Bahia') STORED,
  publication_target timestamptz GENERATED ALWAYS AS ((period + time '06:00') AT TIME ZONE 'America/Bahia') STORED,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz,
  state text NOT NULL CHECK (state IN ('processing','retryable','withheld','ready','published')),
  attempt smallint NOT NULL CHECK (attempt BETWEEN 1 AND 2),
  lease_until timestamptz,
  failure text CHECK (failure IN ('interrupted','budget','research','model','quality','storage')),
  content jsonb,
  CHECK ((state = 'processing') = (lease_until IS NOT NULL)),
  CHECK ((state IN ('ready','published')) = (content IS NOT NULL)),
  CHECK ((state IN ('retryable','withheld')) = (failure IS NOT NULL)),
  CHECK ((state = 'published') = (published_at IS NOT NULL)),
  CHECK (published_at >= publication_target),
  CHECK (content IS NULL OR (jsonb_typeof(content) = 'object' AND octet_length(content::text) <= 48000))
);
CREATE INDEX weekly_editorial_published_period ON public.weekly_editorial_editions (period DESC) WHERE state = 'published';
CREATE UNIQUE INDEX weekly_editorial_one_processing ON public.weekly_editorial_editions ((true)) WHERE state = 'processing';
ALTER TABLE public.weekly_editorial_editions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_editorial_editions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.weekly_editorial_editions TO service_role;

-- Keep all historical ledger rows and founder references. A system edition and a
-- founder are mutually exclusive owners of a reservation. Both use the same lock.
ALTER TABLE public.application_provider_reservations
  ADD COLUMN weekly_edition_id uuid REFERENCES public.weekly_editorial_editions(id) ON DELETE RESTRICT,
  DROP CONSTRAINT application_provider_reservations_pkey,
  ALTER COLUMN user_id DROP NOT NULL,
  ADD CONSTRAINT application_reservation_identity CHECK (
    (user_id IS NOT NULL AND weekly_edition_id IS NULL)
    OR (user_id IS NULL AND weekly_edition_id IS NOT NULL AND workflow = 'weekly')
  ),
  ADD CONSTRAINT application_reservation_owner_key UNIQUE (user_id, workflow, request_id, provider, slot);
CREATE UNIQUE INDEX application_reservation_edition_key
  ON public.application_provider_reservations (weekly_edition_id, provider, slot)
  WHERE weekly_edition_id IS NOT NULL;

-- Disable owner-specific scheduling even for older application builds. Keep the
-- existing non-Weekly global policy and the ability to settle in-flight work.
REVOKE ALL ON FUNCTION public.claim_weekly_intelligence_run(uuid,timestamptz,timestamptz,text,timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.application_reserve_provider(uuid,text,text,text,integer) RENAME TO application_reserve_founder_provider;
ALTER FUNCTION public.application_dispatch_provider(uuid,text,text,text,integer) RENAME TO application_dispatch_founder_provider;
REVOKE ALL ON FUNCTION public.application_reserve_founder_provider(uuid,text,text,text,integer),
  public.application_dispatch_founder_provider(uuid,text,text,text,integer) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.application_reserve_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slots integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_workflow = 'weekly' THEN RETURN false; END IF;
  RETURN public.application_reserve_founder_provider(p_user_id,p_workflow,p_request_id,p_provider,p_slots);
END;
$$;
CREATE FUNCTION public.application_dispatch_provider(p_user_id uuid,p_workflow text,p_request_id text,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF p_workflow = 'weekly' THEN RETURN false; END IF;
  RETURN public.application_dispatch_founder_provider(p_user_id,p_workflow,p_request_id,p_provider,p_slot);
END;
$$;

CREATE FUNCTION public.weekly_editorial_claim(p_now timestamptz)
RETURNS SETOF public.weekly_editorial_editions
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  local_now timestamp := p_now AT TIME ZONE 'America/Bahia';
  monday date := date_trunc('week', local_now)::date;
  execution_limit integer;
BEGIN
  IF p_now IS NULL OR local_now::date <> monday OR local_now::time NOT BETWEEN time '04:00' AND time '11:59:59.999999' THEN
    RETURN;
  END IF;
  -- All row mutations involved in claims/dispatch acquire this lock first.
  SELECT least(weekly_max_executions,2) INTO execution_limit
    FROM public.application_spending_policy WHERE singleton AND enabled FOR UPDATE;
  IF NOT FOUND OR execution_limit < 1 THEN RETURN; END IF;

  UPDATE public.weekly_editorial_editions e SET
    state = CASE WHEN e.period = monday AND e.attempt < execution_limit AND NOT EXISTS (
      SELECT 1 FROM public.application_provider_reservations r WHERE r.weekly_edition_id = e.id
    ) THEN 'retryable' ELSE 'withheld' END,
    failure = 'interrupted', lease_until = NULL
  WHERE e.state = 'processing' AND e.lease_until <= clock_timestamp();

  IF EXISTS (SELECT 1 FROM public.weekly_editorial_editions WHERE state = 'processing') THEN RETURN; END IF;

  RETURN QUERY INSERT INTO public.weekly_editorial_editions AS e (period, state, attempt, lease_until)
    VALUES (monday, 'processing', 1, clock_timestamp() + interval '5 minutes')
    ON CONFLICT (period) DO UPDATE SET state = 'processing', attempt = e.attempt + 1,
      lease_until = clock_timestamp() + interval '5 minutes', failure = NULL
    WHERE e.state = 'retryable' AND e.attempt < execution_limit
      AND NOT EXISTS (SELECT 1 FROM public.application_provider_reservations r WHERE r.weekly_edition_id = e.id)
    RETURNING e.*;
END;
$$;

CREATE FUNCTION public.weekly_editorial_complete(p_edition uuid, p_attempt integer, p_content jsonb, p_failure text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE execution_limit integer;
BEGIN
  SELECT least(weekly_max_executions,2) INTO execution_limit
    FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF (p_content IS NULL) = (p_failure IS NULL) THEN RETURN false; END IF;

  UPDATE public.weekly_editorial_editions e SET
    state = CASE WHEN p_content IS NOT NULL THEN 'ready'
      WHEN p_failure IN ('budget','storage') AND e.attempt < execution_limit AND NOT EXISTS (
        SELECT 1 FROM public.application_provider_reservations r WHERE r.weekly_edition_id = e.id
      ) THEN 'retryable' ELSE 'withheld' END,
    lease_until = NULL, content = p_content, failure = p_failure
  WHERE e.id = p_edition AND e.attempt = p_attempt AND e.state = 'processing' AND e.lease_until > clock_timestamp();
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.weekly_editorial_publish(p_now timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  monday date := date_trunc('week',p_now AT TIME ZONE 'America/Bahia')::date;
  edition uuid;
BEGIN
  UPDATE public.weekly_editorial_editions SET state = 'published', published_at = p_now
    WHERE period = monday AND state = 'ready' AND publication_target <= p_now
    RETURNING id INTO edition;
  RETURN edition;
END;
$$;

-- Atomically charge and claim one dispatch. Only a fully consumed successful
-- response can settle concurrency. Any ambiguous outcome remains charged.
CREATE FUNCTION public.weekly_editorial_dispatch(p_edition uuid,p_attempt integer,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  policy public.application_spending_policy%ROWTYPE;
  month_start timestamptz;
  n_total bigint; n_provider bigint; n_search bigint; n_weekly bigint; n_active bigint;
  provider_limit integer; weekly_limit integer;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
  IF p_provider IS NULL OR p_slot IS NULL OR p_slot < 1 OR NOT (
    (p_provider = 'serpapi' AND p_slot <= 2) OR (p_provider = 'openrouter' AND p_slot <= 2)
  ) THEN RETURN false; END IF;

  SELECT * INTO policy FROM public.application_spending_policy WHERE singleton FOR UPDATE;
  IF NOT FOUND OR NOT policy.enabled OR policy.weekly_max_executions < p_attempt OR NOT EXISTS (
    SELECT 1 FROM public.weekly_editorial_editions
      WHERE id = p_edition AND state = 'processing' AND attempt = p_attempt AND lease_until > clock_timestamp()
  ) THEN RETURN false; END IF;

  month_start := date_trunc('month',clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  SELECT count(*),count(*) FILTER (WHERE provider = p_provider),
    count(*) FILTER (WHERE provider IN ('serpapi','x')),
    count(*) FILTER (WHERE workflow = 'weekly' AND provider = p_provider)
  INTO n_total,n_provider,n_search,n_weekly
  FROM public.application_provider_reservations WHERE reserved_at >= month_start;
  SELECT count(*) INTO n_active FROM public.application_provider_reservations WHERE dispatched_at IS NOT NULL AND finished_at IS NULL;
  provider_limit := CASE p_provider WHEN 'openrouter' THEN policy.openrouter_requests ELSE policy.serpapi_requests END;
  weekly_limit := CASE p_provider WHEN 'openrouter' THEN policy.weekly_openrouter_requests ELSE policy.weekly_serpapi_requests END;
  IF n_total >= policy.total_requests OR n_provider >= provider_limit OR n_weekly >= weekly_limit
    OR n_active >= policy.max_concurrent OR (p_provider = 'serpapi' AND n_search >= policy.search_requests)
  THEN RETURN false; END IF;

  INSERT INTO public.application_provider_reservations (weekly_edition_id,workflow,request_id,provider,slot,dispatched_at)
    VALUES(p_edition,'weekly',p_edition::text,p_provider,p_slot,clock_timestamp()) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.weekly_editorial_finish(p_edition uuid,p_provider text,p_slot integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  UPDATE public.application_provider_reservations SET finished_at = clock_timestamp()
    WHERE weekly_edition_id = p_edition AND provider = p_provider AND slot = p_slot
      AND dispatched_at IS NOT NULL AND finished_at IS NULL;
  RETURN FOUND;
END;
$$;

-- The authenticated role receives either a single published payload or
-- a bounded metadata page. Both entry points enforce the same reader gate.
CREATE FUNCTION public.weekly_editorial_reader_eligible()
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
  SELECT public.application_beta_member(auth.uid()) IS TRUE
    AND EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.user_id = auth.uid() AND p.weekly_intelligence_enabled);
$$;
REVOKE ALL ON FUNCTION public.weekly_editorial_reader_eligible() FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.weekly_editorial_read(p_edition uuid DEFAULT NULL)
RETURNS TABLE(id uuid, period date, research_start timestamptz, research_end timestamptz,
              created_at timestamptz, published_at timestamptz, content jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NOT public.weekly_editorial_reader_eligible() THEN RETURN; END IF;
  IF p_edition IS NULL THEN
    RETURN QUERY SELECT e.id,e.period,e.research_start,e.research_end,e.created_at,e.published_at,e.content
      FROM public.weekly_editorial_editions e WHERE e.state = 'published'
      ORDER BY e.period DESC LIMIT 1;
  ELSE
    RETURN QUERY SELECT e.id,e.period,e.research_start,e.research_end,e.created_at,e.published_at,e.content
      FROM public.weekly_editorial_editions e WHERE e.id = p_edition AND e.state = 'published';
  END IF;
END;
$$;

CREATE FUNCTION public.weekly_editorial_archive(p_before date DEFAULT NULL)
RETURNS TABLE(id uuid, period date, research_start timestamptz, research_end timestamptz, published_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT e.id,e.period,e.research_start,e.research_end,e.published_at
    FROM public.weekly_editorial_editions e
    WHERE e.state = 'published' AND e.period < coalesce(p_before, 'infinity'::date)
      AND public.weekly_editorial_reader_eligible()
    ORDER BY e.period DESC LIMIT 13;
$$;

-- Private server workflows resolve one edition for the already authenticated
-- reader and recheck the same eligibility predicate at the database boundary.
CREATE FUNCTION public.weekly_editorial_resolve(p_reader uuid, p_edition uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT e.content FROM public.weekly_editorial_editions e
  WHERE e.id = p_edition AND e.state = 'published'
    AND public.application_beta_member(p_reader) IS TRUE
    AND EXISTS (SELECT 1 FROM public.user_profiles p WHERE p.user_id = p_reader AND p.weekly_intelligence_enabled);
$$;
REVOKE ALL ON FUNCTION public.weekly_editorial_resolve(uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.weekly_editorial_resolve(uuid,uuid) TO service_role;

REVOKE ALL ON FUNCTION public.application_reserve_provider(uuid,text,text,text,integer),
  public.application_dispatch_provider(uuid,text,text,text,integer),
  public.weekly_editorial_claim(timestamptz), public.weekly_editorial_complete(uuid,integer,jsonb,text),
  public.weekly_editorial_publish(timestamptz), public.weekly_editorial_dispatch(uuid,integer,text,integer),
  public.weekly_editorial_finish(uuid,text,integer), public.weekly_editorial_read(uuid), public.weekly_editorial_archive(date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.application_reserve_provider(uuid,text,text,text,integer),
  public.application_dispatch_provider(uuid,text,text,text,integer),
  public.weekly_editorial_claim(timestamptz), public.weekly_editorial_complete(uuid,integer,jsonb,text),
  public.weekly_editorial_publish(timestamptz), public.weekly_editorial_dispatch(uuid,integer,text,integer),
  public.weekly_editorial_finish(uuid,text,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.weekly_editorial_read(uuid), public.weekly_editorial_archive(date) TO authenticated;
NOTIFY pgrst, 'reload schema';

COMMIT;
