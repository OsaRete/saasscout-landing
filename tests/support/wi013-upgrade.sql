-- Only for an empty disposable copy of the accepted 67-version schema.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE actor uuid:='f0130000-0000-4000-8000-000000000001';
  edition uuid:='f0130000-0000-4000-8000-000000000002';
  content_v1 jsonb:='{"version":1,"sources":[],"opportunities":[{"key":"invoice-reconciliation"}]}';
BEGIN
  IF (SELECT count(*) FROM supabase_migrations.schema_migrations)<>67 OR EXISTS(SELECT FROM auth.users)
    OR EXISTS(SELECT FROM public.weekly_editorial_editions) THEN RAISE EXCEPTION 'Expected blank disposable baseline'; END IF;
  INSERT INTO auth.users(id,email,aud,role,email_confirmed_at) VALUES(actor,'wi013-upgrade@example.test','authenticated','authenticated',now());
  INSERT INTO public.application_user_access(user_id,access_role,owner_administrator) VALUES(actor,'beta_member',true);
  INSERT INTO public.user_profiles(user_id) VALUES(actor) ON CONFLICT(user_id) DO NOTHING;
  INSERT INTO commercial.stripe_accounts(user_id,realm,customer_ref) VALUES(actor,'test','cus_WI013');
  INSERT INTO public.weekly_editorial_editions(id,period,state,attempt,content) VALUES(edition,'2025-03-03','ready',1,content_v1);
  INSERT INTO public.operational_events(workflow,event_type,status,user_id,request_id,safe_metadata)
    VALUES('weekly_intelligence','editorial_approved','completed',actor,edition::text,
      jsonb_build_object('attempt',1,'contentSha256',encode(sha256(convert_to(content_v1::text,'UTF8')),'hex')));
  PERFORM public.weekly_editorial_publish('2025-03-03 09:45Z');
  INSERT INTO public.weekly_editorial_editions(period,state,attempt,content)
    VALUES('2025-03-10','ready',1,'{"version":1,"sources":[],"opportunities":[]}');
  INSERT INTO public.application_provider_reservations(weekly_edition_id,workflow,request_id,provider,slot,dispatched_at,finished_at)
    VALUES(edition,'weekly',edition::text,'serpapi',1,now(),now());
  INSERT INTO public.operational_events(workflow,event_type,status,request_id,safe_metadata)
    VALUES('weekly_intelligence','provider_search_received','processing',edition::text,'{"slot":1,"searchId":"0123456789abcdef01234567"}');
END;
$$;
COMMIT;
