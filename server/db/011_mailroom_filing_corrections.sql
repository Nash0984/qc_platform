-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Withdraws an incorrect case filing without changing its stored evidence or decisions.
-- @module db/011_mailroom_filing_corrections
-- @remarks Data handled: case and document IDs, correction times, and the retained filing.
-- Access: application staff services; correction details are not granted to reporting.

ALTER TABLE case_documents ADD COLUMN mailroom_withdrawn_at timestamptz;
ALTER TABLE case_documents ADD COLUMN mailroom_correction_pending boolean NOT NULL DEFAULT false;
ALTER TABLE case_documents ADD CONSTRAINT withdrawn_mail_state
  CHECK ((mailroom_withdrawn_at IS NULL OR state IN ('superseded','disposed'))
     AND (NOT mailroom_correction_pending OR
       (mailroom_withdrawn_at IS NOT NULL AND NOT scheduled_for_disposal)));

-- A correction files a new case-document identity; the earlier identity never changes case.
ALTER TABLE mailroom_work DROP CONSTRAINT mailroom_work_check;
ALTER TABLE mailroom_work ADD COLUMN correction_pending boolean NOT NULL DEFAULT false;
ALTER TABLE mailroom_work ADD CONSTRAINT mailroom_work_filing
  CHECK ((linked_document_id IS NULL OR match_case_id IS NOT NULL)
     AND (NOT correction_pending OR (linked_document_id IS NOT NULL AND resolved_at IS NULL)));
CREATE UNIQUE INDEX mailroom_work_document_idx ON mailroom_work (linked_document_id)
  WHERE linked_document_id IS NOT NULL;

CREATE TABLE mailroom_filing_corrections (
  agency_id text NOT NULL,
  work_id uuid NOT NULL,
  prior_document_id uuid PRIMARY KEY REFERENCES case_documents(id),
  prior_case_id text NOT NULL REFERENCES cases(id),
  withdrawn_at timestamptz NOT NULL,
  completed_at timestamptz,
  new_document_id uuid UNIQUE REFERENCES case_documents(id),
  new_case_id text REFERENCES cases(id),
  FOREIGN KEY (agency_id, work_id) REFERENCES mailroom_work (agency_id, id),
  CHECK ((new_document_id IS NULL) = (new_case_id IS NULL)),
  CHECK (new_case_id IS NULL OR (completed_at IS NOT NULL AND new_case_id <> prior_case_id))
);
CREATE INDEX mailroom_filing_corrections_case_idx
  ON mailroom_filing_corrections (agency_id, prior_case_id, withdrawn_at DESC);
REVOKE ALL ON mailroom_filing_corrections FROM qcp_reporting;
REVOKE DELETE ON mailroom_filing_corrections FROM qcp_app;
