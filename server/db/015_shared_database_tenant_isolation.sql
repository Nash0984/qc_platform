-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- Every agency-owned table is isolated by the agency bound to the database login.
-- Separate logins can therefore share one PostgreSQL database without allowing
-- an application, reporting, or audit role to read another agency's rows.
DO $$
DECLARE
  tenant_table RECORD;
BEGIN
  FOR tenant_table IN
    SELECT c.relname AS table_name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid
     WHERE n.nspname = 'public'
       AND c.relkind IN ('r', 'p')
       AND a.attname = 'agency_id'
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND c.relname <> 'db_login_agency'
     ORDER BY c.relname
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      tenant_table.table_name
    );

    IF NOT EXISTS (
      SELECT 1
        FROM pg_policies
       WHERE schemaname = 'public'
         AND tablename = tenant_table.table_name
         AND policyname = 'qcp_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY qcp_tenant_isolation ON public.%I
           FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
           USING (agency_id = qcp_current_agency())
           WITH CHECK (agency_id = qcp_current_agency())',
        tenant_table.table_name
      );
    END IF;
  END LOOP;
END $$;
