-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the two tables behind the scheduled reset of sample data and the two functions that write them. The tables hold the rows the sample case loader made, kept as the state to restore, and the time and result of the last reset. Only the functions write them, so the app login cannot forge a row, set the reset time itself or overflow the reset count.
-- @module db/025_sample_data_reset
-- @see docs/TRAINING_ENVIRONMENT.md
-- @remarks
-- Data handled: copies of the sample case loader's invented users (with their password hashes), SYN- cases, and their roles, clearances, review tasks and corrective action plans in a training or test database. Rows of any other user are never copied. No real data.
-- Access: qcp_app reads both tables and writes them only through sample_reset_record (once, only when no user besides the sample accounts exists) and sample_reset_finish (the time, count and result of a reset; the time is the database clock). Both functions run as qcp_owner with a fixed search_path that ends in pg_temp, name every table with its schema, and check the caller's own agency. qcp_app cannot insert, change or delete a row directly. The reporting and audit roles get no access. Row security is on but not forced, so qcp_owner (the table owner) can purge the recording.

CREATE TABLE sample_reset_rows (
  agency_id text NOT NULL,
  table_name text NOT NULL,
  row_key text NOT NULL,
  row_data jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, table_name, row_key)
);

CREATE TABLE sample_reset_state (
  agency_id text PRIMARY KEY,
  recorded_at timestamptz NOT NULL,
  last_reset_at timestamptz NOT NULL,
  resets integer NOT NULL DEFAULT 0 CHECK (resets >= 0),
  last_result jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- The accounts and roles the recording may hold. A reset checks every recorded row against these.
  sample_emails text[] NOT NULL,
  sample_roles text[] NOT NULL
);

ALTER TABLE sample_reset_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON sample_reset_rows
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
REVOKE ALL ON sample_reset_rows FROM qcp_app, qcp_reporting, qcp_audit_read;
GRANT SELECT ON sample_reset_rows TO qcp_app;

ALTER TABLE sample_reset_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON sample_reset_state
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
REVOKE ALL ON sample_reset_state FROM qcp_app, qcp_reporting, qcp_audit_read;
GRANT SELECT ON sample_reset_state TO qcp_app;

-- Records the sample rows once, right after the loader finishes on an empty database.
-- It runs as the table owner, which row security does not bind, and checks the caller's own agency first.
-- The caller names the sample emails and roles, so the function also pins their shape: emails are plain @example.invalid addresses, and no role may be one that holds software ownership, user administration or security duties. (qc_director, a sample role, is the one privileged role the loader gives.) A reset checks every recorded row against these lists again.
CREATE FUNCTION sample_reset_record(p_agency text, p_emails text[], p_roles text[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  uids text[];
  cids text[];
  bad text;
  n integer := 0;
  k integer;
BEGIN
  IF p_emails IS NULL OR p_roles IS NULL OR array_position(p_emails, NULL) IS NOT NULL OR array_position(p_roles, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'The sample emails and roles must be lists with no empty entry.';
  END IF;
  IF p_agency IS DISTINCT FROM public.qcp_current_agency() THEN
    RAISE EXCEPTION 'The sample rows can be recorded only for the agency this login belongs to.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sample_reset_state WHERE agency_id = p_agency) THEN
    RAISE EXCEPTION 'The sample rows are already recorded for this agency. A recorded state is not replaced.';
  END IF;
  IF cardinality(p_emails) NOT BETWEEN 1 AND 20 OR EXISTS (SELECT 1 FROM unnest(p_emails) e WHERE e !~ '^[a-z0-9_.]+@example[.]invalid$') THEN
    RAISE EXCEPTION 'Every sample email must be a plain address that ends in @example.invalid.';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_roles) r WHERE r !~ '^[a-z][a-z0-9_]*$' OR r IN ('software_owner', 'system_admin', 'security_manager', 'security_auditor')) THEN
    RAISE EXCEPTION 'A sample account may not hold an owner, administrator or security role.';
  END IF;
  SELECT array_agg(id) INTO uids FROM public.users WHERE agency_id = p_agency AND email = ANY (p_emails);
  IF uids IS NULL THEN
    RAISE EXCEPTION 'No sample users exist to record.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE agency_id = p_agency AND NOT (email = ANY (p_emails))) THEN
    RAISE EXCEPTION 'This agency has users the loader did not make, such as the owner account. Record the sample rows right after the loader runs on an empty database.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.users WHERE id = ANY (uids) AND provisioned_by NOT IN ('seed', 'admin')) THEN
    RAISE EXCEPTION 'A sample account came from SCIM or an identity provider. It is not a loader account.';
  END IF;
  SELECT string_agg(DISTINCT role_id, ', ') INTO bad FROM public.user_roles
    WHERE user_id = ANY (uids) AND NOT (role_id = ANY (p_roles));
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'A sample account holds a role the loader does not give: %.', bad;
  END IF;
  SELECT coalesce(array_agg(id), '{}') INTO cids FROM public.cases WHERE agency_id = p_agency AND case_number LIKE 'SYN-%';

  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'users', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.users t WHERE t.id = ANY (uids);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'user_roles', jsonb_build_array(t.user_id, t.role_id)::text, to_jsonb(t.*) FROM public.user_roles t WHERE t.user_id = ANY (uids);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'cases', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.cases t WHERE t.id = ANY (cids);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'clearances', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.clearances t WHERE t.case_id = ANY (cids);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'hitl_tasks', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.hitl_tasks t WHERE t.case_id = ANY (cids);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'corrective_actions', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.corrective_actions t
     WHERE t.agency_id = p_agency AND t.created_by = ANY (uids) AND t.case_id IS NULL;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  INSERT INTO public.sample_reset_rows (agency_id, table_name, row_key, row_data)
    SELECT p_agency, 'corrective_action_events', jsonb_build_array(t.id)::text, to_jsonb(t.*) FROM public.corrective_action_events t
     WHERE t.action_id IN (SELECT id FROM public.corrective_actions WHERE agency_id = p_agency AND created_by = ANY (uids) AND case_id IS NULL);
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  INSERT INTO public.sample_reset_state (agency_id, recorded_at, last_reset_at, sample_emails, sample_roles)
    VALUES (p_agency, now(), now(), p_emails, p_roles);
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION sample_reset_record(text, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sample_reset_record(text, text[], text[]) TO qcp_app;

-- Stores the time and result of one reset and adds one to the count.
-- The time is the database clock, never a value the caller names, so a far-future time cannot stop the reset. The count stops at its cap instead of raising, so the reset never fails on it. The result may not be large.
-- Limit: a login that can run SQL can still call this function to move the last reset time to now, which delays the next due reset. Only a person with that login can do this, and the sample data holds no real data.
CREATE FUNCTION sample_reset_finish(p_agency text, p_result jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
BEGIN
  IF p_agency IS DISTINCT FROM public.qcp_current_agency() THEN
    RAISE EXCEPTION 'The reset can be stored only for the agency this login belongs to.';
  END IF;
  IF p_result IS NULL OR pg_column_size(p_result) > 100000 THEN
    RAISE EXCEPTION 'The reset result is missing or too large.';
  END IF;
  UPDATE public.sample_reset_state
     SET last_reset_at = now(), resets = least(resets + 1, 1000000), last_result = p_result
   WHERE agency_id = p_agency;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No sample rows are recorded for this agency.';
  END IF;
END $$;
REVOKE ALL ON FUNCTION sample_reset_finish(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sample_reset_finish(text, jsonb) TO qcp_app;
