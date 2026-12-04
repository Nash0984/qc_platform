-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds email ownership challenges and visitor-owned practice records; never copies agency cases.
-- @module db/032_visitor_practice
-- @remarks Data handled: email challenge hashes, visitor identity boundaries and private practice work.
-- Access: agency row policies and immutable visitor identities; no existing records are changed or reassigned.

CREATE TABLE practice_email_challenges (
  agency_id text NOT NULL,
  email text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  PRIMARY KEY (agency_id, email)
);
CREATE TABLE practice_accounts (
  user_id text PRIMARY KEY REFERENCES users(id),
  agency_id text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now(),
  tour_step int NOT NULL DEFAULT 0 CHECK (tour_step BETWEEN 0 AND 4),
  tour_status text NOT NULL DEFAULT 'new' CHECK (tour_status IN ('new','active','skipped','complete')),
  content_version text,
  UNIQUE (agency_id, user_id)
);
CREATE TABLE practice_cases (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  user_id text NOT NULL,
  template_id text NOT NULL,
  content text NOT NULL,
  review text NOT NULL DEFAULT '{"note":"","nextAction":"","evidenceReviewed":false}',
  calculation text,
  ready boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  FOREIGN KEY (agency_id, user_id) REFERENCES practice_accounts(agency_id, user_id),
  UNIQUE (agency_id, user_id, template_id)
);
CREATE INDEX practice_cases_owner ON practice_cases(agency_id, user_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['practice_email_challenges','practice_accounts','practice_cases'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY qcp_tenant_isolation ON %I FOR ALL TO qcp_app USING (agency_id = qcp_current_agency()) WITH CHECK (agency_id = qcp_current_agency())', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO qcp_app', t);
  END LOOP;
END $$;

-- A visitor's identity boundary survives role edits. The application may never
-- remove or reassign the marker to turn a public signup into an agency account.
CREATE FUNCTION preserve_practice_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR NEW.user_id <> OLD.user_id OR NEW.agency_id <> OLD.agency_id THEN
    RAISE EXCEPTION 'Practice account identity cannot be removed or reassigned';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER practice_identity_immutable BEFORE UPDATE OR DELETE ON practice_accounts
FOR EACH ROW EXECUTE FUNCTION preserve_practice_identity();
