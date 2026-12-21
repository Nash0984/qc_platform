// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds scoped human and service principals and issues hashed service credentials.
 * @module auth/principals
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */

import { randomUUID } from "node:crypto";
import { one, q } from "../db/client.js";
import { type Principal } from "../policy/permissions.js";
import { type AuthResources } from "./auth_context.js";
import { sha256, token } from "./crypto.js";
import {
  isPracticeSandboxRole,
  runOutsidePracticeSandbox,
} from "../practice/sandbox_context.js";

export async function principalOf(
  resources: AuthResources,
  userId: string,
  aal = 1,
  mfaAt: Date | null = null,
): Promise<Principal> {
  return runOutsidePracticeSandbox(async () => {
    const u = await one<{
      id: string;
      kind: "human" | "service";
      office: string | null;
      staff_ref: string | null;
      grade: string | null;
      supervisor_id: string | null;
    }>(
      resources.db,
      "SELECT id, kind, office, staff_ref, grade, supervisor_id FROM users WHERE id=$1",
      [userId],
    );
    const roles = (
      await q<{
        role_id: string;
      }>(resources.db, "SELECT role_id FROM user_roles WHERE user_id=$1", [
        userId,
      ])
    ).map((r) => r.role_id);
    const practiceRow = await one<{
      user_id: string;
      active_role: string;
      sandbox_epoch: number;
    }>(
      resources.db,
      "SELECT user_id, active_role, sandbox_epoch FROM practice_accounts WHERE user_id=$1 AND agency_id=$2",
      [userId, resources.cfg.agencyId],
    );
    const practice = !!practiceRow;
    const practiceRole =
      practice && isPracticeSandboxRole(practiceRow.active_role)
        ? practiceRow.active_role
        : practice
          ? "qc_reviewer"
          : undefined;
    const practiceEpoch = practice
      ? Math.max(1, Number(practiceRow.sandbox_epoch) || 1)
      : undefined;
    return {
      id: u!.id,
      practice,
      practiceRole,
      practiceEpoch,
      kind: u!.kind,
      roles,
      office: u!.office,
      staffRef: u!.staff_ref ?? null,
      grade: u!.grade ?? null,
      supervisorId: u!.supervisor_id ?? null,
      aal,
      mfaAt,
    };
  });
}

// ---------- service principals ----------
export async function createApiKey(
  resources: AuthResources,
  userId: string,
  label: string,
  actorId: string,
) {
  const raw = "qcp_" + token(32);
  await resources.db.query(
    "INSERT INTO api_keys (id, user_id, key_hash, label) VALUES ($1,$2,$3,$4)",
    [randomUUID(), userId, sha256(raw), label],
  );
  await resources.audit.append({
    actorId,
    action: "apikey.create",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { label },
  });
  return raw;
}

export async function principalFromApiKey(
  resources: AuthResources,
  raw: string,
): Promise<Principal | null> {
  const k = await one<{
    user_id: string;
  }>(
    resources.db,
    "SELECT user_id FROM api_keys WHERE key_hash=$1 AND revoked_at IS NULL",
    [sha256(raw)],
  );
  if (!k) return null;
  const u = await one<{
    status: "active" | "disabled" | "pending";
    kind: "human" | "service";
  }>(resources.db, "SELECT status, kind FROM users WHERE id=$1", [k.user_id]);
  if (u?.status !== "active" || u.kind !== "service") return null;
  // Last use, to the hour, so keys unused for 90 days can be revoked (AC-2(3)(d) for non-user accounts).
  await resources.db.query(
    "UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 hour')",
    [sha256(raw)],
  );
  // A service key carries service roles only, even if a person's role was ever stored on the account (CWE-266).
  const pr = await principalOf(resources, k.user_id, 1, null);
  return {
    ...pr,
    roles: pr.roles.filter(
      (r) => resources.roleDefs.get(r)?.kind === "service",
    ),
  };
}
