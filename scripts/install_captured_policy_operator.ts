// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Imports the captured policy package into an explicitly confirmed development database.
 * @module scripts/install_captured_policy_operator
 * @remarks
 * Data handled: captured public policy rules and one import audit entry; no accounts or cases.
 * Access: trusted operator with explicit owner approval; refuses non-test environments.
 */
import { parseArgs } from "node:util";
import { loadStateConfig } from "../server/config.js";
import { Audit } from "../server/audit/chain.js";
import { openDbFromEnv } from "../server/db/client.js";
import {
  installPolicyPackage,
  packageContents,
  policyPackagePreview,
} from "../server/domain/policy_package.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";

const { values } = parseArgs({
  options: {
    agency: { type: "string" },
    environment: { type: "string" },
    "confirm-owner-approval": { type: "boolean" },
    install: { type: "boolean" },
    help: { type: "boolean" },
  },
});

if (values.help) {
  console.log(
    "Usage: npm run rules:captured:operator-import -- --agency demo-state --environment test --confirm-owner-approval [--install]",
  );
  process.exit(0);
}

if (
  !values.agency ||
  !values.environment ||
  !values["confirm-owner-approval"] ||
  values.environment !== "test"
) {
  throw new Error(
    "Confirm the agency, test environment, and owner approval. This operator import refuses production and training databases.",
  );
}

if (!process.env.DATABASE_URL || process.env.NODE_ENV === "production") {
  throw new Error(
    "This operator import requires a hosted development database and refuses production or local databases.",
  );
}

const cfg = loadStateConfig();
if (cfg.agencyId !== values.agency || cfg.environment !== values.environment) {
  throw new Error(
    `Target mismatch: configured ${cfg.agencyId} (${cfg.environment}); confirmation was for ${values.agency} (${values.environment}).`,
  );
}

const db = await openDbFromEnv(process.env, { production: false });
try {
  const marker = (
    await db.query<{ agency_id: string; environment: string }>(
      "SELECT agency_id, environment FROM deployment_marker WHERE singleton=true",
    )
  ).rows[0];
  if (
    marker?.agency_id !== cfg.agencyId ||
    marker.environment !== cfg.environment
  ) {
    throw new Error(
      "The database deployment marker does not match the confirmed agency and test environment; nothing was written.",
    );
  }

  const audit = new Audit(db, cfg.agencyId);
  const beforeAudit = await audit.verify();
  if (!beforeAudit.ok)
    throw new Error(
      `The audit chain is not valid; refusing import (${beforeAudit.reason ?? "verification failed"}).`,
    );

  const pkg = jawnarchPolicyPackage();
  const preview = await policyPackagePreview(db, packageContents(pkg));
  const counts = await db.query<{ status: string; count: number }>(
    "SELECT status, count(*)::int AS count FROM rule_records GROUP BY status ORDER BY status",
  );
  console.log(
    JSON.stringify({
      target: { agency: cfg.agencyId, environment: cfg.environment },
      preview,
      package: {
        total: pkg.rules.length,
        active: pkg.accounting.active,
        draft: pkg.accounting.draft,
        unresolved: pkg.accounting.unresolved.length,
        sourceVersionsResolved: pkg.accounting.resolvedSourceVersions,
        reusedEducationRules: pkg.accounting.reusedEducationRules,
      },
      existingStatuses: counts.rows,
      auditRowsChecked: beforeAudit.checked,
      previewOnly: !values.install,
    }),
  );

  if (!values.install) {
    if (preview.conflicts.length)
      throw new Error(
        "The preview found rule conflicts. Nothing was written; resolve them through rule-change review.",
      );
    process.exitCode = 0;
  } else {
    const result = await db.transaction((tx) =>
      installPolicyPackage(
        tx,
        audit,
        {},
        pkg.digest,
        "deployment",
        pkg,
        "captured_corpus",
      ),
    );
    result.notify();
    const afterAudit = await audit.verify();
    if (!afterAudit.ok)
      throw new Error(
        `Import committed, but audit verification failed at row ${afterAudit.brokenAtSeq ?? "unknown"}.`,
      );
    const installedStatuses = await db.query<{ status: string; count: number }>(
      "SELECT status, count(*)::int AS count FROM rule_records GROUP BY status ORDER BY status",
    );
    console.log(
      JSON.stringify({
        operation: "captured-policy.operator-import",
        inserted: result.inserted,
        digest: result.digest,
        auditRowsChecked: afterAudit.checked,
        installedStatuses: installedStatuses.rows,
      }),
    );
  }
} finally {
  await db.close();
}
