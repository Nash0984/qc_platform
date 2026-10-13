-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates versioned letter templates, generated letters, print batches and returned-mail tracking, and widens the contact kinds to cover letters sent and returned. An approved template's wording is frozen.
-- @module db/013_letters
-- @see DE-4 (docs/TEST_MAP.md)
-- @remarks
-- Data handled: rendered letters and household mailing addresses are stored as plain text.
-- Access: enforced by caller; a trigger freezes an approved template, so a change needs a new version.
CREATE TABLE IF NOT EXISTS letter_templates (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('interview_request','verification_request','reminder')),
  language text NOT NULL,
  version integer NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('draft','approved','retired')) DEFAULT 'draft',
  authored_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, kind, language, version)
);
-- Once approved, wording can never change: a new version is the only way to edit.
CREATE OR REPLACE FUNCTION letter_template_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (NEW.body IS DISTINCT FROM OLD.body OR NEW.title IS DISTINCT FROM OLD.title OR NEW.version IS DISTINCT FROM OLD.version) THEN
    RAISE EXCEPTION 'an approved template cannot be edited; create a new version';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS letter_template_frozen_trg ON letter_templates;
CREATE TRIGGER letter_template_frozen_trg BEFORE UPDATE ON letter_templates FOR EACH ROW EXECUTE FUNCTION letter_template_frozen();

CREATE TABLE IF NOT EXISTS letter_batches (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  created_by text NOT NULL,
  letter_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS letters (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  template_id uuid NOT NULL REFERENCES letter_templates(id),
  kind text NOT NULL,
  template_version integer NOT NULL,
  rendered text NOT NULL,
  address text,
  sent_on date NOT NULL,
  response_due date NOT NULL,
  status text NOT NULL CHECK (status IN ('generated','batched','returned')) DEFAULT 'generated',
  batch_id uuid REFERENCES letter_batches(id),
  returned_on date,
  return_reason text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS letters_case ON letters (tenant_id, case_id);

ALTER TABLE contacts DROP CONSTRAINT IF EXISTS contacts_kind_check;
ALTER TABLE contacts ADD CONSTRAINT contacts_kind_check CHECK (kind IN ('Phone call','Letter drafted','Letter sent','Letter returned','Email','Interview','Collateral contact','Data match'));
