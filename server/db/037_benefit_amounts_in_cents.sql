-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Stores the monthly benefit before a notice of change, and the benefit a hearing holds, as whole cents like every other money column.
-- @module db/037_benefit_amounts_in_cents
-- @see https://www.ecfr.gov/current/title-7/section-273.15 (7 CFR 273.15(k)(1), benefit continues at the earlier amount while a hearing is pending)
-- @remarks Data handled: a household's monthly benefit amount on notice and hearing records; existing dollar values are multiplied by 100 and rounded.
-- Access: trusted database migration; the app role keeps its existing rights on notice_anchors and hearings.

ALTER TABLE notice_anchors RENAME COLUMN prior_benefit TO prior_benefit_cents;
ALTER TABLE notice_anchors
  ALTER COLUMN prior_benefit_cents TYPE INTEGER USING round(prior_benefit_cents * 100)::integer;
ALTER TABLE notice_anchors
  ADD CONSTRAINT notice_anchors_prior_benefit_cents_not_negative
  CHECK (prior_benefit_cents IS NULL OR prior_benefit_cents >= 0);

ALTER TABLE hearings RENAME COLUMN frozen_benefit TO frozen_benefit_cents;
ALTER TABLE hearings
  ALTER COLUMN frozen_benefit_cents TYPE INTEGER USING round(frozen_benefit_cents * 100)::integer;
ALTER TABLE hearings
  ADD CONSTRAINT hearings_frozen_benefit_cents_not_negative
  CHECK (frozen_benefit_cents IS NULL OR frozen_benefit_cents >= 0);
