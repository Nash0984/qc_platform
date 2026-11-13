-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- Preserve independent access review by default. An explicitly authorized
-- solo software owner records a truthful, distinguishable self-review.
ALTER TABLE access_review_items
  ADD COLUMN solo_owner_approval BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE access_review_items DROP CONSTRAINT access_review_not_self;
ALTER TABLE access_review_items ADD CONSTRAINT access_review_not_self
  CHECK (decided_by IS NULL OR decided_by <> user_id OR solo_owner_approval);

CREATE FUNCTION check_access_review_solo_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.solo_owner_approval AND (
    NEW.decided_by IS DISTINCT FROM NEW.user_id OR
    NOT EXISTS (
      SELECT 1 FROM users u JOIN user_roles r ON r.user_id = u.id
      WHERE u.id = NEW.user_id AND u.agency_id = NEW.agency_id
        AND u.kind = 'human' AND r.role_id = 'software_owner'
    )
  ) THEN
    RAISE EXCEPTION 'A solo access-review approval requires the agency software owner'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER access_review_solo_owner
  BEFORE INSERT OR UPDATE OF decision, decided_by, solo_owner_approval
  ON access_review_items
  FOR EACH ROW EXECUTE FUNCTION check_access_review_solo_owner();
