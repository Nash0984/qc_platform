-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

CREATE TABLE IF NOT EXISTS public_glossary_versions (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  entry_key text NOT NULL CHECK (entry_key ~ '^[a-z][a-z0-9_:]{1,79}$'),
  version integer NOT NULL CHECK (version > 0),
  jurisdiction text NOT NULL CHECK (length(jurisdiction) BETWEEN 2 AND 40),
  program text NOT NULL CHECK (length(program) BETWEEN 2 AND 80),
  term text NOT NULL CHECK (length(term) BETWEEN 2 AND 160),
  definition text NOT NULL CHECK (length(definition) BETWEEN 2 AND 4000),
  sources jsonb NOT NULL CHECK (
    jsonb_typeof(sources) = 'array'
    AND jsonb_array_length(sources) > 0
  ),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_review', 'approved', 'retired')),
  authored_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id, entry_key, version)
);
CREATE INDEX IF NOT EXISTS public_glossary_public
  ON public_glossary_versions (agency_id, jurisdiction, status, entry_key, version DESC);

CREATE TABLE IF NOT EXISTS public_glossary_events (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  entry_id uuid NOT NULL REFERENCES public_glossary_versions(id),
  entry_key text NOT NULL,
  version integer NOT NULL,
  action text NOT NULL CHECK (action IN ('drafted', 'submitted', 'approved', 'retired')),
  actor_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS public_glossary_events_entry
  ON public_glossary_events (agency_id, entry_key, created_at DESC, id DESC);
