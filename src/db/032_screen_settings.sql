-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates screen_settings (versioned, governed settings for the risk screen: on or off, which delivered rule list, which rule roles) and records on each file run the settings version it ran under.
-- @module db/032_screen_settings
-- @see docs/RISK_SCREEN_DESIGN.md (Human control); gate HG-10; SOD-5
-- @remarks
-- Data handled: a list file name, rule roles, free-text reasons and user ids; no case or personal data.
-- Access: enforced by the service (screen:configure to propose; the HG-10 gate, a director with a fresh second factor who did not propose it, to approve); a trigger lets only the status and decision columns change, and only forward.
CREATE TABLE IF NOT EXISTS screen_settings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Assigned when the change is approved; the active settings are the row with the highest version. Rolling back is a new proposal.
  version INTEGER,
  -- The version that was active when this was proposed (0 when nothing was). Approval is refused if that has moved.
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  enabled BOOLEAN NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^[A-Za-z0-9_.-]+budget(05|10)\.csv$'),
  roles TEXT NOT NULL CHECK (roles IN ('core','core,buffer')),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected','withdrawn')),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  CHECK (status <> 'active' OR version IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS screen_settings_version ON screen_settings (tenant_id, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS screen_settings_status ON screen_settings (tenant_id, status);
CREATE INDEX IF NOT EXISTS screen_settings_proposed_by ON screen_settings (proposed_by);
CREATE INDEX IF NOT EXISTS screen_settings_decided_by ON screen_settings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION screen_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'screen_settings is append-only: propose a new change instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.base_version <> OLD.base_version OR NEW.enabled <> OLD.enabled OR NEW.list_file <> OLD.list_file
     OR NEW.roles <> OLD.roles OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at THEN
    RAISE EXCEPTION 'screen_settings is append-only: the settings of a proposal cannot be edited';
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active','rejected','withdrawn')) OR (OLD.status = 'active' AND NEW.status = 'superseded') OR (OLD.status = NEW.status AND OLD.status IN ('superseded','rejected','withdrawn') AND NEW.version IS NOT DISTINCT FROM OLD.version)) THEN
    RAISE EXCEPTION 'screen_settings is append-only: a decided change cannot be reopened';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS screen_settings_no_edit ON screen_settings;
CREATE TRIGGER screen_settings_no_edit BEFORE UPDATE OR DELETE ON screen_settings FOR EACH ROW EXECUTE FUNCTION screen_settings_guard();
DROP TRIGGER IF EXISTS screen_settings_no_truncate ON screen_settings;
CREATE TRIGGER screen_settings_no_truncate BEFORE TRUNCATE ON screen_settings FOR EACH STATEMENT EXECUTE FUNCTION screen_runs_immutable();

ALTER TABLE screen_runs ADD COLUMN IF NOT EXISTS settings_version INTEGER;
