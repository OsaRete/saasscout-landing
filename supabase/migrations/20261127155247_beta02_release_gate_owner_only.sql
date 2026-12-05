BEGIN;

-- The application displays the public release state. Only the database owner
-- changes it. Supabase default privileges otherwise grant service_role writes.
REVOKE ALL ON TABLE public.application_beta_release FROM service_role;
GRANT SELECT ON TABLE public.application_beta_release TO service_role;

COMMIT;
