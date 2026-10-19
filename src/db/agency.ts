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

/**
 * Confirms the login's agency. The migration login (development and tests) is mapped to the configured agency, unless `allowMigrationLogin`
 * is false, as in production, where the server must use an app login made by scripts/db_login.ts.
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
  }>(
    db,
    `SELECT qcp_current_agency() AS agency, session_user AS login,
            pg_has_role(session_user, (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'db_login_agency'), 'MEMBER') AS migration`,
  );
  if (!r)
    throw new AgencyLoginError('The database did not answer the agency check.');
  if (r.migration) {
    if (!o.allowMigrationLogin)
      throw new AgencyLoginError(
        `The server is using the migration login (${r.login}) in production, which can change the database structure and the audit log. Use the agency's app login.`,
      );
    // The migration login's mapping only fills the agency column on new rows in development and tests.
    await db.query(
      "INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES (session_user, $1, 'migration') ON CONFLICT (role_name) DO UPDATE SET agency_id = EXCLUDED.agency_id",
      [agencyId],
    );
    return 'migration-mapped';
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
