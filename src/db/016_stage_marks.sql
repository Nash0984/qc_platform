-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds workflow_marks and stage_mark() so the cleared and released protections on cases follow each state's own stage names rather than fixed numbers, and replaces the cases_protect_findings trigger to use them.
-- @module db/016_stage_marks
-- @see Handbook 310 section 1240 (see 008_released_findings.sql)
-- @remarks
-- Data handled: none - stage numbers only.
-- Access: none - a database trigger that applies to every writer.
CREATE TABLE IF NOT EXISTS workflow_marks (kind text PRIMARY KEY, idx integer NOT NULL);
CREATE OR REPLACE FUNCTION stage_mark(k text) RETURNS integer LANGUAGE plpgsql STABLE AS $$
DECLARE v integer;
BEGIN
  SELECT idx INTO v FROM workflow_marks WHERE kind = k;
  IF v IS NULL THEN RAISE EXCEPTION 'workflow stage "%" is not configured', k USING ERRCODE = 'check_violation'; END IF;
  RETURN v;
END $$;
CREATE OR REPLACE FUNCTION cases_protect_findings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE released integer := stage_mark('released'); cleared integer := stage_mark('cleared');
BEGIN
  IF OLD.stage = released AND (NEW.stage IS DISTINCT FROM OLD.stage OR NEW.data IS DISTINCT FROM OLD.data OR NEW.item8 IS DISTINCT FROM OLD.item8
      OR NEW.error_amount IS DISTINCT FROM OLD.error_amount OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
      OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at) THEN
    RAISE EXCEPTION 'findings of a case released to FNS cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.stage = cleared AND (NEW.item8 IS DISTINCT FROM OLD.item8 OR NEW.error_amount IS DISTINCT FROM OLD.error_amount
      OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at
      OR (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.stage <> released)) THEN
    RAISE EXCEPTION 'a cleared case can only be released to FNS, not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
