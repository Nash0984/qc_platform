// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explicitly configures agency database metadata and optionally installs the delivered policy package.
 * @module configure_agency
 * @remarks
 * Data handled: database-login mapping, deployment marker, workflow positions and explicitly requested policy records; no accounts or cases.
 * Access: trusted operator using the database migration login, which takes qcp_owner for the length of one transaction (NIST AC-6).
 */
import type { AgencyConfig } from "./config.js";
import { setOwnerRole, type Db } from "./db/client.js";
import { configureMigrationAgency } from "./db/agency.js";
import { configureDeploymentMarker } from "./domain/ops.js";
import { configureWorkflowMarks } from "./domain/stages.js";
import { Audit } from "./audit/chain.js";
import {
  deliveredPolicyPackage,
  installPolicyPackage,
} from "./domain/policy_package.js";

/**
 * Apply only explicit operational configuration, atomically and idempotently.
 * The writes run as qcp_owner (SET LOCAL ROLE, as migrations do): the migration login on a hosted database is no superuser and owns no table.
 */
export async function configureAgencyDatabase(
  db: Db,
  cfg: AgencyConfig,
  options: { installPolicy?: boolean; replaceRules?: string[] } = {},
): Promise<void> {
  let notify: (() => void) | undefined;
  await db.transaction(async (tx) => {
    await setOwnerRole(tx);
    await configureMigrationAgency(tx, cfg.agencyId);
    await configureWorkflowMarks(tx, cfg);
    await configureDeploymentMarker(tx, cfg);
    if (options.installPolicy) {
      const result = await installPolicyPackage(
        tx,
        new Audit(db, cfg.agencyId),
        {},
        deliveredPolicyPackage().digest,
        "deployment",
        undefined,
        undefined,
        options.replaceRules,
      );
      notify = result.notify;
    }
  });
  notify?.();
}
