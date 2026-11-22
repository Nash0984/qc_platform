-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the last advisory neural reading for each mailroom item.
-- @module db/010_mailroom_neural_reading
-- @remarks Data handled: page references, recognized heading category, and the applicable rule citation.
-- Access: inherits mailroom permissions and agency scoping.

ALTER TABLE mailroom_work ADD COLUMN reading jsonb;
