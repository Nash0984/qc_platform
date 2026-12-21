// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Idempotent, agency-bound software ownership claim by a trusted operator.
 * @module auth/software_owner
 * @remarks
 * Data handled: an existing account's email, used only for a parameterized lookup; no password or identity credential is read or changed.
 * Access: trusted operator only; not registered as a network route. One owner per agency database; all existing owners, including disabled ones, block a different claim.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import type { Audit } from "../audit/chain.js";
import { SOFTWARE_OWNER_ROLE } from "../policy/software_owner.js";

export async function claimSoftwareOwner(
  db: Db,
  audit: Audit,
  agencyId: string,
  emailInput: string,
  options: { transferFrom?: string } = {},
): Promise<{ changed: boolean }> {
  const email = z
    .string()
    .trim()
    .toLowerCase()
    .email()
    .max(254)
    .parse(emailInput);
  const transferFrom =
    options.transferFrom === undefined
      ? undefined
      : z
          .string()
          .trim()
          .toLowerCase()
          .email()
          .max(254)
          .parse(options.transferFrom);
  const result = await db.transaction(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `software-owner:${agencyId}`,
    ]);
    const user = await one<{ id: string; kind: string; status: string }>(
      tx,
      "SELECT id, kind, status FROM users WHERE agency_id=$1 AND email=$2 FOR UPDATE",
      [agencyId, email],
    );
    if (user?.kind !== "human" || user.status !== "active")
      throw new Error(
        "An existing active human account is required in this agency. Set up or sign in to the intended account first.",
      );
    const owners = (
      await tx.query<{ user_id: string; email: string }>(
        "SELECT ur.user_id, u.email FROM user_roles ur JOIN users u ON u.id=ur.user_id WHERE u.agency_id=$1 AND ur.role_id=$2",
        [agencyId, SOFTWARE_OWNER_ROLE],
      )
    ).rows;
    const prior = owners.find((owner) => owner.user_id !== user.id);
    if (prior && (owners.length !== 1 || prior.email !== transferFrom))
      throw new Error(
        "This agency already has a software owner. Ownership was not changed.",
      );
    if (owners.length && !prior) return { changed: false };
    if (prior) {
      await tx.query(
        "SELECT id FROM users WHERE id=$1 AND agency_id=$2 FOR UPDATE",
        [prior.user_id, agencyId],
      );
      await tx.query("DELETE FROM user_roles WHERE user_id=$1 AND role_id=$2", [
        prior.user_id,
        SOFTWARE_OWNER_ROLE,
      ]);
      await tx.query(
        "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
        [prior.user_id],
      );
    }
    await tx.query(
      "INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$1)",
      [user.id, SOFTWARE_OWNER_ROLE],
    );
    await tx.query(
      "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
      [user.id],
    );
    const notify = await audit.appendIn(tx, {
      actorId: user.id,
      actorRoles: [SOFTWARE_OWNER_ROLE],
      action: prior ? "software_owner.transfer" : "software_owner.claim",
      resourceType: "user",
      resourceId: user.id,
      outcome: "success",
      detail: {
        via: "trusted_operator",
        existingCredentialsPreserved: true,
        previousOwner: prior?.user_id,
      },
    });
    return { changed: true, notify };
  });
  if ("notify" in result) result.notify?.();
  return { changed: result.changed };
}
