\set ON_ERROR_STOP on
BEGIN;

DO $$
DECLARE
  owner_id constant uuid := 'f7070000-0000-4000-8000-000000000001';
  founder_id constant uuid := 'f7070000-0000-4000-8000-000000000002';
  edition_id constant uuid := 'f7070000-0000-4000-8000-000000000003';
  other_id constant uuid := 'f7070000-0000-4000-8000-000000000004';
  draft constant jsonb := '{"version":1,"opportunities":[{"key":"invoice-reconciliation"}]}';
  approval constant jsonb := jsonb_build_object(
    'attempt', 2, 'contentSha256', encode(sha256(convert_to(draft::text, 'UTF8')), 'hex')
  );
  due constant timestamptz := '2031-01-06T09:00:00Z';
BEGIN
  IF has_function_privilege('anon', 'public.weekly_editorial_publish(timestamptz)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.weekly_editorial_publish(timestamptz)', 'EXECUTE')
    OR has_table_privilege('authenticated', 'public.operational_events', 'INSERT')
    OR has_table_privilege('service_role', 'public.operational_events', 'UPDATE')
    OR has_table_privilege('service_role', 'public.operational_events', 'DELETE')
    OR has_table_privilege('service_role', 'public.operational_events', 'TRUNCATE')
    OR has_table_privilege('service_role', 'public.operational_events', 'TRIGGER')
    OR has_table_privilege('service_role', 'public.weekly_editorial_editions', 'UPDATE')
  THEN RAISE EXCEPTION 'Unexpected publication or approval grants'; END IF;

  INSERT INTO auth.users (id, email, aud, role, email_confirmed_at) VALUES
    (owner_id, 'beta077-editor@example.test', 'authenticated', 'authenticated', now()),
    (founder_id, 'beta077-founder@example.test', 'authenticated', 'authenticated', now());
  INSERT INTO public.application_user_access (user_id, access_role, owner_administrator)
    VALUES (owner_id, 'beta_member', true);
  INSERT INTO public.weekly_editorial_editions (id, period, state, attempt, content) VALUES
    (edition_id, '2031-01-06', 'ready', 2, draft),
    (other_id, '2031-01-13', 'ready', 2, draft);

  SET LOCAL ROLE service_role;
  IF public.weekly_editorial_publish(due) IS NOT NULL THEN
    RAISE EXCEPTION 'Service published an unreviewed edition';
  END IF;
  BEGIN
    INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
      VALUES ('weekly_intelligence', 'editorial_approved', 'completed', owner_id, edition_id::text, approval);
    RAISE EXCEPTION 'Service role wrote an owner approval';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  INSERT INTO public.operational_events (workflow, event_type, status, request_id)
    VALUES ('weekly_intelligence', 'provider_generation_received', 'processing', edition_id::text);
  RESET ROLE;

  BEGIN
    INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
      VALUES ('weekly_intelligence', 'editorial_approved', 'completed', founder_id, edition_id::text, approval);
    RAISE EXCEPTION 'Ordinary founder was accepted as approver';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
      VALUES ('weekly_intelligence', 'editorial_approved', 'completed', owner_id, edition_id::text, approval || '{"attempt":1}');
    RAISE EXCEPTION 'Stale attempt was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
      VALUES ('weekly_intelligence', 'editorial_approved', 'completed', owner_id, edition_id::text,
        approval || jsonb_build_object('contentSha256', repeat('a', 64)));
    RAISE EXCEPTION 'Wrong content digest was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE public.weekly_editorial_editions SET content = draft || '{"synthetic":true}' WHERE id = other_id;
  BEGIN
    INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
      SELECT 'weekly_intelligence', 'editorial_approved', 'completed', owner_id, e.id::text,
        jsonb_build_object('attempt', e.attempt, 'contentSha256', encode(sha256(convert_to(e.content::text, 'UTF8')), 'hex'))
      FROM public.weekly_editorial_editions e WHERE e.id = other_id;
    RAISE EXCEPTION 'Synthetic edition was approved';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE public.weekly_editorial_editions SET content = draft WHERE id = other_id;

  INSERT INTO public.operational_events (workflow, event_type, status, user_id, request_id, safe_metadata)
    VALUES ('weekly_intelligence', 'editorial_approved', 'completed', owner_id, edition_id::text, approval);

  -- Only an operator can simulate drift after approval. The publisher must
  -- reject changed content even when the approval still names the same row.
  UPDATE public.weekly_editorial_editions SET content = draft || '{"version":2}' WHERE id = edition_id;
  SET LOCAL ROLE service_role;
  IF public.weekly_editorial_publish(due) IS NOT NULL THEN RAISE EXCEPTION 'Changed content was published'; END IF;
  RESET ROLE;
  UPDATE public.weekly_editorial_editions SET content = draft WHERE id = edition_id;

  SET LOCAL ROLE service_role;
  IF public.weekly_editorial_publish(due - interval '1 second') IS NOT NULL
    OR public.weekly_editorial_publish(due + interval '7 days') IS NOT NULL
  THEN RAISE EXCEPTION 'Wrong period or early publication'; END IF;
  IF public.weekly_editorial_publish(due) IS DISTINCT FROM edition_id THEN
    RAISE EXCEPTION 'Reviewed edition did not publish';
  END IF;
  IF public.weekly_editorial_publish(due) IS NOT NULL THEN
    RAISE EXCEPTION 'Reviewed edition published twice';
  END IF;
  RESET ROLE;
END;
$$;

ROLLBACK;
