-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds agency-local advisory impact protocols and aggregate-only outcome records.
-- @module db/033_advisory_impact_studies
-- @remarks Data handled: preregistration metadata, source digests, and aggregate evaluation results; no case rows.
-- Access: qcp_app is restricted to the agency bound to its database login; submitted protocols and results are immutable.

CREATE TABLE advisory_impact_studies (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  protocol jsonb NOT NULL,
  protocol_sha256 text NOT NULL CHECK (protocol_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','authorized','rejected')),
  created_by text NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  decided_by text REFERENCES users(id),
  decided_at timestamptz,
  authorization_reference text,
  decision_note text,
  UNIQUE (id, agency_id),
  CHECK ((status = 'draft' AND submitted_at IS NULL AND decided_by IS NULL AND decided_at IS NULL)
      OR (status = 'submitted' AND submitted_at IS NOT NULL AND decided_by IS NULL AND decided_at IS NULL)
      OR (status IN ('authorized','rejected') AND submitted_at IS NOT NULL AND decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (status <> 'authorized' OR (authorization_reference IS NOT NULL AND length(btrim(authorization_reference)) BETWEEN 3 AND 160))
);
CREATE INDEX advisory_impact_studies_agency_status
  ON advisory_impact_studies (agency_id, status, created_at DESC);

CREATE TABLE advisory_impact_attestations (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  study_id text NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  source_reference text NOT NULL CHECK (length(btrim(source_reference)) BETWEEN 3 AND 160),
  record_count integer NOT NULL CHECK (record_count > 0),
  blinded_closed_qc boolean NOT NULL CHECK (blinded_closed_qc),
  attested_by text NOT NULL REFERENCES users(id),
  attested_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (study_id, agency_id) REFERENCES advisory_impact_studies(id, agency_id),
  UNIQUE (study_id, agency_id, source_sha256)
);
CREATE INDEX advisory_impact_attestations_study
  ON advisory_impact_attestations (agency_id, study_id, attested_at DESC);

CREATE TABLE advisory_impact_runs (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  study_id text NOT NULL,
  attestation_id text NOT NULL REFERENCES advisory_impact_attestations(id),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  aggregate_result jsonb NOT NULL,
  analyzed_by text NOT NULL REFERENCES users(id),
  analyzed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (study_id, agency_id) REFERENCES advisory_impact_studies(id, agency_id),
  UNIQUE (study_id, agency_id, source_sha256)
);
CREATE INDEX advisory_impact_runs_study
  ON advisory_impact_runs (agency_id, study_id, analyzed_at DESC);

CREATE FUNCTION advisory_impact_study_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'advisory impact studies cannot be deleted';
  END IF;
  IF NEW.id <> OLD.id OR NEW.agency_id <> OLD.agency_id
     OR NEW.created_by <> OLD.created_by OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'advisory impact study identity cannot be changed';
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft','submitted') THEN
      RAISE EXCEPTION 'a draft protocol can only be submitted';
    END IF;
    IF NEW.status = 'draft' AND
       (NEW.submitted_at IS NOT NULL OR NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL
        OR NEW.authorization_reference IS NOT NULL OR NEW.decision_note IS NOT NULL) THEN
      RAISE EXCEPTION 'draft protocol cannot contain a decision';
    END IF;
    IF NEW.status = 'submitted' AND
       (NEW.protocol IS DISTINCT FROM OLD.protocol
        OR NEW.protocol_sha256 <> OLD.protocol_sha256
        OR NEW.submitted_at IS NULL
        OR NEW.decided_by IS NOT NULL OR NEW.decided_at IS NOT NULL
        OR NEW.authorization_reference IS NOT NULL OR NEW.decision_note IS NOT NULL) THEN
      RAISE EXCEPTION 'submission cannot change the preregistered protocol';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'submitted' THEN
    IF NEW.status NOT IN ('authorized','rejected')
       OR NEW.protocol IS DISTINCT FROM OLD.protocol
       OR NEW.protocol_sha256 <> OLD.protocol_sha256
       OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
       OR NEW.decided_by IS NULL OR NEW.decided_at IS NULL
       OR NEW.decision_note IS NULL OR length(btrim(NEW.decision_note)) < 10 THEN
      RAISE EXCEPTION 'submitted protocol can only receive one complete decision';
    END IF;
    IF NEW.status = 'authorized' AND NEW.authorization_reference IS NULL THEN
      RAISE EXCEPTION 'authorization requires a reference';
    END IF;
    IF NEW.status = 'rejected' AND NEW.authorization_reference IS NOT NULL THEN
      RAISE EXCEPTION 'rejected protocol cannot carry an authorization reference';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'decided advisory impact studies are immutable';
END $$;
CREATE TRIGGER advisory_impact_study_guard
  BEFORE UPDATE OR DELETE ON advisory_impact_studies
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_study_guard();

CREATE FUNCTION advisory_impact_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END $$;
CREATE TRIGGER advisory_impact_attestations_append_only
  BEFORE UPDATE OR DELETE ON advisory_impact_attestations
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_append_only();
CREATE TRIGGER advisory_impact_runs_append_only
  BEFORE UPDATE OR DELETE ON advisory_impact_runs
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_append_only();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'advisory_impact_studies',
    'advisory_impact_attestations',
    'advisory_impact_runs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY qcp_tenant_isolation ON %I FOR ALL TO qcp_app USING (agency_id = qcp_current_agency()) WITH CHECK (agency_id = qcp_current_agency())',
      t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO qcp_app', t);
  END LOOP;
END $$;
