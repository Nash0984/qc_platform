-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- Rule records and the approved change history remain; only import bookkeeping is removed.
ALTER TABLE rule_records DROP COLUMN seeded_from;
DROP TABLE rule_start_corrections;
