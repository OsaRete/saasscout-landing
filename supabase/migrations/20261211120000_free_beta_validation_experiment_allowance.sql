BEGIN;

SET LOCAL lock_timeout = '3s';

CREATE INDEX validation_experiment_versions_allowance_idx
  ON public.validation_experiment_versions(owner_id, family, experiment_id);

-- Existing versions are the ledger. Archiving a root or appending a version
-- of the same method does not remove or duplicate its charge.
CREATE FUNCTION public.validation_experiment_remaining(p_owner_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN public.application_owner_administrator(p_owner_id)
      OR EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id=p_owner_id AND plan <> 'free')
    THEN NULL ELSE (
      SELECT jsonb_object_agg(method.family, greatest(0, 2 - coalesce(used.count, 0)))
      FROM (VALUES ('customer_interview'), ('survey'), ('landing_waitlist'),
                   ('interactive_prototype'), ('external_mvp'), ('commercial_intent')) AS method(family)
      LEFT JOIN (
        SELECT family, count(DISTINCT experiment_id) AS count
        FROM public.validation_experiment_versions
        WHERE owner_id=p_owner_id
        GROUP BY family
      ) used USING (family)
    ) END;
$$;

CREATE FUNCTION public.validation_guard_experiment_allowance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Experiment creation requires read committed isolation' USING ERRCODE = '25000';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('validation-experiment:' || NEW.owner_id::text, 0));
  IF NOT EXISTS (
    SELECT 1 FROM public.validation_experiment_versions
    WHERE owner_id=NEW.owner_id AND experiment_id=NEW.experiment_id AND family=NEW.family
  ) AND (public.validation_experiment_remaining(NEW.owner_id)->>NEW.family)::integer = 0 THEN
    RAISE EXCEPTION 'Free Beta experiment allowance reached' USING ERRCODE = 'PVA01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validation_experiment_allowance
BEFORE INSERT ON public.validation_experiment_versions
FOR EACH ROW EXECUTE FUNCTION public.validation_guard_experiment_allowance();

-- Keep the old RPC callable during a protected rollout. New clients bind an
-- exact creation request to the existing experiment root and first version.
ALTER TABLE public.validation_experiments
  ADD COLUMN creation_request_id uuid,
  ADD COLUMN creation_request_digest bytea,
  ADD CONSTRAINT validation_experiment_creation_request_paired
    CHECK ((creation_request_id IS NULL) = (creation_request_digest IS NULL)),
  ADD CONSTRAINT validation_experiment_creation_request_unique UNIQUE (owner_id, creation_request_id);

CREATE FUNCTION public.validation_create_experiment_idempotent(
  p_owner_id uuid, p_subject_id uuid, p_hypothesis_version_id uuid, p_family text,
  p_target_audience jsonb, p_collection_method text, p_design_snapshot jsonb,
  p_screening_criteria jsonb, p_consent_privacy_mode text, p_supersedes_version_id uuid,
  p_request_id uuid
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  existing public.validation_experiments;
  initial public.validation_experiment_versions;
  result jsonb;
  digest bytea := sha256(convert_to(jsonb_build_array(p_subject_id, p_hypothesis_version_id,
    p_family, p_target_audience, p_collection_method, p_design_snapshot, p_screening_criteria,
    p_consent_privacy_mode, p_supersedes_version_id)::text, 'UTF8'));
BEGIN
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'Experiment creation request ID required' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('validation-experiment:' || p_owner_id::text, 0));
  SELECT * INTO existing FROM public.validation_experiments
    WHERE owner_id=p_owner_id AND creation_request_id=p_request_id;
  IF FOUND THEN
    IF existing.creation_request_digest IS DISTINCT FROM digest THEN
      RAISE EXCEPTION 'Experiment creation request conflicts' USING ERRCODE = 'PVA02';
    END IF;
    SELECT * INTO STRICT initial FROM public.validation_experiment_versions
      WHERE owner_id=p_owner_id AND experiment_id=existing.id AND version_number=1;
    RETURN jsonb_build_object('experiment', to_jsonb(existing) - ARRAY['owner_id','creation_request_id','creation_request_digest'],
      'version', to_jsonb(initial) - 'owner_id');
  END IF;

  result := public.validation_create_experiment(p_owner_id, p_subject_id, p_hypothesis_version_id,
    p_family, p_target_audience, p_collection_method, p_design_snapshot, p_screening_criteria,
    p_consent_privacy_mode, p_supersedes_version_id);
  UPDATE public.validation_experiments SET creation_request_id=p_request_id, creation_request_digest=digest
    WHERE owner_id=p_owner_id AND id=(result #>> '{experiment,id}')::uuid;
  RETURN jsonb_set(result, '{experiment}', (result->'experiment') - ARRAY['creation_request_id','creation_request_digest']);
END;
$$;

REVOKE ALL ON FUNCTION public.validation_experiment_remaining(uuid),
  public.validation_guard_experiment_allowance(),
  public.validation_create_experiment_idempotent(uuid,uuid,uuid,text,jsonb,text,jsonb,jsonb,text,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validation_experiment_remaining(uuid),
  public.validation_create_experiment_idempotent(uuid,uuid,uuid,text,jsonb,text,jsonb,jsonb,text,uuid,uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
