-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the optional second-party review (FNS Handbook 310 section 154.6): the decision of which cases are selected, made once from the case id and the agency seed, and the review records with their changes. Adds the case history kind for a second-party review.
-- @module db/024_second_party_review
-- @see FNS Handbook 310 section 154.6
-- @remarks
-- Data handled: agency, case and staff identifiers, and free text that says why a reviewer changed a finding. No direct identifiers are added.
-- Access: qcp_app reads and adds rows for its bound agency; it cannot change or delete them. The reporting and audit roles get no access.

CREATE TABLE second_party_selections (
  case_id text PRIMARY KEY REFERENCES cases (id),
  agency_id text NOT NULL,
  selected boolean NOT NULL,
  coverage text NOT NULL CHECK (coverage IN ('all', 'percent')),
  percent integer CHECK (percent IS NULL OR percent BETWEEN 1 AND 100),
  slice integer CHECK (slice IS NULL OR slice BETWEEN 0 AND 9999),
  decided_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((coverage = 'all' AND percent IS NULL AND slice IS NULL AND selected)
      OR (coverage = 'percent' AND percent IS NOT NULL AND slice IS NOT NULL AND selected = (slice < percent * 100)))
);
CREATE INDEX second_party_selections_decided ON second_party_selections (agency_id, decided_at);

CREATE TABLE second_party_reviews (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  reviewer_id text NOT NULL,
  first_reviewer_id text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('agrees', 'changes')),
  changes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(changes) = 'array'),
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 5 AND 2000),
  case_version_before integer NOT NULL,
  case_version_after integer NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reviewer_id <> first_reviewer_id),
  CHECK ((outcome = 'agrees' AND jsonb_array_length(changes) = 0)
      OR (outcome = 'changes' AND jsonb_array_length(changes) > 0 AND reason IS NOT NULL))
);
CREATE UNIQUE INDEX second_party_reviews_case ON second_party_reviews (case_id);

ALTER TABLE second_party_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE second_party_selections FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON second_party_selections
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT ON second_party_selections TO qcp_app;
REVOKE UPDATE, DELETE ON second_party_selections FROM qcp_app;
REVOKE ALL ON second_party_selections FROM qcp_reporting, qcp_audit_read;

ALTER TABLE second_party_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE second_party_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON second_party_reviews
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT ON second_party_reviews TO qcp_app;
REVOKE UPDATE, DELETE ON second_party_reviews FROM qcp_app;
REVOKE ALL ON second_party_reviews FROM qcp_reporting, qcp_audit_read;

-- The case history may hold a second-party review as its own kind.
ALTER TABLE case_events DROP CONSTRAINT case_events_kind_check;
ALTER TABLE case_events ADD CONSTRAINT case_events_kind_check CHECK (kind IN ('stage','assignment','regional_office','second_party_review'));
