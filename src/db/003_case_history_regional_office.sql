-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Lets case_events hold a Regional Office outcome (kind 'regional_office'), so a case's history runs past release to the Regional Office approval, return or disagreement. Safe to run again.
-- @module db/003_case_history_regional_office
-- @see DE-2.1; DE-2.4
-- @remarks
-- Data handled: no data; widens one CHECK constraint on case_events.
-- Access: database constraint that applies to every writer; case_events stays append-only.
ALTER TABLE case_events DROP CONSTRAINT IF EXISTS case_events_kind_check;
ALTER TABLE case_events ADD CONSTRAINT case_events_kind_check CHECK (kind IN ('stage','assignment','regional_office'));
