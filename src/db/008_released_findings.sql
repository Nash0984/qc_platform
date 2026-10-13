-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds a trigger on cases that fixes the findings of a cleared case and of a case released to FNS, so only the release step can touch them. The database enforces this, not just the application.
-- @module db/008_released_findings
-- @see Handbook 310 section 1240
-- @remarks
-- Data handled: none - compares case columns but stores nothing new.
-- Access: none - a database trigger that applies to every writer.
CREATE OR REPLACE FUNCTION cases_protect_findings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.stage = 6 AND (NEW.stage IS DISTINCT FROM OLD.stage OR NEW.data IS DISTINCT FROM OLD.data OR NEW.item8 IS DISTINCT FROM OLD.item8
      OR NEW.error_amount IS DISTINCT FROM OLD.error_amount OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
      OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at) THEN
    RAISE EXCEPTION 'findings of a case released to FNS cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.stage = 5 AND (NEW.item8 IS DISTINCT FROM OLD.item8 OR NEW.error_amount IS DISTINCT FROM OLD.error_amount
      OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at
      OR (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.stage <> 6)) THEN
    RAISE EXCEPTION 'a cleared case can only be released to FNS, not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cases_protect_findings ON cases;
CREATE TRIGGER cases_protect_findings BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_protect_findings();
