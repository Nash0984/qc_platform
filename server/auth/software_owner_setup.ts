// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explicit operator setup of the designated owner, including databases with existing staff accounts.
 * @module auth/software_owner_setup
 * @remarks Data handled: owner name, email and an optional initial password; credentials are never logged.
 * Access: trusted operator only; not mounted as an HTTP endpoint. Existing credentials are preserved.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import type { Audit } from "../audit/chain.js";
import type { AuthService } from "./service.js";
import { claimSoftwareOwner } from "./software_owner.js";

const inputSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  name: z.string().trim().min(1).max(120).optional(),
  initialPassword: z.string().min(1).optional(),
  transferFrom: z.string().trim().toLowerCase().email().optional(),
});

export async function setupSoftwareOwner(
  db: Db,
  audit: Audit,
  auth: Pick<AuthService, "createUser">,
  agencyId: string,
  input: z.input<typeof inputSchema>,
): Promise<{ changed: boolean }> {
  const a = inputSchema.parse(input);
  const exists = await one(
    db,
    "SELECT id FROM users WHERE agency_id=$1 AND email=$2",
    [agencyId, a.email],
  );
  if (!exists) {
    if (!a.name || !a.initialPassword)
      throw new Error(
        "A name and securely supplied initial password are required for a new owner account.",
      );
    // The candidate has no privileges until the separately audited ownership claim succeeds.
    await auth.createUser({
      email: a.email,
      name: a.name,
      password: a.initialPassword,
      roles: [],
      mustChange: true,
      auditVia: "software_owner_setup",
      guard: async (tx) => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
          `software-owner:${agencyId}`,
        ]);
        const owner = await one(
          tx,
          `SELECT 1 FROM user_roles r JOIN users u ON u.id=r.user_id
           WHERE u.agency_id=$1 AND r.role_id=$2`,
          [agencyId, "software_owner"],
        );
        if (owner)
          throw new Error(
            "This agency already has a software owner. No account was created; transfer to an existing account explicitly.",
          );
      },
    });
  }
  return claimSoftwareOwner(db, audit, agencyId, a.email, {
    transferFrom: a.transferFrom,
  });
}
