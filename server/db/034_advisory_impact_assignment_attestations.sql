-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Records independent verification of the randomized assignment file for an advisory impact study.
-- @module db/034_advisory_impact_assignment_attestations
-- @remarks Data handled: assignment digests and reviewer references only; no case-level assignments are retained.
-- Access: qcp_app is restricted to the agency bound to its database login; assignment attestations are append-only.

CREATE TABLE advisory_impact_assignment_attestations (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  study_id text NOT NULL,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  source_reference text NOT NULL CHECK (length(btrim(source_reference)) BETWEEN 3 AND 160),
  record_count integer NOT NULL CHECK (record_count > 0),
  randomization_verified boolean NOT NULL CHECK (randomization_verified),
  attested_by text NOT NULL REFERENCES users(id),
  attested_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (study_id, agency_id)
    REFERENCES advisory_impact_studies(id, agency_id),
  UNIQUE (study_id, agency_id, source_sha256),
  UNIQUE (id, agency_id, study_id)
);
CREATE INDEX advisory_impact_assignment_attestations_study
  ON advisory_impact_assignment_attestations (agency_id, study_id, attested_at DESC);

ALTER TABLE advisory_impact_attestations
  ADD CONSTRAINT advisory_impact_attestation_identity_unique
  UNIQUE (id, agency_id, study_id);
ALTER TABLE advisory_impact_runs
  DROP CONSTRAINT IF EXISTS advisory_impact_runs_attestation_id_fkey;
ALTER TABLE advisory_impact_runs
  ADD CONSTRAINT advisory_impact_run_qc_attestation_fk
  FOREIGN KEY (attestation_id, agency_id, study_id)
  REFERENCES advisory_impact_attestations(id, agency_id, study_id);

ALTER TABLE advisory_impact_runs
  ADD COLUMN allocation_attestation_id text;
ALTER TABLE advisory_impact_runs
  ADD CONSTRAINT advisory_impact_run_allocation_attestation_fk
  FOREIGN KEY (allocation_attestation_id, agency_id, study_id)
  REFERENCES advisory_impact_assignment_attestations(id, agency_id, study_id);

CREATE TRIGGER advisory_impact_assignment_attestations_append_only
  BEFORE UPDATE OR DELETE ON advisory_impact_assignment_attestations
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_append_only();

CREATE FUNCTION advisory_impact_attestation_role_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  study_creator text;
  study_decider text;
BEGIN
  SELECT created_by, decided_by
    INTO study_creator, study_decider
    FROM advisory_impact_studies
    WHERE id = NEW.study_id AND agency_id = NEW.agency_id AND status = 'authorized'
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'only an authorized study can receive attestations';
  END IF;
  IF NEW.attested_by = study_creator OR NEW.attested_by = study_decider THEN
    RAISE EXCEPTION 'study preparer and approver cannot attest study data';
  END IF;
  IF TG_TABLE_NAME = 'advisory_impact_attestations' THEN
    IF EXISTS (
      SELECT 1 FROM advisory_impact_assignment_attestations
      WHERE study_id = NEW.study_id AND agency_id = NEW.agency_id
        AND attested_by = NEW.attested_by
    ) THEN
      RAISE EXCEPTION 'QC attester and allocation verifier must be different people';
    END IF;
  ELSE
    IF EXISTS (
      SELECT 1 FROM advisory_impact_attestations
      WHERE study_id = NEW.study_id AND agency_id = NEW.agency_id
        AND attested_by = NEW.attested_by
    ) THEN
      RAISE EXCEPTION 'QC attester and allocation verifier must be different people';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER advisory_impact_qc_attestation_role_guard
  BEFORE INSERT ON advisory_impact_attestations
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_attestation_role_guard();
CREATE TRIGGER advisory_impact_allocation_attestation_role_guard
  BEFORE INSERT ON advisory_impact_assignment_attestations
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_attestation_role_guard();

CREATE FUNCTION advisory_impact_run_role_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  study_creator text;
  study_decider text;
  qc_attester text;
  allocation_attester text;
BEGIN
  SELECT s.created_by, s.decided_by, qc.attested_by, allocation.attested_by
    INTO study_creator, study_decider, qc_attester, allocation_attester
    FROM advisory_impact_studies s
    JOIN advisory_impact_attestations qc
      ON qc.id = NEW.attestation_id AND qc.agency_id = NEW.agency_id
        AND qc.study_id = NEW.study_id
    JOIN advisory_impact_assignment_attestations allocation
      ON allocation.id = NEW.allocation_attestation_id
        AND allocation.agency_id = NEW.agency_id
        AND allocation.study_id = NEW.study_id
    WHERE s.id = NEW.study_id AND s.agency_id = NEW.agency_id
      AND s.status = 'authorized'
    FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'only an authorized study with matching attestations can be analyzed';
  END IF;
  IF NEW.analyzed_by IN (study_creator, study_decider, qc_attester, allocation_attester) THEN
    RAISE EXCEPTION 'analyst must be separate from preparer, approver, and both attesters';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER advisory_impact_run_role_guard
  BEFORE INSERT ON advisory_impact_runs
  FOR EACH ROW EXECUTE FUNCTION advisory_impact_run_role_guard();

ALTER TABLE advisory_impact_assignment_attestations ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON advisory_impact_assignment_attestations
  FOR ALL TO qcp_app
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE ON advisory_impact_assignment_attestations TO qcp_app;
