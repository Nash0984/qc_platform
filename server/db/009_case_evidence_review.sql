-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Records versioned evidence decisions and applications to the SNAP QC computation.
-- @module db/009_case_evidence_review
-- @remarks Evidence amounts and reasons are case records, not operational logs.
-- Data handled: document versions, staff verification, wages, and calculation history.
-- Access: insert/read by qcp_app; no direct reporting role access.

ALTER TABLE case_document_versions ADD COLUMN malware_scanned_at timestamptz;

CREATE TABLE case_wage_extractions (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  document_id uuid NOT NULL,
  document_version integer NOT NULL,
  requested_by text NOT NULL,
  extracted_at timestamptz NOT NULL DEFAULT now(),
  suggestion jsonb NOT NULL,
  FOREIGN KEY (document_id, document_version) REFERENCES case_document_versions (document_id, version)
);
CREATE INDEX case_wage_extractions_version_idx ON case_wage_extractions (agency_id, document_id, document_version);

CREATE TABLE case_evidence_reviews (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  case_version integer NOT NULL,
  rule_id text NOT NULL,
  rule_version jsonb NOT NULL,
  source jsonb NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('confirmed','insufficient','contradictory')),
  fact jsonb,
  reason text NOT NULL,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  review_order bigint GENERATED ALWAYS AS IDENTITY,
  CHECK ((outcome = 'confirmed') = (fact IS NOT NULL))
);
CREATE INDEX case_evidence_reviews_case_idx ON case_evidence_reviews (agency_id, case_id, review_order DESC);

ALTER TABLE case_results
  ADD COLUMN evidence_review_id uuid REFERENCES case_evidence_reviews (id),
  ADD COLUMN evidence_calculation jsonb,
  ADD CONSTRAINT case_results_evidence_check CHECK ((evidence_review_id IS NULL) = (evidence_calculation IS NULL));

CREATE TABLE case_evidence_applications (
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  case_version integer NOT NULL,
  review_id uuid NOT NULL REFERENCES case_evidence_reviews (id),
  applied_by text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now(),
  calculation jsonb NOT NULL,
  PRIMARY KEY (case_id, case_version)
);

GRANT SELECT, INSERT ON case_evidence_reviews, case_evidence_applications, case_wage_extractions TO qcp_app;
REVOKE UPDATE, DELETE ON case_evidence_reviews, case_evidence_applications, case_wage_extractions FROM qcp_app;
REVOKE ALL ON case_evidence_reviews, case_evidence_applications, case_wage_extractions FROM qcp_reporting;
