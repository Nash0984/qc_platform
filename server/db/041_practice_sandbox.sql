-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds per-visitor isolated practice sandbox tenant scoping, simulated role state, and RLS policies.
-- @module db/041_practice_sandbox
-- @remarks Data handled: visitor simulated role selection and sandbox seed timestamp; no real agency household data.
-- Access: PostgreSQL RLS scopes practice sessions to practice:<user_id> and blocks cross-tenant reads/writes.

ALTER TABLE practice_accounts
  ADD COLUMN IF NOT EXISTS active_role text NOT NULL DEFAULT 'qc_reviewer'
    CHECK (active_role IN ('qc_reviewer','qc_supervisor','qc_director','policy_staff','system_admin')),
  ADD COLUMN IF NOT EXISTS sandbox_seeded_at timestamptz;

CREATE OR REPLACE FUNCTION qcp_base_agency() RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS
  $$ SELECT agency_id FROM public.db_login_agency WHERE role_name = session_user $$;
REVOKE ALL ON FUNCTION qcp_base_agency() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION qcp_base_agency() TO qcp_app, qcp_reporting, qcp_audit_read;

-- When a transaction explicitly scopes to a verified visitor's practice tenant
-- ('practice:' || user_id), RLS isolates every agency table to that visitor's
-- sandbox tenant. Any unverified or non-practice value falls back to the login's
-- base agency.
CREATE OR REPLACE FUNCTION qcp_current_agency() RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT CASE
    WHEN nullif(current_setting('qcp.practice_agency', true), '') IS NOT NULL
      AND current_setting('qcp.practice_agency', true) LIKE 'practice:%'
      AND EXISTS (
        SELECT 1
          FROM public.practice_accounts pa
         WHERE pa.agency_id = public.qcp_base_agency()
           AND ('practice:' || pa.user_id) = current_setting('qcp.practice_agency', true)
      )
    THEN current_setting('qcp.practice_agency', true)
    ELSE public.qcp_base_agency()
  END
$$;

-- Delivered statutory/regulatory rules and jurisdictions are read-only reference
-- policy shared with practice sandboxes; writes remain strictly tenant-scoped.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rule_records', 'jurisdictions'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS qcp_practice_shared_read ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY qcp_practice_shared_read ON public.%I
         FOR SELECT TO qcp_app, qcp_reporting, qcp_audit_read
         USING (agency_id = qcp_base_agency())',
      t
    );
  END LOOP;
END $$;

-- A practice session may read its own user identity row (for joins such as
-- cases.reviewer_id -> users.id) without ever seeing real agency staff accounts.
DROP POLICY IF EXISTS qcp_practice_self_user_read ON public.users;
CREATE POLICY qcp_practice_self_user_read ON public.users
  FOR SELECT TO qcp_app
  USING (
    qcp_current_agency() LIKE 'practice:%'
    AND agency_id = qcp_base_agency()
    AND id = substring(qcp_current_agency() from 10)
  );

-- Practice account metadata and challenges always belong to the login's base agency.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'practice_email_challenges',
    'practice_password_reset_challenges',
    'practice_accounts',
    'practice_cases'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS qcp_tenant_isolation ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY qcp_tenant_isolation ON public.%I
         FOR ALL TO qcp_app
         USING (agency_id = qcp_base_agency())
         WITH CHECK (agency_id = qcp_base_agency())',
      t
    );
  END LOOP;
END $$;

-- Allow practice sandbox reset to delete only rows inside practice:* tenants
-- (never affecting real agency rows or audit_log).
GRANT DELETE ON practice_cases TO qcp_app;
