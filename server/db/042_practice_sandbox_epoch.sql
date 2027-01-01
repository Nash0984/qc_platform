-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds sandbox_epoch to practice_accounts so sandbox resets advance cleanly to a fresh RLS-isolated tenant without deleting append-only child tables.
-- @module db/042_practice_sandbox_epoch
-- @remarks Data handled: per-visitor sandbox epoch counter only; no real agency data.
-- Access: PostgreSQL RLS only matches the visitor's active sandbox_epoch.

ALTER TABLE practice_accounts
  ADD COLUMN IF NOT EXISTS sandbox_epoch integer NOT NULL DEFAULT 1
    CHECK (sandbox_epoch >= 1);

CREATE OR REPLACE FUNCTION qcp_current_agency() RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN nullif(current_setting('qcp.practice_agency', true), '') IS NOT NULL
      AND current_setting('qcp.practice_agency', true) LIKE 'practice:%'
      AND EXISTS (
        SELECT 1
          FROM public.practice_accounts pa
         WHERE pa.agency_id = public.qcp_base_agency()
           AND (
             CASE
               WHEN pa.sandbox_epoch <= 1 THEN 'practice:' || pa.user_id
               ELSE 'practice:' || pa.user_id || ':v' || pa.sandbox_epoch
             END
           ) = current_setting('qcp.practice_agency', true)
      )
    THEN current_setting('qcp.practice_agency', true)
    ELSE public.qcp_base_agency()
  END
$$;

DROP POLICY IF EXISTS qcp_practice_self_user_read ON public.users;
CREATE POLICY qcp_practice_self_user_read ON public.users
  FOR SELECT TO qcp_app
  USING (
    qcp_current_agency() LIKE 'practice:%'
    AND agency_id = qcp_base_agency()
    AND id = split_part(qcp_current_agency(), ':', 2)
  );
