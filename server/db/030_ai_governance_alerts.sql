-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds a dedicated alert trigger and subject for open AI governance work.
-- @module db/030_ai_governance_alerts
-- @remarks Data handled: alert rule values only; no rows or default rules are added.
-- Access: preserves the existing agency-scoped alert service and alert inbox.

ALTER TABLE alert_rules DROP CONSTRAINT alert_rules_trigger_check;
ALTER TABLE alert_rules ADD CONSTRAINT alert_rules_trigger_check
  CHECK (trigger IN (
    'days_to_deadline',
    'days_in_stage',
    'item_missing',
    'federal_return',
    'returned_mail',
    'plan_due_soon',
    'plan_overdue',
    'office_case_error_rate',
    'office_dollar_error_rate',
    'manual_changed',
    'hearing_decision_due',
    'hearing_compliance_due',
    'qa_correction_due',
    'qa_flag_list',
    'training_refresher',
    'model_accuracy',
    'dispute_arbitration_due',
    'regional_records_due',
    'ai_governance_action'
  ));

ALTER TABLE alerts DROP CONSTRAINT alerts_subject_kind_check;
ALTER TABLE alerts ADD CONSTRAINT alerts_subject_kind_check
  CHECK (subject_kind IN (
    'case',
    'plan',
    'office',
    'manual',
    'hearing',
    'qa_error',
    'qa_list',
    'training',
    'model',
    'dispute',
    'ai_governance'
  ));
