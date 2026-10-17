// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks at start that the database login belongs to the agency this server is configured for. Row-level security in the database limits each login to its agency's rows; this check stops a server that was given another agency's login, or the owner's login in production.
 * @module db/agency
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - reads the login-to-agency map (role names and agency ids), no household data.
 * Access: none - runs at start before any request; only the database owner can change the map.
 */
import { one, type Queryable } from "./client.js";

/** Thrown when the server's database login does not belong to its configured agency. */
export class AgencyLoginError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgencyLoginError";
  }
}

/**
 * Confirms the login's agency. The owner login (development and tests) is mapped to the configured agency, unless `allowOwner`
 * is false, as in production, where the server must use an app login made by scripts/db-login.ts.
 */
export async function bindAgency(
  db: Queryable,
  agencyId: string,
  o: { allowOwner: boolean },
): Promise<"bound" | "owner-mapped"> {
  const r = await one<{
    agency: string | null;
    login: string;
    owner: boolean;
    bypass: boolean;
  }>(
    db,
    `SELECT qcp_current_agency() AS agency, session_user AS login,
            (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = session_user) AS bypass,
            pg_has_role(session_user, (SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'db_login_agency'), 'MEMBER') AS owner`,
  );
  if (!r)
    throw new AgencyLoginError("The database did not answer the agency check.");
  if (r.owner) {
    if (!o.allowOwner)
      throw new AgencyLoginError(
        `The server is using the database owner login (${r.login}) in production, which is not subject to the row rules. Use the agency's app login.`,
      );
    // The owner is not subject to the row rules; its mapping only fills the agency column on new rows in development and tests.
    await db.query(
      `INSERT INTO db_login_agency (role_name, agency_id, purpose) VALUES (session_user, $1, 'owner') ON CONFLICT (role_name) DO UPDATE SET agency_id = EXCLUDED.agency_id`,
      [agencyId],
    );
    return "owner-mapped";
  }
  // A login that skips row rules (for example one made in Neon's console, which joins neon_superuser) would see every agency.
  if (r.bypass)
    throw new AgencyLoginError(
      `The database login ${r.login} is not subject to row rules. Make the app login with scripts/db-login.ts (SQL CREATE ROLE), not in Neon's console.`,
    );
  if (r.agency === agencyId) return "bound";
  if (r.agency)
    throw new AgencyLoginError(
      `The database login ${r.login} belongs to agency ${r.agency}, but this server is set up for ${agencyId}. Use this agency's own login.`,
    );
  throw new AgencyLoginError(
    `The database login ${r.login} has no agency. Map it with scripts/db-login.ts before starting the server.`,
  );
}
