-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Version-bound confirmation of eligibility facts and replay evidence for a human QC clearance.
-- @module db/012_case_eligibility_advice
-- Data handled: case-scoped calculation evidence. No chat wording is copied into the decision record.
-- Access: appended and read by the case service; not granted to reporting.

ALTER TABLE policy_chat_exchanges ADD COLUMN eligibility_advice jsonb;

CREATE TABLE case_eligibility_verifications (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  case_version integer NOT NULL,
  input_hash text NOT NULL,
  verified_by text NOT NULL REFERENCES users(id),
  verified_at timestamptz NOT NULL DEFAULT now(),
  evidence_reference text NOT NULL
);
CREATE INDEX case_eligibility_verifications_case ON case_eligibility_verifications (agency_id, case_id, verified_at DESC);

-- The official QC record retains its reviewed evidence independently of chat retention.
CREATE TABLE case_clearance_eligibility_evidence (
  clearance_id integer PRIMARY KEY REFERENCES clearances(id),
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  exchange_id text NOT NULL,
  exchange_created_at timestamptz NOT NULL,
  advice jsonb NOT NULL,
  reviewed_case_version integer NOT NULL
);
CREATE INDEX case_clearance_eligibility_exchange ON case_clearance_eligibility_evidence (agency_id, case_id, exchange_id);

GRANT SELECT, INSERT ON case_eligibility_verifications, case_clearance_eligibility_evidence TO qcp_app;
REVOKE UPDATE, DELETE ON case_eligibility_verifications, case_clearance_eligibility_evidence FROM qcp_app;
REVOKE ALL ON case_eligibility_verifications, case_clearance_eligibility_evidence FROM qcp_reporting;
