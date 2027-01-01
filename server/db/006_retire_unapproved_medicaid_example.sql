-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Retires only the unapproved Virginia Medicaid sample versions once seeded automatically.
-- @module db/006_retire_unapproved_medicaid_example
-- @remarks
-- Data handled: Rule records only.
-- Access: trusted database migration.

-- Retain the prior example and its citations for history, but take the three
-- unapproved seed versions out of force. Leave approved edits and other rules alone.
UPDATE rule_records
SET status = 'retired',
    record = jsonb_set(record, '{status}', '"retired"'::jsonb),
    updated_at = now()
WHERE seeded_from = 'medicaid-va-community-engagement.json'
  AND status = 'active'
  AND record->>'changedBy' IS NULL
  AND rule_key IN (
    'medicaid.community_engagement.monthly_hours|US|2027-01-01',
    'medicaid.va.community_engagement.income_floor_cents|VA|2027-01-01',
    'medicaid.va.community_engagement.monthly_activity_route_met|VA|2027-01-01'
  );
