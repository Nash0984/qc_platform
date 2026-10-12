-- DE-1.2: reviewer grade, from the list each state sets in configuration.
ALTER TABLE users ADD COLUMN IF NOT EXISTS grade TEXT;
