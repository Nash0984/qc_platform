-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates iee_mappings: the governed, versioned mapping from one State's eligibility-system extract layout to the platform's case model. A mapping is proposed, then approved or rejected by the State QC Director; the approved row with the highest version for a State is the one in force.
-- @module db/034_iee_mappings
-- @see docs/IEE_ADAPTERS_DESIGN.md (Governance and permissions); gate HG-11; SOD-6
-- @remarks
-- Data handled: a layout description (column names, units, code lists), free-text reasons and user ids; no case or personal data.
-- Access: enforced by the service (iee:configure to propose; the HG-11 gate, a director with a fresh second factor who did not propose it, to approve); a trigger lets only the status and decision columns change, and only forward.
CREATE TABLE IF NOT EXISTS iee_mappings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Two-letter State code; a test-only mapping uses the code of the composite example.
  state_code TEXT NOT NULL CHECK (state_code ~ '^[A-Z]{2,10}$'),
  -- Assigned when approved; the active mapping for a State is its row with the highest version. Rolling back is a new proposal.
  version INTEGER,
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  mapping TEXT NOT NULL,
  mapping_sha256 TEXT NOT NULL CHECK (mapping_sha256 ~ '^[0-9a-f]{64}$'),
  test_only BOOLEAN NOT NULL DEFAULT false,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected','withdrawn')),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  CHECK (status <> 'active' OR version IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS iee_mappings_version ON iee_mappings (tenant_id, state_code, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS iee_mappings_status ON iee_mappings (tenant_id, state_code, status);
CREATE INDEX IF NOT EXISTS iee_mappings_proposed_by ON iee_mappings (proposed_by);
CREATE INDEX IF NOT EXISTS iee_mappings_decided_by ON iee_mappings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION iee_mappings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'iee_mappings is append-only: propose a new mapping instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.state_code <> OLD.state_code OR NEW.base_version <> OLD.base_version OR NEW.mapping <> OLD.mapping
     OR NEW.mapping_sha256 <> OLD.mapping_sha256 OR NEW.test_only <> OLD.test_only OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at THEN
    RAISE EXCEPTION 'iee_mappings is append-only: a proposed mapping cannot be edited';
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active','rejected','withdrawn')) OR (OLD.status = 'active' AND NEW.status = 'superseded') OR (OLD.status = NEW.status AND OLD.status IN ('superseded','rejected','withdrawn') AND NEW.version IS NOT DISTINCT FROM OLD.version)) THEN
    RAISE EXCEPTION 'iee_mappings is append-only: a decided mapping cannot be reopened';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS iee_mappings_no_edit ON iee_mappings;
CREATE TRIGGER iee_mappings_no_edit BEFORE UPDATE OR DELETE ON iee_mappings FOR EACH ROW EXECUTE FUNCTION iee_mappings_guard();
DROP TRIGGER IF EXISTS iee_mappings_no_truncate ON iee_mappings;
CREATE TRIGGER iee_mappings_no_truncate BEFORE TRUNCATE ON iee_mappings FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
