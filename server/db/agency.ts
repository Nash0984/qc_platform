// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks at start that the database login belongs to the agency this server is configured for. Each agency has its own database; this check stops a server that was given another agency's login, or the migration login in production.
 * @module db/agency
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - reads the login-to-agency map (role names and agency ids), no household data.
 * Access: none - runs at start before any request; only the migration login can change the map.
 */
import {one, type Queryable} from './client.js';

/** Thrown when the server's database login does not belong to its configured agency. */
export class AgencyLoginError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgencyLoginError';
  }
}

/** Explicitly assigns the migration login to one agency during provisioning. */
export async function configureMigrationAgency(
  db: Queryable,
  agencyId: string,
): Promise<'configured' | 'unchanged'> {
  const r = await one<{
    agency: string | null;
    login: string;
    migration: boolean;
    purpose: string | null;
  }>(
    db,
    `SELECT qcp_current_agency() AS agency, session_user AS login,
            pg_has_role(session_user, (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'db_login_agency'), 'MEMBER') AS migration,
            (SELECT purpose FROM db_login_agency WHERE role_name = session_user) AS purpose`,
  );
  if (!r)
    throw new AgencyLoginError('The database did not answer the agency check.');
  if (!r.migration)
    throw new AgencyLoginError(
      'Agency setup must run with the database migration login.',
    );
  if (r.agency && r.agency !== agencyId)
    throw new AgencyLoginError(
      `The migration login already belongs to agency ${r.agency}; refusing to reassign it to ${agencyId}.`,
    );
  if (r.agency === agencyId && r.purpose === 'migration') return 'unchanged';
  if (r.agency)
    throw new AgencyLoginError(
      `The migration login has an unexpected mapping purpose (${r.purpose ?? 'none'}).`,
    );
  const inserted = await db.query<{role_name: string}>(
    "INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES (session_user, $1, 'migration') ON CONFLICT (role_name) DO NOTHING RETURNING role_name",
    [agencyId],
  );
  const configured = await one<{agency: string | null; purpose: string | null}>(
    db,
    `SELECT qcp_current_agency() AS agency,
            (SELECT purpose FROM db_login_agency WHERE role_name = session_user) AS purpose`,
  );
  if (
    !configured ||
    configured.agency !== agencyId ||
    configured.purpose !== 'migration'
  )
    throw new AgencyLoginError(
      'The migration login was concurrently assigned to a different agency; no reassignment was made.',
    );
  return inserted.rows.length ? 'configured' : 'unchanged';
}

/**
 * Checks the login's agency without changing the database. Provision the migration
 * login separately with `npm run agency:configure`.
 */
export async function bindAgency(
  db: Queryable,
  agencyId: string,
  o: {allowMigrationLogin: boolean},
): Promise<'bound' | 'migration-mapped'> {
  const r = await one<{
    agency: string | null;
    login: string;
    migration: boolean;
    purpose: string | null;
  }>(
    db,
    `SELECT qcp_current_agency() AS agency, session_user AS login,
            pg_has_role(session_user, (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'db_login_agency'), 'MEMBER') AS migration,
            (SELECT purpose FROM db_login_agency WHERE role_name = session_user) AS purpose`,
  );
  if (!r)
    throw new AgencyLoginError('The database did not answer the agency check.');
  if (r.migration) {
    if (!o.allowMigrationLogin)
      throw new AgencyLoginError(
        `The server is using the migration login (${r.login}) in production, which can change the database structure and the audit log. Use the agency's app login.`,
      );
    if (r.agency === agencyId && r.purpose === 'migration')
      return 'migration-mapped';
    if (r.agency)
      throw new AgencyLoginError(
        `The migration login belongs to agency ${r.agency}, not ${agencyId}.`,
      );
    throw new AgencyLoginError(
      `The migration login has no agency mapping. Run npm run agency:configure for ${agencyId} before starting the application.`,
    );
  }
  if (r.agency === agencyId) return 'bound';
  if (r.agency)
    throw new AgencyLoginError(
      `The database login ${r.login} belongs to agency ${r.agency}, but this server is set up for ${agencyId}. Use this agency's own login.`,
    );
  throw new AgencyLoginError(
    `The database login ${r.login} has no agency. Map it with scripts/db_login.ts before starting the server.`,
  );
}
