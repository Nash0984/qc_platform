-- A QC reviewer reports to exactly one QC supervisor. A supervisor's "unit" is the reviewers who report to them.
ALTER TABLE users ADD COLUMN IF NOT EXISTS supervisor_id TEXT REFERENCES users(id);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_not_own_supervisor;
ALTER TABLE users ADD CONSTRAINT users_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id);
CREATE INDEX IF NOT EXISTS users_supervisor_idx ON users (tenant_id, supervisor_id);
