-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Stores agency-owned AI use-case versions, human assessments and decisions, and monitoring events.
-- @module db/029_ai_governance_workspace
-- @remarks Data handled: agency governance metadata only; no credentials or case-level records. No default records.
-- Access: application services check permissions; row-level policies isolate the agency.

CREATE TABLE ai_governance_use_cases (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, id)
);

CREATE TABLE ai_governance_use_case_versions (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  name TEXT NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 160),
  purpose TEXT NOT NULL CHECK (length(btrim(purpose)) BETWEEN 3 AND 3000),
  owner TEXT NOT NULL CHECK (length(btrim(owner)) BETWEEN 2 AND 160),
  system_name TEXT NOT NULL CHECK (length(btrim(system_name)) BETWEEN 2 AND 160),
  model_name TEXT NOT NULL CHECK (length(btrim(model_name)) BETWEEN 2 AND 160),
  provider TEXT NOT NULL CHECK (length(btrim(provider)) BETWEEN 2 AND 160),
  provider_version TEXT NOT NULL CHECK (length(btrim(provider_version)) BETWEEN 1 AND 120),
  data_use_summary TEXT NOT NULL CHECK (length(btrim(data_use_summary)) BETWEEN 3 AND 3000),
  affected_groups JSONB NOT NULL CHECK (jsonb_typeof(affected_groups) = 'array'),
  intended_users JSONB NOT NULL CHECK (jsonb_typeof(intended_users) = 'array'),
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('planned','active','paused','retired')),
  source_references JSONB NOT NULL CHECK (jsonb_typeof(source_references) = 'array'),
  evidence_links JSONB NOT NULL CHECK (jsonb_typeof(evidence_links) = 'array'),
  next_review_on DATE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, use_case_id, version),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id)
);
CREATE INDEX ai_governance_use_case_versions_latest
  ON ai_governance_use_case_versions (agency_id, use_case_id, version DESC);

CREATE TABLE ai_governance_assessments (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, use_case_id, version),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id)
);
CREATE INDEX ai_governance_assessments_latest
  ON ai_governance_assessments (agency_id, use_case_id, version DESC);

CREATE TABLE ai_governance_determinations (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  assessment_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('unresolved','reviewed','accepted','restricted','suspended','retired')),
  nist_applicability TEXT NOT NULL CHECK (nist_applicability IN ('undetermined','relevant','not_relevant')),
  omb_m2521_applicability TEXT NOT NULL CHECK (omb_m2521_applicability IN ('undetermined','relevant','not_relevant')),
  rationale TEXT NOT NULL CHECK (length(btrim(rationale)) BETWEEN 3 AND 3000),
  decided_by TEXT NOT NULL REFERENCES users(id),
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id),
  FOREIGN KEY (agency_id, assessment_id)
    REFERENCES ai_governance_assessments(agency_id, id)
);
CREATE INDEX ai_governance_determinations_latest
  ON ai_governance_determinations (agency_id, use_case_id, decided_at DESC);

CREATE TABLE ai_governance_independent_reviews (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  assessment_id TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('concerns','no_concerns','incomplete')),
  scope TEXT NOT NULL CHECK (length(btrim(scope)) BETWEEN 3 AND 2000),
  findings TEXT NOT NULL CHECK (length(btrim(findings)) BETWEEN 3 AND 3000),
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  reviewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id),
  FOREIGN KEY (agency_id, assessment_id)
    REFERENCES ai_governance_assessments(agency_id, id)
);
CREATE INDEX ai_governance_reviews_assessment
  ON ai_governance_independent_reviews (agency_id, assessment_id, reviewed_at DESC);

CREATE TABLE ai_governance_risk_acceptances (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  assessment_id TEXT,
  residual_risk TEXT NOT NULL CHECK (length(btrim(residual_risk)) BETWEEN 3 AND 3000),
  acceptance_rationale TEXT NOT NULL CHECK (length(btrim(acceptance_rationale)) BETWEEN 3 AND 3000),
  accepted_by TEXT NOT NULL REFERENCES users(id),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id),
  FOREIGN KEY (agency_id, assessment_id)
    REFERENCES ai_governance_assessments(agency_id, id)
);
CREATE INDEX ai_governance_risk_acceptances_case
  ON ai_governance_risk_acceptances (agency_id, use_case_id, accepted_at DESC);

CREATE TABLE ai_governance_monitoring_schedules (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  status TEXT NOT NULL CHECK (status IN ('active','paused','ended')),
  cadence_days INTEGER NOT NULL CHECK (cadence_days BETWEEN 1 AND 3650),
  next_review_on DATE NOT NULL,
  owner TEXT NOT NULL CHECK (length(btrim(owner)) BETWEEN 2 AND 160),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, use_case_id, version),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id)
);
CREATE INDEX ai_governance_schedules_latest
  ON ai_governance_monitoring_schedules (agency_id, use_case_id, version DESC);

CREATE TABLE ai_governance_events (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  use_case_id TEXT NOT NULL,
  schedule_id TEXT,
  use_case_version_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('review_due','monitoring_due','incident','adverse_impact','staff_feedback')),
  category TEXT NOT NULL CHECK (length(btrim(category)) BETWEEN 2 AND 80),
  urgency TEXT NOT NULL CHECK (urgency IN ('routine','prompt','immediate')),
  summary TEXT NOT NULL CHECK (length(btrim(summary)) BETWEEN 3 AND 3000),
  observed_on DATE,
  due_on DATE,
  recorded_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, id),
  FOREIGN KEY (agency_id, use_case_id)
    REFERENCES ai_governance_use_cases(agency_id, id),
  FOREIGN KEY (agency_id, schedule_id)
    REFERENCES ai_governance_monitoring_schedules(agency_id, id),
  FOREIGN KEY (agency_id, use_case_version_id)
    REFERENCES ai_governance_use_case_versions(agency_id, id),
  CHECK (
    (event_type = 'review_due' AND due_on IS NOT NULL AND use_case_version_id IS NOT NULL AND schedule_id IS NULL)
    OR (event_type = 'monitoring_due' AND due_on IS NOT NULL AND schedule_id IS NOT NULL AND use_case_version_id IS NULL)
    OR (event_type NOT IN ('review_due','monitoring_due') AND due_on IS NULL)
  )
);
CREATE UNIQUE INDEX ai_governance_due_event_once
  ON ai_governance_events (agency_id, schedule_id, event_type, due_on)
  WHERE event_type = 'monitoring_due';
CREATE UNIQUE INDEX ai_governance_review_event_once
  ON ai_governance_events (agency_id, use_case_version_id)
  WHERE event_type = 'review_due';
CREATE INDEX ai_governance_events_queue
  ON ai_governance_events (agency_id, use_case_id, created_at DESC);

CREATE TABLE ai_governance_event_updates (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','triaged','actioned','resolved','escalated')),
  note TEXT NOT NULL CHECK (length(btrim(note)) BETWEEN 3 AND 2000),
  assigned_to TEXT REFERENCES users(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (agency_id, event_id)
    REFERENCES ai_governance_events(agency_id, id)
);
CREATE INDEX ai_governance_event_updates_latest
  ON ai_governance_event_updates (agency_id, event_id, created_at DESC);

CREATE OR REPLACE FUNCTION ai_governance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: record a new version or event instead', TG_TABLE_NAME
    USING ERRCODE = 'check_violation';
END $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_governance_use_cases',
    'ai_governance_use_case_versions',
    'ai_governance_assessments',
    'ai_governance_determinations',
    'ai_governance_independent_reviews',
    'ai_governance_risk_acceptances',
    'ai_governance_monitoring_schedules',
    'ai_governance_events',
    'ai_governance_event_updates'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ai_governance_immutable()',
      t || '_no_change', t
    );
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION ai_governance_immutable()',
      t || '_no_truncate', t
    );
  END LOOP;
END $$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ai_governance_use_cases',
    'ai_governance_use_case_versions',
    'ai_governance_assessments',
    'ai_governance_determinations',
    'ai_governance_independent_reviews',
    'ai_governance_risk_acceptances',
    'ai_governance_monitoring_schedules',
    'ai_governance_events',
    'ai_governance_event_updates'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY qcp_tenant_isolation ON %I FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read USING (agency_id = qcp_current_agency()) WITH CHECK (agency_id = qcp_current_agency())',
      t
    );
  END LOOP;
END $$;
