-- The result a case was cleared with, frozen at clearance: what was computed, from which inputs, under which dated rules and evidence tiers.
-- Later rule changes never alter it; the transmittal is built from this row, not recomputed.
CREATE TABLE IF NOT EXISTS case_results (
  case_id      text PRIMARY KEY REFERENCES cases(id),
  tenant_id    text NOT NULL,
  item8        integer NOT NULL CHECK (item8 BETWEEN 1 AND 4),
  allotment_cents  bigint NOT NULL,
  error_amount_cents bigint NOT NULL CHECK (error_amount_cents >= 0),
  below_tier   boolean NOT NULL,
  input_hash   text NOT NULL CHECK (input_hash ~ '^[0-9a-f]{64}$'),
  rule_trace   text NOT NULL,
  frozen_by    text NOT NULL,
  frozen_at    timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION case_results_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'a frozen case result cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS case_results_no_change ON case_results;
CREATE TRIGGER case_results_no_change BEFORE UPDATE OR DELETE ON case_results FOR EACH ROW EXECUTE FUNCTION case_results_immutable();
DROP TRIGGER IF EXISTS case_results_no_truncate ON case_results;
CREATE TRIGGER case_results_no_truncate BEFORE TRUNCATE ON case_results FOR EACH STATEMENT EXECUTE FUNCTION case_results_immutable();
