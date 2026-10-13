-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Hardens audit_log: a unique index stops the hash chain from forking, and a statement trigger blocks TRUNCATE.
-- @module db/006_audit_hardening
-- @remarks
-- Data handled: none - touches only the audit log's structure.
-- Access: none - database constraints that apply to every writer.
-- Two entries cannot extend the same previous entry: a fork of the hash chain is refused by the database, not just avoided by the application.
CREATE UNIQUE INDEX IF NOT EXISTS audit_log_one_successor ON audit_log (tenant_id, prev_hash);
-- TRUNCATE does not fire row triggers, so the append-only rule needs its own statement trigger.
DROP TRIGGER IF EXISTS audit_no_truncate ON audit_log;
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();
