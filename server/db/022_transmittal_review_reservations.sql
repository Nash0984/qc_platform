-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Reserves a frozen review round for one SNAP-QCS upload file at a time, so the same review round cannot be in two files.
-- @module db/022_transmittal_review_reservations
-- @remarks
-- Data handled: agency, case, frozen review round and upload file identifiers. No personal data.
-- Access: qcp_app reads, adds and deletes rows for its bound agency. The reporting and audit roles get no access.

CREATE TABLE transmittal_review_reservations (
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  review_round integer NOT NULL CHECK (review_round > 0),
  transmittal_id text NOT NULL REFERENCES transmittals (id),
  PRIMARY KEY (agency_id, case_id, review_round)
);
CREATE INDEX transmittal_review_reservations_file
  ON transmittal_review_reservations (agency_id, transmittal_id);

-- Upload files made before this table existed hold their cases only in case_ids.
-- Give each open file the round that was frozen when it was made. The oldest file
-- keeps a round that two older files both held; the other file then fails the
-- approval check, so it cannot be approved or sent.
INSERT INTO transmittal_review_reservations (agency_id, case_id, review_round, transmittal_id)
SELECT t.agency_id, c.case_id, r.round, t.id
  FROM transmittals t
  CROSS JOIN LATERAL jsonb_array_elements_text(t.case_ids::jsonb) AS c(case_id)
  CROSS JOIN LATERAL (
    SELECT max(f.round) AS round FROM (
      SELECT round, frozen_at FROM case_results WHERE case_id = c.case_id AND t.case_type = 'Active'
      UNION ALL
      SELECT round, frozen_at FROM negative_case_results WHERE case_id = c.case_id AND t.case_type = 'Negative'
    ) f
    WHERE f.frozen_at <= t.created_at
  ) r
 WHERE t.status IN ('drafted', 'approved', 'released')
   AND r.round IS NOT NULL
   AND EXISTS (SELECT 1 FROM cases k WHERE k.id = c.case_id AND k.agency_id = t.agency_id)
 ORDER BY t.created_at, t.id
ON CONFLICT DO NOTHING;

ALTER TABLE transmittal_review_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE transmittal_review_reservations FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON transmittal_review_reservations
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, DELETE ON transmittal_review_reservations TO qcp_app;
REVOKE ALL ON transmittal_review_reservations FROM qcp_reporting, qcp_audit_read;
