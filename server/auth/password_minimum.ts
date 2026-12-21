// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads and saves the agency's minimum password length: the saved value, or the setting in `auth.password.minLength` while none is saved.
 * @module auth/password_minimum
 * @see https://pages.nist.gov/800-63-4/sp800-63b.html
 * @remarks
 * Data handled: one whole number per agency (6 to 64) and the id of the account that saved it; no password or personal data. Each change is audited with the old value, the new value and the account that made it.
 * Access: none checked here. The route (routes/password_minimum) lets only a human holding `software:own` call `savePasswordMinimum`. The length applies to a new or changed password only; sign-in never checks it, so no one is locked out.
 */
import { z } from "zod";
import type { Audit } from "../audit/chain.js";
import type { Db, Queryable } from "../db/client.js";
import { one } from "../db/client.js";
import type { Principal } from "../policy/permissions.js";

/** The lowest length the server accepts, whatever is saved or configured. */
export const PASSWORD_MINIMUM_FLOOR = 6;
/** The highest length the server accepts. It stays under the 256-character maximum a password may have. */
export const PASSWORD_MINIMUM_CEILING = 64;
/** The length used until the platform owner saves one; it matches `auth.password.minLength` in `settings/policy/base.json`. */
export const PASSWORD_MINIMUM_DEFAULT = 8;

const Value = z
  .number({ message: "Enter a whole number from 6 to 64" })
  .int("Enter a whole number from 6 to 64")
  .min(PASSWORD_MINIMUM_FLOOR, "The minimum length cannot be below 6")
  .max(PASSWORD_MINIMUM_CEILING, "The minimum length cannot be above 64");

/** Keeps a configured value inside the server's range, so a bad setting file cannot lower the floor. */
const clamp = (n: number) =>
  Math.min(PASSWORD_MINIMUM_CEILING, Math.max(PASSWORD_MINIMUM_FLOOR, n));

interface Saved {
  password_minimum_length: number;
  updated_by: string;
  updated_at: Date;
}

const savedRow = (db: Queryable, agencyId: string) =>
  one<Saved>(
    db,
    "SELECT password_minimum_length, updated_by, updated_at FROM agency_security_settings WHERE agency_id=$1",
    [agencyId],
  );

/** The length every new or changed password must meet now. Read at each password check. */
export async function currentPasswordMinimum(
  db: Queryable,
  agencyId: string,
  configured: number,
): Promise<number> {
  const row = await savedRow(db, agencyId);
  return clamp(row?.password_minimum_length ?? configured);
}

/** What the owner screen shows: the length in force, its source, the range, and who saved it. */
export async function passwordMinimumState(
  db: Queryable,
  agencyId: string,
  configured: number,
) {
  const row = await savedRow(db, agencyId);
  return {
    minLength: clamp(row?.password_minimum_length ?? configured),
    default: clamp(configured),
    floor: PASSWORD_MINIMUM_FLOOR,
    ceiling: PASSWORD_MINIMUM_CEILING,
    source: row ? ("saved" as const) : ("default" as const),
    updatedBy: row?.updated_by ?? null,
    updatedAt: row?.updated_at.toISOString() ?? null,
  };
}

/** Saves a new length and audits the old and new value in the same transaction. Throws a ZodError for a value outside 6 to 64. */
export async function savePasswordMinimum(
  db: Db,
  audit: Audit,
  agencyId: string,
  actor: Principal,
  input: unknown,
  configured: number,
): Promise<void> {
  const next = Value.parse(input);
  const notify = await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `password-minimum:${agencyId}`,
    ]);
    const before = await currentPasswordMinimum(tx, agencyId, configured);
    await tx.query(
      `INSERT INTO agency_security_settings
         (agency_id, password_minimum_length, updated_by, updated_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (agency_id) DO UPDATE SET
         password_minimum_length=EXCLUDED.password_minimum_length,
         updated_by=EXCLUDED.updated_by,
         updated_at=now()`,
      [agencyId, next, actor.id],
    );
    return audit.appendIn(tx, {
      actorId: actor.id,
      actorRoles: actor.roles,
      action: "config.password_minimum_length",
      resourceType: "agency",
      resourceId: agencyId,
      outcome: "success",
      detail: { oldValue: before, newValue: next, changedBy: actor.id },
    });
  });
  notify();
}
