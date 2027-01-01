-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the record of requests from the FNS Regional Office for case records (7 CFR 275.21(b)(3)), with the date received, the due date and the answer, and adds the alert trigger that watches them.
-- @module db/023_regional_record_requests
-- @see 7 CFR 275.21(b)(3)
-- @remarks
-- Data handled: agency, case and staff identifiers, dates, and free text that says what the Regional Office asked for and what the agency sent. No direct identifiers are added.
-- Access: qcp_app reads, adds and answers rows for its bound agency; it cannot delete. The reporting and audit roles get no access.

CREATE TABLE regional_record_requests (
  id text PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases (id),
  received_date date NOT NULL,
  request_text text NOT NULL CHECK (char_length(request_text) BETWEEN 5 AND 2000),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  rule_days integer NOT NULL CHECK (rule_days > 0),
  due_date date NOT NULL,
  recorded_by text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  supplied_date date,
  supplied_note text CHECK (supplied_note IS NULL OR char_length(supplied_note) BETWEEN 5 AND 2000),
  answered_by text,
  answered_at timestamptz,
  CHECK (due_date = received_date + rule_days),
  CHECK ((supplied_date IS NULL) = (supplied_note IS NULL)
     AND (supplied_date IS NULL) = (answered_by IS NULL)
     AND (supplied_date IS NULL) = (answered_at IS NULL)),
  CHECK (supplied_date IS NULL OR supplied_date >= received_date)
);
CREATE INDEX regional_record_requests_case ON regional_record_requests (agency_id, case_id);
CREATE INDEX regional_record_requests_open ON regional_record_requests (agency_id, due_date) WHERE supplied_date IS NULL;

-- A request is never removed or edited. The one allowed change is the answer, written once on an open request.
CREATE FUNCTION regional_record_requests_set_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'a Regional Office records request cannot be removed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.supplied_date IS NOT NULL THEN
    RAISE EXCEPTION 'a Regional Office records request already has its answer' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.agency_id IS DISTINCT FROM OLD.agency_id
     OR NEW.case_id IS DISTINCT FROM OLD.case_id OR NEW.received_date IS DISTINCT FROM OLD.received_date
     OR NEW.request_text IS DISTINCT FROM OLD.request_text OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.rule_days IS DISTINCT FROM OLD.rule_days OR NEW.due_date IS DISTINCT FROM OLD.due_date
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.recorded_at IS DISTINCT FROM OLD.recorded_at THEN
    RAISE EXCEPTION 'only the answer to a Regional Office records request can be added' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER regional_record_requests_set_once_trg BEFORE UPDATE OR DELETE ON regional_record_requests
  FOR EACH ROW EXECUTE FUNCTION regional_record_requests_set_once();

ALTER TABLE regional_record_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE regional_record_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON regional_record_requests
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE ON regional_record_requests TO qcp_app;
REVOKE DELETE ON regional_record_requests FROM qcp_app;
REVOKE ALL ON regional_record_requests FROM qcp_reporting, qcp_audit_read;

-- The alert rule list gains the trigger that watches these requests.
ALTER TABLE alert_rules DROP CONSTRAINT alert_rules_trigger_check;
ALTER TABLE alert_rules ADD CONSTRAINT alert_rules_trigger_check CHECK (trigger IN ('days_to_deadline','days_in_stage','item_missing','federal_return','returned_mail','plan_due_soon','plan_overdue','office_case_error_rate','office_dollar_error_rate','manual_changed','hearing_decision_due','hearing_compliance_due','qa_correction_due','qa_flag_list','training_refresher','model_accuracy','dispute_arbitration_due','regional_records_due'));
