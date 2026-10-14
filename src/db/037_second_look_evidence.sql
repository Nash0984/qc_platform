-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates second_look_evidence (append-only back-test, hold-out and fairness results for one rule list, with the policy they are judged by) and ties each proposal that turns the screen on to one piece of evidence.
-- @module db/037_second_look_evidence
-- @see docs/SECOND_LOOK_DESIGN.md (Labels, validation and promotion); gate HG-10; SOD-5
-- @remarks
-- Data handled: counts, rates, group names, a digest of the labelled file and user ids; never a case key or household data.
-- Access: enforced by the service (second_look:configure to prepare; second_look:configure or second_look:read to view); a trigger refuses any edit, delete or truncate.
CREATE TABLE IF NOT EXISTS second_look_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^[A-Za-z0-9_.-]+budget(05|10)\.csv$'),
  roles TEXT NOT NULL CHECK (roles IN ('core','core,buffer')),
  -- Digest of the labelled cases that were scored, so the same file can be recognised later without keeping it here.
  cases_sha256 TEXT NOT NULL CHECK (cases_sha256 ~ '^[0-9a-f]{64}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases > 0),
  group_name TEXT NOT NULL,
  policy JSONB NOT NULL,
  backtest JSONB NOT NULL,
  holdout JSONB,
  fairness JSONB,
  health JSONB,
  prepared_by TEXT NOT NULL REFERENCES users(id),
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS second_look_evidence_list ON second_look_evidence (tenant_id, list_file, prepared_at DESC);
CREATE INDEX IF NOT EXISTS second_look_evidence_prepared_by ON second_look_evidence (prepared_by);

CREATE OR REPLACE FUNCTION second_look_evidence_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'second_look_evidence is append-only: prepare new evidence instead'; END $$;
DROP TRIGGER IF EXISTS second_look_evidence_no_change ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_change BEFORE UPDATE OR DELETE ON second_look_evidence FOR EACH ROW EXECUTE FUNCTION second_look_evidence_immutable();
DROP TRIGGER IF EXISTS second_look_evidence_no_truncate ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_truncate BEFORE TRUNCATE ON second_look_evidence FOR EACH STATEMENT EXECUTE FUNCTION second_look_evidence_immutable();

-- A proposal that turns the screen on names the evidence it relies on; the column is then as fixed as the rest of the proposal.
ALTER TABLE second_look_settings ADD COLUMN IF NOT EXISTS evidence_id TEXT REFERENCES second_look_evidence(id);
CREATE INDEX IF NOT EXISTS second_look_settings_evidence ON second_look_settings (evidence_id) WHERE evidence_id IS NOT NULL;

CREATE OR REPLACE FUNCTION second_look_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'second_look_settings is append-only: propose a new change instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.base_version <> OLD.base_version OR NEW.enabled <> OLD.enabled OR NEW.list_file <> OLD.list_file
     OR NEW.roles <> OLD.roles OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at
     OR NEW.evidence_id IS DISTINCT FROM OLD.evidence_id THEN
    RAISE EXCEPTION 'second_look_settings is append-only: the settings of a proposal cannot be edited';
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active','rejected','withdrawn')) OR (OLD.status = 'active' AND NEW.status = 'superseded') OR (OLD.status = NEW.status AND OLD.status IN ('superseded','rejected','withdrawn') AND NEW.version IS NOT DISTINCT FROM OLD.version)) THEN
    RAISE EXCEPTION 'second_look_settings is append-only: a decided change cannot be reopened';
  END IF;
  RETURN NEW;
END $$;
