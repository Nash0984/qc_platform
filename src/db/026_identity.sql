-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Household members and the person index number: member records, the person-number counter, and the link history.
-- @module db/026_identity
-- @remarks
-- Data handled: names are sealed. Date of birth and SSN last four are kept only as keyed hashes (never reversible, never shown).
-- Access: the application role only; append-only triggers refuse UPDATE and DELETE, so a correction is a new row and history is the record.
CREATE TABLE IF NOT EXISTS household_members (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  relationship TEXT NOT NULL,
  given_enc TEXT NOT NULL,
  family_enc TEXT NOT NULL,
  family_hash TEXT,
  dob_hash TEXT,
  ssn4_hash TEXT,
  hash_version SMALLINT NOT NULL DEFAULT 1,      -- which derived key made the three hashes, so a key can be replaced and the hashes rebuilt
  facts TEXT NOT NULL DEFAULT '{}',          -- the m.* facts eligibility reads, same shape as the eligibility block
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS household_members_case_idx ON household_members (case_id);
CREATE INDEX IF NOT EXISTS household_members_dob_idx ON household_members (tenant_id, dob_hash) WHERE dob_hash IS NOT NULL;

-- Person numbers are issued once and never reused. One number is one person within one State, never across States.
CREATE TABLE IF NOT EXISTS person_index (
  tenant_id TEXT NOT NULL,
  person_no INTEGER NOT NULL CHECK (person_no > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, person_no)
);

-- One atomic counter per State issues the numbers. A statement that reads the maximum and adds one can hand the same number to two requests at once; this cannot.
CREATE TABLE IF NOT EXISTS person_counters (
  tenant_id TEXT PRIMARY KEY,
  last_no INTEGER NOT NULL CHECK (last_no >= 0)
);
CREATE OR REPLACE FUNCTION person_counter_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'person counters cannot be removed'; END IF;
  IF NEW.last_no <> OLD.last_no + 1 THEN RAISE EXCEPTION 'person counters only move forward by one'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS person_counters_guard_trg ON person_counters;
CREATE TRIGGER person_counters_guard_trg BEFORE UPDATE OR DELETE ON person_counters FOR EACH ROW EXECUTE FUNCTION person_counter_guard();

-- Who each member is. The current link is the latest event for the member.
CREATE TABLE IF NOT EXISTS person_links (
  seq BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES household_members(id),
  event TEXT NOT NULL CHECK (event IN ('link','unlink')),
  person_no INTEGER,
  method TEXT NOT NULL CHECK (method IN ('new','exact','confirmed','undone')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, person_no) REFERENCES person_index (tenant_id, person_no),
  CHECK ((event = 'link' AND person_no IS NOT NULL) OR (event = 'unlink' AND person_no IS NULL))
);
CREATE INDEX IF NOT EXISTS person_links_member_idx ON person_links (member_id, seq DESC);
CREATE INDEX IF NOT EXISTS person_links_person_idx ON person_links (tenant_id, person_no);

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['household_members','person_index','person_links'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_append_only ON %I', t, t);
    EXECUTE format('CREATE TRIGGER %I_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ops_append_only()', t, t);
  END LOOP;
END $$;
