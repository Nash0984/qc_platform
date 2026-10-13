-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Indexes on the foreign-key columns the application looks rows up by, so opening a case, a reviewer's queue, or a person's sessions does not scan the whole table as it grows.
-- @module db/027_foreign_key_indexes
-- @remarks
-- Data handled: none; indexes hold only ids that already exist in the tables.
-- Access: the application role only; safe to run repeatedly. People-reference columns that are never searched (created_by, decided_by, assigned_by, cleared_by) are deliberately left unindexed, because each index slows every write.
CREATE INDEX IF NOT EXISTS cases_reviewer ON cases (reviewer_id);
CREATE INDEX IF NOT EXISTS contacts_case ON contacts (case_id);
CREATE INDEX IF NOT EXISTS clearances_case ON clearances (case_id);
CREATE INDEX IF NOT EXISTS hitl_tasks_case ON hitl_tasks (case_id);
CREATE INDEX IF NOT EXISTS disputes_case ON disputes (case_id);
CREATE INDEX IF NOT EXISTS regional_outcomes_case ON regional_outcomes (case_id);
CREATE INDEX IF NOT EXISTS sample_list_case ON sample_list (case_id);
CREATE INDEX IF NOT EXISTS callback_requests_case ON callback_requests (case_id);
CREATE INDEX IF NOT EXISTS document_verifications_document ON document_verifications (document_id);
CREATE INDEX IF NOT EXISTS document_disposals_document ON document_disposals (document_id);
CREATE INDEX IF NOT EXISTS alert_actions_alert ON alert_actions (alert_id);
CREATE INDEX IF NOT EXISTS letters_batch ON letters (batch_id);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS api_keys_user ON api_keys (user_id);
CREATE INDEX IF NOT EXISTS recovery_codes_user ON recovery_codes (user_id);
CREATE INDEX IF NOT EXISTS webauthn_credentials_user ON webauthn_credentials (user_id);
