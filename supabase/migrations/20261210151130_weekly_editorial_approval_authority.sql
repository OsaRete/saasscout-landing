BEGIN;

SET LOCAL lock_timeout = '3s';

-- Supabase's default table grants can extend beyond the event writer's
-- explicit SELECT and INSERT. Keep the event ledger append-only for it.
REVOKE ALL ON public.operational_events FROM service_role;
GRANT SELECT, INSERT ON public.operational_events TO service_role;

-- Routine operational events remain service-writable. Editorial approval
-- requires the database operator and an eligible application owner.
CREATE FUNCTION public.guard_weekly_editorial_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Weekly approval requires the database owner' USING ERRCODE = '42501';
  END IF;

  IF NEW.workflow <> 'weekly_intelligence' OR NEW.status <> 'completed'
    OR NEW.user_id IS NULL
    OR public.application_owner_administrator(NEW.user_id) IS NOT TRUE
    OR public.application_beta_member(NEW.user_id) IS NOT TRUE
    OR NOT EXISTS (
      SELECT 1 FROM public.weekly_editorial_editions e
      WHERE e.id::text = NEW.request_id AND e.state = 'ready'
        AND coalesce(e.content -> 'synthetic', 'false'::jsonb) = 'false'::jsonb
        AND jsonb_typeof(e.content -> 'opportunities') = 'array'
        AND e.content #> '{opportunities,0}' IS NOT NULL
        AND NEW.safe_metadata = jsonb_build_object(
          'attempt', e.attempt, 'contentSha256', encode(sha256(convert_to(e.content::text, 'UTF8')), 'hex')
        )
    )
  THEN
    RAISE EXCEPTION 'Weekly approval must match a reviewed eligible edition and attempt' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_weekly_editorial_approval()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER guard_weekly_editorial_approval
BEFORE INSERT ON public.operational_events FOR EACH ROW
WHEN (NEW.event_type = 'editorial_approved')
EXECUTE FUNCTION public.guard_weekly_editorial_approval();

-- Approval events written before this authority was installed are untrusted.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.operational_events WHERE event_type = 'editorial_approved') THEN
    RAISE EXCEPTION 'Unexpected pre-existing Weekly approval event';
  END IF;
END;
$$;

-- The existing service RPC is the authority for both publication paths.
-- Bind authorization to the ready row and its content in the atomic update.
CREATE OR REPLACE FUNCTION public.weekly_editorial_publish(p_now timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  monday date := date_trunc('week', p_now AT TIME ZONE 'America/Bahia')::date;
  edition uuid;
BEGIN
  UPDATE public.weekly_editorial_editions e SET state = 'published', published_at = p_now
    WHERE e.period = monday AND e.state = 'ready' AND e.publication_target <= p_now
      AND EXISTS (
        SELECT 1 FROM public.operational_events o
        WHERE o.workflow = 'weekly_intelligence' AND o.event_type = 'editorial_approved'
          AND o.status = 'completed' AND o.request_id = e.id::text AND o.user_id IS NOT NULL
          AND o.safe_metadata = jsonb_build_object(
            'attempt', e.attempt, 'contentSha256', encode(sha256(convert_to(e.content::text, 'UTF8')), 'hex')
          )
      )
    RETURNING e.id INTO edition;
  RETURN edition;
END;
$$;

COMMIT;
