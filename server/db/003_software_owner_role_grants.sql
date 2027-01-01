-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Records explicitly authorized solo software-owner decisions on role grants.
-- @module db/003_software_owner_role_grants
-- @remarks
-- Data handled: whether a privileged role request was approved under the owner's single-actor exception.
-- Access: only the authorization service sets this marker after checking the owner's configured solo-approval policy.

ALTER TABLE role_grant_requests
  ADD COLUMN solo_owner_approval BOOLEAN NOT NULL DEFAULT false;

-- Replace the original independent-approver constraint without depending on
-- PostgreSQL's generated name for the unnamed constraint in schema.sql.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'role_grant_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%decided_by <> requested_by%'
  LOOP
    EXECUTE format(
      'ALTER TABLE role_grant_requests DROP CONSTRAINT %I',
      c.conname
    );
  END LOOP;
END $$;

ALTER TABLE role_grant_requests
  ADD CONSTRAINT role_grant_requests_approval_actor CHECK (
    status <> 'approved'
    OR (
      decided_by IS NOT NULL
      AND (
        (
          solo_owner_approval
          AND decided_by = requested_by
        )
        OR (
          NOT solo_owner_approval
          AND decided_by <> requested_by
          AND decided_by <> user_id
        )
      )
    )
  );

CREATE FUNCTION check_role_grant_solo_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.solo_owner_approval AND (
    NEW.status <> 'approved'
    OR NEW.decided_by IS DISTINCT FROM NEW.requested_by
    OR NOT EXISTS (
      SELECT 1
      FROM users u
      JOIN user_roles r ON r.user_id = u.id
      WHERE u.id = NEW.decided_by
        AND u.agency_id = NEW.agency_id
        AND u.kind = 'human'
        AND u.status = 'active'
        AND r.role_id = 'software_owner'
    )
  ) THEN
    RAISE EXCEPTION 'A solo role-grant approval requires the active agency software owner'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER role_grant_solo_owner
  BEFORE INSERT OR UPDATE OF status, requested_by, decided_by, solo_owner_approval
  ON role_grant_requests
  FOR EACH ROW EXECUTE FUNCTION check_role_grant_solo_owner();
