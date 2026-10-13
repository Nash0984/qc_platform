-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the training library: modules, lessons, completions, assignments and badges. A lesson cannot be changed once its module is published.
-- @module db/017_training
-- @remarks
-- Data handled: staff user ids with scores and completion dates; no client data.
-- Access: enforced by caller; a trigger freezes lessons of a published module.
CREATE TABLE IF NOT EXISTS training_modules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'module' CHECK (kind IN ('module','guide')),
  title TEXT NOT NULL,
  description TEXT,
  element INTEGER,
  program TEXT,
  difficulty TEXT,
  minutes INTEGER,
  prerequisites TEXT NOT NULL DEFAULT '[]',
  objectives TEXT NOT NULL DEFAULT '[]',
  refs TEXT NOT NULL DEFAULT '[]',
  required BOOLEAN NOT NULL DEFAULT false,
  pass_score INTEGER CHECK (pass_score IS NULL OR pass_score BETWEEN 1 AND 100),
  max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_by TEXT NOT NULL,
  published_by TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS training_lessons (
  id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]',
  key_terms TEXT NOT NULL DEFAULT '[]',
  scenarios TEXT NOT NULL DEFAULT '[]',
  common_errors TEXT NOT NULL DEFAULT '[]',
  questions TEXT NOT NULL DEFAULT '[]',
  verification TEXT NOT NULL DEFAULT 'pending' CHECK (verification IN ('pending','verified')),
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  verified_note TEXT,
  authored_by TEXT NOT NULL,
  UNIQUE (module_id, seq)
);
CREATE TABLE IF NOT EXISTS training_completions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','passed','failed')),
  best_score INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (module_id, user_id)
);
CREATE TABLE IF NOT EXISTS training_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  due DATE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (module_id, user_id)
);
CREATE TABLE IF NOT EXISTS training_badges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  module_id TEXT REFERENCES training_modules(id),
  modules_needed INTEGER CHECK (modules_needed IS NULL OR modules_needed >= 1),
  CHECK ((module_id IS NOT NULL) <> (modules_needed IS NOT NULL)),
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS training_badge_awards (
  badge_id TEXT NOT NULL REFERENCES training_badges(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (badge_id, user_id)
);
-- A published module's wording is fixed; only retiring it changes it. A lesson cannot change once its module is published.
CREATE OR REPLACE FUNCTION training_lessons_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st TEXT;
BEGIN
  SELECT status INTO st FROM training_modules WHERE id = COALESCE(NEW.module_id, OLD.module_id);
  IF st <> 'draft' THEN RAISE EXCEPTION 'lessons of a published module cannot be changed' USING ERRCODE = 'check_violation'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS training_lessons_frozen ON training_lessons;
CREATE TRIGGER training_lessons_frozen BEFORE UPDATE OR DELETE ON training_lessons FOR EACH ROW EXECUTE FUNCTION training_lessons_frozen();
