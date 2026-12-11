BEGIN;

-- Protect the configured Weekly allocation at the same transaction boundary
-- that admits founder work, including Scan's two-slot pre-reservation.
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
  IF p_workflow = 'weekly' THEN RETURN false; END IF;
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

COMMIT;
