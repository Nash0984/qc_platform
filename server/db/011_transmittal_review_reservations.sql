-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Reserves a frozen review round for one SNAP-QCS file at a time.
-- @module db/011_transmittal_review_reservations
-- @remarks Data handled: agency, case, frozen round, and transmittal identifiers.
-- Access: limited to the application login for the agency.

ALTER TABLE cases ADD CONSTRAINT cases_agency_id_id_key UNIQUE (agency_id, id);
ALTER TABLE transmittals ADD CONSTRAINT transmittals_agency_id_id_key UNIQUE (agency_id, id);

CREATE TABLE transmittal_review_reservations (
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  review_round INTEGER NOT NULL CHECK (review_round > 0),
  transmittal_id TEXT NOT NULL,
  PRIMARY KEY (agency_id, case_id, review_round),
  FOREIGN KEY (agency_id, case_id) REFERENCES cases (agency_id, id),
  FOREIGN KEY (agency_id, transmittal_id) REFERENCES transmittals (agency_id, id)
);
CREATE INDEX transmittal_review_reservations_file
  ON transmittal_review_reservations (agency_id, transmittal_id);

ALTER TABLE transmittal_review_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY transmittal_review_reservations_agency ON transmittal_review_reservations
  TO qcp_app USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());

-- Older files store only case IDs, not their frozen rounds. Do not infer
-- historical rounds or modify old files; the draft and approval checks still
-- honor their recorded membership.
CREATE INDEX transmittals_open_cases
  ON transmittals USING GIN ((case_ids::jsonb))
  WHERE status IN ('drafted', 'approved', 'released');
