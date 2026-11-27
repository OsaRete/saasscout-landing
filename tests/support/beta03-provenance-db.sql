-- Run with ON_ERROR_STOP only against an independently verified disposable Beta 03 database.
BEGIN;

DO $$
DECLARE
  target text;
  browser_role text;
BEGIN
  IF (SELECT max(version) FROM supabase_migrations.schema_migrations) <> '20261127180000' THEN
    RAISE EXCEPTION 'Unexpected migration ledger';
  END IF;
  FOREACH target IN ARRAY ARRAY['public.discovered_problems', 'public.evidence_analysis'] LOOP
    IF NOT has_column_privilege('authenticated', target, 'research_provenance', 'SELECT')
      OR has_column_privilege('authenticated', target, 'research_provenance', 'UPDATE')
      OR has_column_privilege('authenticated', target, 'research_provenance', 'INSERT')
      OR has_column_privilege('anon', target, 'research_provenance', 'SELECT')
      OR NOT has_column_privilege('service_role', target, 'research_provenance', 'INSERT')
    THEN
      RAISE EXCEPTION 'Unexpected research grants on %', target;
    END IF;
  END LOOP;
  FOREACH target IN ARRAY ARRAY['public.problem_intelligence', 'public.opportunity_intelligence', 'public.weekly_reports', 'public.weekly_niches'] LOOP
    FOREACH browser_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF has_table_privilege(browser_role, target, 'SELECT') THEN
        RAISE EXCEPTION 'Quarantined table is readable % via %', target, browser_role;
      END IF;
    END LOOP;
  END LOOP;
  IF has_table_privilege('service_role', 'public.application_beta_release', 'UPDATE') OR
     has_table_privilege('authenticated', 'public.application_beta_release', 'UPDATE') OR
     has_function_privilege('authenticated', 'public.application_admit_discovery(uuid,uuid)', 'EXECUTE') OR
     has_function_privilege('anon', 'public.accept_scan_request_v2(uuid,text,text,text,text,text)', 'EXECUTE') OR
     has_function_privilege('authenticated', 'public.accept_scan_request_v2(uuid,text,text,text,text,text)', 'EXECUTE') OR
     has_function_privilege('authenticated', 'public.claim_scan_execution_v1(uuid,uuid,text)', 'EXECUTE') OR
     NOT has_function_privilege('service_role', 'public.accept_scan_request_v2(uuid,text,text,text,text,text)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'Release or admission authority changed';
  END IF;
END $$;

INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('f3000000-0000-4000-8000-000000000011','beta03-rls-owner@example.test', now()),
  ('f3000000-0000-4000-8000-000000000012','beta03-rls-foreign@example.test', now());
INSERT INTO public.opportunity_discoveries (id, user_id, status) VALUES
  ('f3000000-0000-4000-8000-000000000013','f3000000-0000-4000-8000-000000000011','completed');
INSERT INTO public.discovered_problems (id, discovery_id, user_id, problem_title, research_provenance) VALUES
  ('f3000000-0000-4000-8000-000000000014','f3000000-0000-4000-8000-000000000013','f3000000-0000-4000-8000-000000000011','Synthetic problem','{"version":"discovery@2"}');
INSERT INTO public.scan (id, user_id, status) VALUES
  ('f3000000-0000-4000-8000-000000000015','f3000000-0000-4000-8000-000000000011','completed');
INSERT INTO public.evidence_analysis (id, scan_id, research_provenance) VALUES
  ('f3000000-0000-4000-8000-000000000016','f3000000-0000-4000-8000-000000000015','{"version":"scan-research@1"}');

UPDATE public.application_beta_release SET open_free_beta=false WHERE singleton;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000011","role":"authenticated"}', true) IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.discovered_problems WHERE id='f3000000-0000-4000-8000-000000000014')
    OR EXISTS (SELECT 1 FROM public.evidence_analysis WHERE id='f3000000-0000-4000-8000-000000000016')
  THEN
    RAISE EXCEPTION 'Closed admission did not block the owner';
  END IF;
END $$;

RESET ROLE;
UPDATE public.application_beta_release SET open_free_beta=true WHERE singleton;
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.discovered_problems WHERE id='f3000000-0000-4000-8000-000000000014' AND research_provenance IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM public.evidence_analysis WHERE id='f3000000-0000-4000-8000-000000000016' AND research_provenance IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Ordinary admitted owner could not reopen research';
  END IF;
END $$;

SELECT set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000012","role":"authenticated"}', true) IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.discovered_problems WHERE id='f3000000-0000-4000-8000-000000000014')
    OR EXISTS (SELECT 1 FROM public.evidence_analysis WHERE id='f3000000-0000-4000-8000-000000000016')
  THEN
    RAISE EXCEPTION 'Another founder could read private provenance';
  END IF;
END $$;
ROLLBACK;
