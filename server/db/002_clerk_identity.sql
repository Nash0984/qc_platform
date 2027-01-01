-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds explicit Clerk identity links and provider-bound application sessions.
-- @module db/002_clerk_identity
-- @remarks
-- Data handled: provider issuer, subject and session identifiers, never credentials.
-- Access: migration operator; application reads and writes agency-bound links after proof of both accounts.

-- Explicit links only. Never resolve by email, groups, or provider metadata.
CREATE TABLE clerk_identities (
  agency_id TEXT NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (issuer, subject),
  UNIQUE (agency_id, user_id)
);
ALTER TABLE sessions ADD COLUMN clerk_session_id TEXT;
ALTER TABLE sessions ADD COLUMN clerk_issuer TEXT;
ALTER TABLE sessions ADD COLUMN clerk_subject TEXT;
ALTER TABLE sessions ADD COLUMN clerk_verified_until TIMESTAMPTZ;
ALTER TABLE sessions ADD CONSTRAINT sessions_clerk_pair CHECK (
  (clerk_session_id IS NULL AND clerk_issuer IS NULL AND clerk_subject IS NULL AND clerk_verified_until IS NULL)
  OR (clerk_session_id IS NOT NULL AND clerk_issuer IS NOT NULL AND clerk_subject IS NOT NULL AND clerk_verified_until IS NOT NULL)
);
