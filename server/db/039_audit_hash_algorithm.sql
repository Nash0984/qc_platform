-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Marks how each audit row was hashed, so the log can move from plain SHA-256 to HMAC-SHA-256 with a key held outside the database.
-- @module db/039_audit_hash_algorithm
-- @remarks Data handled: a short method name per audit row; no personal data. Every existing row is marked sha256, which is how it was hashed.
-- Access: the existing audit_log grants cover the new column; the append-only trigger still blocks update and delete.

ALTER TABLE audit_log
  ADD COLUMN IF NOT EXISTS hash_alg text NOT NULL DEFAULT 'sha256'
  CHECK (hash_alg IN ('sha256', 'hmac-sha256'));
