-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Links a SNAP payment correction plan to its frozen review and stores the evidence entered at closure.
-- @module db/007_snap_payment_correction
-- @remarks
-- Data handled: a frozen result key, observed issuance amounts, and an agency evidence reference.
-- Access: corrective action service, within its existing agency scope.

ALTER TABLE corrective_actions
  ADD COLUMN payment_review_round INTEGER,
  ADD COLUMN payment_evidence JSONB,
  ADD CONSTRAINT ca_payment_review_fk
    FOREIGN KEY (case_id, payment_review_round) REFERENCES case_results (case_id, round),
  ADD CONSTRAINT ca_payment_evidence_at_close CHECK (
    (payment_review_round IS NULL AND payment_evidence IS NULL)
    OR (
      payment_review_round IS NOT NULL AND case_id IS NOT NULL
      AND ((status = 'closed') = (payment_evidence IS NOT NULL))
    )
  );
