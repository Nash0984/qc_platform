-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the monthly sample frame, the annual sample plan and the list of drawn cases, so intake can refuse a record that was not selected. The list is append-only apart from linking the created case.
-- @module db/025_sample_frames
-- @see 7 CFR 275.11(a)(2)(iii)/(iv)
-- @remarks
-- Data handled: review and case numbers of sampled cases; no names or other identifiers.
-- Access: enforced by caller; a trigger blocks deletes and edits to the sample list.
CREATE TABLE IF NOT EXISTS sample_frames (
  tenant_id text NOT NULL,
  sample_month text NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  universe_size integer NOT NULL CHECK (universe_size >= 0),
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, sample_month, case_type)
);

CREATE TABLE IF NOT EXISTS sample_plans (
  tenant_id text NOT NULL,
  fiscal_year integer NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  avg_monthly_caseload integer NOT NULL CHECK (avg_monthly_caseload >= 0),
  formula text NOT NULL CHECK (formula IN ('standard','reduced')),
  required_annual integer NOT NULL,
  rule_id text NOT NULL,
  rule_tier integer NOT NULL,
  reliability_statement boolean NOT NULL DEFAULT false,   -- the sampling-plan statement 275.11(a)(2)(iii)/(iv) that the reduced formulas require
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, fiscal_year, case_type)
);

CREATE TABLE IF NOT EXISTS sample_list (
  tenant_id text NOT NULL,
  sample_month text NOT NULL,
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  review_no text NOT NULL,
  case_number text NOT NULL,
  loaded_by text NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  case_id text REFERENCES cases(id),
  PRIMARY KEY (tenant_id, review_no)
);
CREATE INDEX IF NOT EXISTS sample_list_month_idx ON sample_list (tenant_id, sample_month, case_type);

-- A frame or plan that has been used is corrected by writing a new value, never by deleting history: changes are kept in the audit chain.
-- The list is append-only apart from linking the case that was created from a row.
CREATE OR REPLACE FUNCTION sample_list_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the sample list cannot be deleted from'; END IF;
  IF NEW.review_no IS DISTINCT FROM OLD.review_no OR NEW.case_number IS DISTINCT FROM OLD.case_number OR NEW.sample_month IS DISTINCT FROM OLD.sample_month OR NEW.case_type IS DISTINCT FROM OLD.case_type THEN
    RAISE EXCEPTION 'a sample list row cannot be edited';
  END IF;
  IF OLD.case_id IS NOT NULL AND NEW.case_id IS DISTINCT FROM OLD.case_id THEN RAISE EXCEPTION 'a sample list row is already linked to a case'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sample_list_guard_trg ON sample_list;
CREATE TRIGGER sample_list_guard_trg BEFORE UPDATE OR DELETE ON sample_list FOR EACH ROW EXECUTE FUNCTION sample_list_guard();
