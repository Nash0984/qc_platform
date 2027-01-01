-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Lets the database refuse a second open break-glass request for one agency, so two requests sent at the same moment cannot both be saved.
-- @module db/035_break_glass_one_open_request
-- @remarks Data handled: break-glass request status only; no personal data is added.
-- Access: trusted database migration; the app role keeps its existing rights on break_glass_requests.

CREATE UNIQUE INDEX IF NOT EXISTS break_glass_requests_one_open
  ON break_glass_requests (agency_id)
  WHERE status IN ('pending', 'enabled');
