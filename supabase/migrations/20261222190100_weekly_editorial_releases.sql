BEGIN;
SET LOCAL lock_timeout = '3s';

-- The notice is a separate immutable artifact. It cannot expose the private draft.
CREATE TABLE weekly_private.notices (
  edition uuid PRIMARY KEY, attempt smallint NOT NULL,
  policy_version text NOT NULL, published_at timestamptz NOT NULL,
  payload jsonb NOT NULL, content_hash text NOT NULL, facts_hash text NOT NULL,
  FOREIGN KEY(edition,attempt) REFERENCES weekly_private.outcomes
);
CREATE TABLE weekly_private.review_tickets (
  ticket uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL, edition uuid NOT NULL,
  attempt int NOT NULL, digest text NOT NULL, kind text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '30 seconds'
);
ALTER TABLE weekly_private.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_private.review_tickets ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION weekly_private.reviewable(e public.weekly_editorial_editions) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE o weekly_private.outcomes; item jsonb; origins int; cohort int;
BEGIN
  IF e.state IS DISTINCT FROM 'ready' OR coalesce(e.content->'synthetic','false')<>'false' OR
    jsonb_typeof(e.content->'opportunities') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  SELECT * INTO o FROM weekly_private.outcomes WHERE edition=e.id AND attempt=e.attempt;
  IF NOT FOUND THEN
    -- Preserve exact operator-only semantics for historical drafts.
    RETURN NOT (e.content ? 'kind') AND e.content#>'{opportunities,0}' IS NOT NULL
      AND NOT EXISTS(SELECT FROM weekly_private.attempts WHERE edition=e.id);
  END IF;
  IF o.kind NOT IN ('opportunity','monitoring') OR e.content->>'kind' IS DISTINCT FROM o.kind
    OR o.content_hash IS DISTINCT FROM weekly_private.digest(e.content)
    OR e.content->>'factsDigest' IS DISTINCT FROM weekly_private.digest(o.facts)
    OR e.content->'version' IS DISTINCT FROM '1'::jsonb OR e.content#>'{limitations,0}' IS NULL
    OR coalesce(jsonb_array_length(e.content->'brief'),0) NOT BETWEEN 1 AND 3
    OR coalesce(jsonb_array_length(e.content->'sources'),0) NOT BETWEEN 1 AND 8
    OR (SELECT count(DISTINCT src->>'id') FROM jsonb_array_elements(e.content->'sources') src)<>jsonb_array_length(e.content->'sources')
    OR EXISTS(SELECT FROM jsonb_array_elements(e.content->'sources') src WHERE NOT EXISTS(
      SELECT FROM jsonb_array_elements((o.facts->'scope') || (o.facts->'originals')) scope
      WHERE scope->>'host'=src->>'origin' AND scope->>'beat'=src->>'beat'
        AND src->>'evidenceRole' IN ('context','problem') AND length(src->>'excerpt') BETWEEN 20 AND 420
        AND src->>'kind' IN ('indexed_excerpt','document_excerpt') AND src->>'publishedAt' IS NOT NULL
        AND starts_with(src->>'url','https://'||(src->>'origin')||'/')))
    OR EXISTS(SELECT FROM jsonb_array_elements(e.content->'brief') b WHERE NOT EXISTS (
      SELECT FROM jsonb_array_elements(e.content->'sources') s WHERE s->>'id'=b->>'sourceId'
      AND length(b->>'excerpt')>=20 AND strpos(s->>'excerpt',b->>'excerpt')>0 AND length(b->>'interpretation')>0))
  THEN RETURN false; END IF;
  IF o.kind='monitoring' THEN RETURN jsonb_array_length(e.content->'opportunities')=0; END IF;
  IF jsonb_array_length(e.content->'opportunities') NOT BETWEEN 1 AND 2 THEN RETURN false; END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(e.content->'opportunities') LOOP
    SELECT count(*) INTO cohort FROM jsonb_array_elements(e.content->'sources') s WHERE s->>'beat'=item->>'key';
    SELECT count(DISTINCT coalesce(substring(lower(s->>'origin') from CASE WHEN s->>'origin' ~ '\.[a-z]{2}$'
        THEN '([^.]+\.[^.]+\.[^.]+)$' ELSE '([^.]+\.[^.]+)$' END),lower(s->>'origin'))) INTO origins
      FROM jsonb_array_elements(e.content->'sources') s JOIN jsonb_array_elements(item->'observations') obs
      ON s->>'id'=obs->>'sourceId' WHERE s->>'beat'=item->>'key' AND s->>'evidenceRole'='problem'
        AND obs->>'stance'='supporting' AND length(obs->>'excerpt')>=20 AND strpos(s->>'excerpt',obs->>'excerpt')>0;
    IF origins<2 OR jsonb_array_length(item->'observations') IS DISTINCT FROM cohort
      OR (SELECT count(DISTINCT s->>'id') FROM jsonb_array_elements(e.content->'sources') s
        JOIN jsonb_array_elements(item->'observations') obs ON s->>'id'=obs->>'sourceId'
        WHERE s->>'beat'=item->>'key' AND length(obs->>'excerpt')>=20 AND strpos(s->>'excerpt',obs->>'excerpt')>0
        AND (obs->>'stance' IN ('contradicting','context') OR (obs->>'stance'='supporting' AND s->>'evidenceRole'='problem')))<>cohort
      OR coalesce(length(item->>'segment'),0)=0 OR coalesce(length(item->>'problem'),0)=0
      OR coalesce(item#>>'{next,method}','') NOT IN ('interview','survey','prototype','desk_research')
      OR coalesce(length(item#>>'{next,action}'),0)=0
      OR item#>'{hypotheses,0}' IS NULL OR item#>'{commercialAssumptions,0}' IS NULL
      OR coalesce(length(item#>>'{next,falsifier}'),0)=0 THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;

-- Reject invalid new drafts in the same transaction as their outcome.
CREATE FUNCTION weekly_private.check_outcome() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF NEW.kind IN ('opportunity','monitoring') AND NOT EXISTS (
    SELECT FROM public.weekly_editorial_editions e WHERE e.id=NEW.edition AND e.attempt=NEW.attempt
      AND weekly_private.reviewable(e) IS TRUE
  ) THEN RAISE EXCEPTION 'Invalid completed draft'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER check_outcome AFTER INSERT ON weekly_private.outcomes FOR EACH ROW EXECUTE FUNCTION weekly_private.check_outcome();

CREATE OR REPLACE FUNCTION public.guard_weekly_editorial_approval()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e public.weekly_editorial_editions;
BEGIN
  IF current_user NOT IN ('postgres','supabase_admin') THEN
    RAISE EXCEPTION 'Weekly approval requires the database owner' USING ERRCODE='42501';
  END IF;
  SELECT * INTO e FROM public.weekly_editorial_editions WHERE id::text=NEW.request_id FOR UPDATE;
  IF NOT FOUND OR NEW.workflow<>'weekly_intelligence' OR NEW.status<>'completed' OR NEW.user_id IS NULL
    OR public.application_owner_administrator(NEW.user_id) IS NOT TRUE OR public.application_beta_member(NEW.user_id) IS NOT TRUE
    OR weekly_private.reviewable(e) IS NOT TRUE OR NEW.safe_metadata IS DISTINCT FROM
      jsonb_build_object('attempt',e.attempt,'contentSha256',weekly_private.digest(e.content))
  THEN RAISE EXCEPTION 'Ineligible Weekly approval' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION weekly_private.guard_release_event() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF current_user NOT IN ('postgres','supabase_admin') THEN RAISE insufficient_privilege; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER weekly_release_event BEFORE INSERT ON public.operational_events FOR EACH ROW
WHEN (NEW.event_type IN ('coverage_policy_authorized','weekly_substantive_published'))
EXECUTE FUNCTION weekly_private.guard_release_event();

CREATE FUNCTION weekly_private.approved(e public.weekly_editorial_editions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM public.operational_events o WHERE o.workflow='weekly_intelligence'
    AND o.event_type='editorial_approved' AND o.status='completed' AND o.request_id=e.id::text
    AND o.user_id IS NOT NULL AND public.application_owner_administrator(o.user_id) IS TRUE
    AND public.application_beta_member(o.user_id) IS TRUE AND o.safe_metadata=
      jsonb_build_object('attempt',e.attempt,'contentSha256',weekly_private.digest(e.content)))
$$;

-- A server-only capability AND the matching authenticated user are both required.
-- Neither the service JWT nor a direct browser RPC is sufficient by itself.
CREATE FUNCTION public.weekly_review_ticket(p_actor uuid,p_edition uuid,p_attempt int,p_kind text,p_digest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE token uuid;
BEGIN
  IF public.application_owner_administrator(p_actor) IS NOT TRUE OR public.application_beta_member(p_actor) IS NOT TRUE
    OR p_kind NOT IN ('monitoring','opportunity') OR p_digest !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
  DELETE FROM weekly_private.review_tickets WHERE expires_at<=clock_timestamp();
  INSERT INTO weekly_private.review_tickets(actor,edition,attempt,kind,digest)
    VALUES(p_actor,p_edition,p_attempt,p_kind,p_digest) RETURNING ticket INTO token;
  RETURN token;
END;
$$;

CREATE FUNCTION public.weekly_confirm_review(p_ticket uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a uuid:=auth.uid(); t weekly_private.review_tickets; e public.weekly_editorial_editions;
BEGIN
  DELETE FROM weekly_private.review_tickets WHERE ticket=p_ticket AND actor=a AND expires_at>clock_timestamp() RETURNING * INTO t;
  IF NOT FOUND THEN RETURN 'denied'; END IF;
  PERFORM 1 FROM public.application_user_access WHERE user_id=a FOR UPDATE;
  IF public.application_owner_administrator(a) IS NOT TRUE OR public.application_beta_member(a) IS NOT TRUE THEN RETURN 'denied'; END IF;
  SELECT * INTO e FROM public.weekly_editorial_editions WHERE id=t.edition FOR UPDATE;
  IF NOT FOUND OR e.attempt<>t.attempt OR weekly_private.digest(e.content) IS DISTINCT FROM t.digest
    OR e.content->>'kind' IS DISTINCT FROM t.kind OR t.expires_at<=clock_timestamp() THEN RETURN 'stale'; END IF;
  IF weekly_private.approved(e) THEN RETURN 'already_approved'; END IF;
  IF weekly_private.reviewable(e) IS NOT TRUE THEN RETURN 'stale'; END IF;
  INSERT INTO public.operational_events(workflow,event_type,status,user_id,request_id,safe_metadata)
    VALUES('weekly_intelligence','editorial_approved','completed',a,e.id::text,
      jsonb_build_object('attempt',t.attempt,'contentSha256',t.digest));
  RETURN 'approved';
END;
$$;

-- Retain the original protected operator path for version-1 drafts only.
ALTER FUNCTION public.weekly_editorial_publish(timestamptz) SET SCHEMA weekly_private;
CREATE FUNCTION public.weekly_editorial_publish(p_now timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e public.weekly_editorial_editions;
BEGIN
  SELECT * INTO e FROM public.weekly_editorial_editions
    WHERE period=date_trunc('week',p_now AT TIME ZONE 'America/Bahia')::date FOR UPDATE;
  IF NOT FOUND OR e.content ? 'kind' OR NOT weekly_private.reviewable(e) THEN RETURN NULL; END IF;
  RETURN weekly_private.weekly_editorial_publish(p_now);
END;
$$;

CREATE FUNCTION public.weekly_release(p_deployment text,p_reconcile boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t timestamptz:=weekly_private.instant(); e public.weekly_editorial_editions; c weekly_private.cycles;
  o weekly_private.outcomes; notice jsonb; result text;
BEGIN
  SELECT * INTO c FROM weekly_private.cycles WHERE period=date_trunc('week',t AT TIME ZONE 'America/Bahia')::date
    AND deployment=p_deployment AND NOT revoked AND allow_publication AND expires_at>t FOR SHARE;
  IF NOT FOUND THEN RETURN 'publication_unauthorized'; END IF;
  SELECT * INTO e FROM public.weekly_editorial_editions WHERE period=c.period FOR UPDATE;
  IF NOT FOUND THEN RETURN 'no_edition'; END IF;
  t:=weekly_private.instant();
  IF e.publication_target>t OR c.expires_at<=t THEN RETURN 'outside_window'; END IF;
  IF e.state='published' THEN RETURN 'already_published'; END IF;
  SELECT * INTO o FROM weekly_private.outcomes WHERE edition=e.id AND attempt=e.attempt;
  IF NOT FOUND OR o.kind='failure' OR o.facts->>'planHash' IS DISTINCT FROM c.plan_hash
    OR EXISTS(SELECT FROM public.application_provider_reservations WHERE weekly_edition_id=e.id AND finished_at IS NULL)
  THEN RETURN 'incomplete'; END IF;
  IF o.kind IN ('opportunity','monitoring') THEN
    IF weekly_private.reviewable(e) IS NOT TRUE THEN RETURN 'invalid_draft'; END IF;
    IF weekly_private.approved(e) THEN
      UPDATE public.weekly_editorial_editions SET state='published',published_at=t WHERE id=e.id;
      INSERT INTO public.operational_events(workflow,event_type,status,request_id,safe_metadata)
        VALUES('weekly_intelligence','weekly_substantive_published','completed',e.id::text,
          jsonb_build_object('attempt',e.attempt,'contentSha256',o.content_hash,'kind',o.kind));
      RETURN 'published';
    END IF;
    IF p_reconcile IS NOT TRUE OR t<e.publication_target+interval '1 hour' OR c.coverage_policy IS DISTINCT FROM 'empty-and-pending-v1' THEN RETURN 'review_pending'; END IF;
  ELSIF e.state<>'coverage_complete' OR (o.facts->>'eligible')::int<>0 THEN RETURN 'incomplete';
  END IF;
  IF c.coverage_policy IS NULL THEN RETURN 'policy_disabled'; END IF;
  notice:=jsonb_build_object('period',e.period,'start',e.research_start,'end',e.research_end,
    'scope',o.facts->'scope','originals',o.facts->'originals','searches',o.facts->'searches',
    'eligible',o.facts->'eligible','excluded',o.facts->'excluded','pending',o.kind<>'coverage',
    'previous',(SELECT id FROM public.weekly_editorial_editions WHERE state='published' AND period<e.period ORDER BY period DESC LIMIT 1));
  INSERT INTO weekly_private.notices VALUES(e.id,e.attempt,c.coverage_policy,t,notice,weekly_private.digest(notice),weekly_private.digest(o.facts))
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'coverage_exists'; END IF;
  INSERT INTO public.operational_events(workflow,event_type,status,request_id,safe_metadata)
    VALUES('weekly_intelligence','coverage_policy_authorized','completed',e.id::text,
      jsonb_build_object('attempt',e.attempt,'policy',c.coverage_policy,'contentSha256',weekly_private.digest(notice),
        'factsDigest',weekly_private.digest(o.facts),'planHash',c.plan_hash));
  RETURN 'coverage_published';
END;
$$;

CREATE FUNCTION public.weekly_owner_review(p_actor uuid,p_period date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e public.weekly_editorial_editions; o weekly_private.outcomes;
BEGIN
  IF public.application_owner_administrator(p_actor) IS NOT TRUE OR public.application_beta_member(p_actor) IS NOT TRUE
    THEN RAISE insufficient_privilege; END IF;
  SELECT * INTO e FROM public.weekly_editorial_editions WHERE period=p_period;
  SELECT * INTO o FROM weekly_private.outcomes WHERE edition=e.id AND attempt=e.attempt;
  RETURN jsonb_build_object('period',p_period,'edition',CASE WHEN e.id IS NOT NULL THEN to_jsonb(e) END,'digest',weekly_private.digest(e.content),
    'kind',coalesce(o.kind,CASE WHEN e.id IS NOT NULL AND e.state IN ('ready','published') THEN 'legacy' END),
    'facts',coalesce(o.facts,weekly_private.facts(e.id,e.attempt)),
    'eligible',coalesce(o.kind IN ('monitoring','opportunity') AND weekly_private.reviewable(e),false),
    'approved',weekly_private.approved(e),'coverageAt',(SELECT published_at FROM weekly_private.notices WHERE edition=e.id),
    'steps',(SELECT coalesce(jsonb_agg(to_jsonb(s)||jsonb_build_object('scope',
      CASE WHEN s.provider='serpapi' THEN c.plan->(s.slot-1) WHEN s.provider='document' THEN c.documents->(s.slot-1) END)
      ORDER BY s.recorded_at),'[]') FROM weekly_private.steps s JOIN weekly_private.cycles c ON c.period=p_period WHERE s.edition=e.id),
    'approvals',(SELECT coalesce(jsonb_agg(jsonb_build_object('at',created_at,'review',safe_metadata)),'[]')
      FROM public.operational_events WHERE event_type='editorial_approved' AND request_id=e.id::text),
    'providers',(SELECT coalesce(jsonb_agg(jsonb_build_object('provider',r.provider,'slot',r.slot,
      'host',CASE WHEN r.provider='serpapi' THEN c.plan->(r.slot-1)->>'host' END,'dispatched',r.dispatched_at,'finished',r.finished_at,'receipt',a.receipt) ORDER BY r.reserved_at),'[]')
      FROM public.application_provider_reservations r LEFT JOIN weekly_private.cycles c ON c.period=p_period LEFT JOIN weekly_private.receipts a
      ON a.edition=r.weekly_edition_id AND a.provider=r.provider AND a.slot=r.slot WHERE r.weekly_edition_id=e.id),
    'phases',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY occurred_at DESC),'[]') FROM
      (SELECT * FROM weekly_private.phases WHERE period=p_period ORDER BY occurred_at DESC LIMIT 30) p));
END;
$$;

CREATE FUNCTION public.weekly_reader_status(p_edition uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE e public.weekly_editorial_editions; notice jsonb;
BEGIN
  IF public.weekly_editorial_reader_eligible() IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT * INTO e FROM public.weekly_editorial_editions
    WHERE CASE WHEN p_edition IS NULL THEN period=date_trunc('week',weekly_private.instant() AT TIME ZONE 'America/Bahia')::date
      ELSE id=p_edition END;
  SELECT payload||jsonb_build_object('id',edition,'publishedAt',published_at) INTO notice
    FROM weekly_private.notices WHERE edition=e.id;
  IF p_edition IS NOT NULL AND notice IS NULL AND e.state IS DISTINCT FROM 'published' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('notice',notice,'outcome',CASE
    WHEN e.state='published' THEN 'published'
    WHEN notice IS NOT NULL THEN 'coverage'
    WHEN e.state='coverage_complete' THEN 'coverage_held'
    WHEN e.state='ready' AND weekly_private.reviewable(e) THEN
      CASE WHEN weekly_private.approved(e) THEN 'approved' ELSE 'review' END
    WHEN e.state='ready' AND e.content ? 'kind' THEN 'incomplete'
    WHEN e.state='ready' THEN 'insufficient'
    WHEN e.state IN ('withheld','retryable') OR e.lease_until<=weekly_private.instant() THEN 'incomplete'
    WHEN e.state='processing' THEN 'processing' ELSE 'unknown' END);
END;
$$;

-- Extend the archive return tuple without changing its cursor or identity.
DROP FUNCTION public.weekly_editorial_archive(date);
CREATE FUNCTION public.weekly_editorial_archive(p_before date DEFAULT NULL)
RETURNS TABLE(id uuid,period date,research_start timestamptz,research_end timestamptz,published_at timestamptz,supplement_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT e.id,e.period,e.research_start,e.research_end,coalesce(n.published_at,e.published_at),CASE WHEN n.edition IS NOT NULL THEN e.published_at END
  FROM public.weekly_editorial_editions e LEFT JOIN weekly_private.notices n ON n.edition=e.id
  WHERE (e.state='published' OR n.edition IS NOT NULL) AND e.period<coalesce(p_before,'infinity'::date)
    AND public.weekly_editorial_reader_eligible() ORDER BY e.period DESC LIMIT 13
$$;
CREATE OR REPLACE FUNCTION public.weekly_editorial_resolve(p_reader uuid,p_edition uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT e.content FROM public.weekly_editorial_editions e WHERE e.id=p_edition AND e.state='published'
    AND coalesce(e.content->>'kind','opportunity')='opportunity' AND e.content#>'{opportunities,0}' IS NOT NULL
    AND public.application_beta_member(p_reader) IS TRUE
    AND EXISTS(SELECT FROM public.user_profiles p WHERE p.user_id=p_reader AND p.weekly_intelligence_enabled)
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA weekly_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA weekly_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.weekly_editorial_archive(date),public.weekly_confirm_review(uuid),public.weekly_reader_status(uuid),
  public.weekly_review_ticket(uuid,uuid,int,text,text),public.weekly_release(text,boolean),
  public.weekly_editorial_publish(timestamptz),public.weekly_owner_review(uuid,date)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.weekly_editorial_archive(date),public.weekly_confirm_review(uuid),public.weekly_reader_status(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.weekly_review_ticket(uuid,uuid,int,text,text),public.weekly_release(text,boolean),
  public.weekly_editorial_publish(timestamptz),public.weekly_owner_review(uuid,date) TO service_role;
COMMIT;
