-- DE-1.5, 2.1: every stage change and every assignment change, with who, when and why. Stage names are stored as words so history survives a change to a state's stage list.
CREATE TABLE IF NOT EXISTS case_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  kind TEXT NOT NULL CHECK (kind IN ('stage','assignment')),
  from_value TEXT,
  to_value TEXT NOT NULL,
  how TEXT NOT NULL DEFAULT 'normal' CHECK (how IN ('normal','skip','return','system')),
  reason TEXT,
  by_user TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_events_case ON case_events (case_id, id);
CREATE OR REPLACE FUNCTION case_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'case history cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS case_events_no_change ON case_events;
CREATE TRIGGER case_events_no_change BEFORE UPDATE OR DELETE ON case_events FOR EACH ROW EXECUTE FUNCTION case_events_immutable();
