-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the current FNS-245 report snapshot to each newly cleared negative review round.
-- @module db/008_fns245_reporting
-- @remarks
-- Data handled: reporting identifiers, coded review facts, dates and the findings narrative.
-- Access: existing agency-scoped negative result permissions and immutable-result triggers.

ALTER TABLE negative_case_results ADD COLUMN fns245_report JSONB;
