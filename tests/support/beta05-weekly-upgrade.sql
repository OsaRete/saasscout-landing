\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  a constant uuid := 'f5050000-0000-4000-8000-000000000001';
  b constant uuid := 'f5050000-0000-4000-8000-000000000002';
  scan_id constant uuid := 'f5050000-0000-4000-8000-000000000003';
  idea_id constant uuid := 'f5050000-0000-4000-8000-000000000004';
BEGIN
  IF current_database() <> 'beta05_populated'
    OR (SELECT count(*) FROM supabase_migrations.schema_migrations) <> 60
    OR (SELECT max(version) FROM supabase_migrations.schema_migrations) <> '20261128103020'
    OR (SELECT count(*) FROM public.validation_qualified_evidence_snapshots) = 0
  THEN RAISE EXCEPTION 'Wrong populated BETA-05 baseline'; END IF;
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at) VALUES
    (a,'beta05-upgrade-a@example.test','authenticated','authenticated',now()),
    (b,'beta05-upgrade-b@example.test','authenticated','authenticated',now());
  INSERT INTO public.founder_profiles(user_id,technical_skills) VALUES (a,'SYNTHETIC_PRIVATE_UPGRADE_PROFILE');
  INSERT INTO public.scan(id,user_id,status,evidence) VALUES (scan_id,a,'completed','SYNTHETIC_PRIVATE_UPGRADE_SCAN');
  INSERT INTO public.opportunities(id,user_id,scan_id,title,score) VALUES (idea_id,a,scan_id,'SYNTHETIC_PRIVATE_UPGRADE_SAVED',1);
  INSERT INTO public.saved_ideas(user_id,opportunity_id) VALUES (a,idea_id);
  INSERT INTO public.opportunity_discoveries(user_id,status,summary) VALUES (a,'completed','SYNTHETIC_PRIVATE_UPGRADE_DISCOVERY');
  INSERT INTO public.weekly_intelligence_runs(user_id,status,period_start,period_end,timezone,summary) VALUES
    (a,'completed','2026-11-23T07:00Z','2026-11-30T07:00Z','America/Bahia','SYNTHETIC_PRIVATE_UPGRADE_WEEKLY');
  INSERT INTO public.weekly_reports(user_id,week_start,week_end,is_global,summary,status) VALUES
    (a,'2026-11-23','2026-11-30',true,'SYNTHETIC_ARCHIVED_GLOBAL_REPORT','completed');
  INSERT INTO public.application_provider_reservations(user_id,workflow,request_id,provider,slot,reserved_at,dispatched_at,finished_at) VALUES
    (a,'weekly','beta05-historical-private-reservation','openrouter',1,'2026-11-23T07:00Z','2026-11-23T07:00Z','2026-11-23T07:01Z');
END $$;
COMMIT;
