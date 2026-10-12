-- DE-2.4: the Regional Office's outcome on a released case. A return reopens the case; each clearance after a return freezes a new result round.
CREATE TABLE IF NOT EXISTS regional_outcomes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('approved','returned','disagreement')),
  letter_date DATE NOT NULL,
  note TEXT NOT NULL,
  dispute_id TEXT,
  reopened_to TEXT,
  prior_item8 INTEGER,
  prior_error_cents BIGINT,
  recorded_by TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS regional_outcomes_append_only ON regional_outcomes;
CREATE TRIGGER regional_outcomes_append_only BEFORE UPDATE OR DELETE ON regional_outcomes FOR EACH ROW EXECUTE FUNCTION ops_append_only();

ALTER TABLE case_results ADD COLUMN IF NOT EXISTS round INTEGER NOT NULL DEFAULT 1;
DO $$ BEGIN
  IF (SELECT count(*) FROM information_schema.key_column_usage WHERE table_name='case_results' AND constraint_name='case_results_pkey') = 1 THEN
    ALTER TABLE case_results DROP CONSTRAINT case_results_pkey;
    ALTER TABLE case_results ADD PRIMARY KEY (case_id, round);
  END IF;
END $$;

-- Only a recorded Regional Office return lifts the release lock, for that one case, inside one transaction.
CREATE OR REPLACE FUNCTION cases_protect_findings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE released integer := stage_mark('released'); cleared integer := stage_mark('cleared');
BEGIN
  IF current_setting('qcp.regional_return', true) = OLD.id THEN RETURN NEW; END IF;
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
