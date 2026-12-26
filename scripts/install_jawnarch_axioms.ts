// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explicitly previews or installs the captured policy package in a local database.
 * @module scripts/install_jawnarch_axioms
 * @remarks
 * Data handled: public policy rules, installation counts, and audit entries.
 * Access: local operator command requiring QCP_DB_DIR; rejects hosted and production databases.
 */
import { loadStateConfig } from "../server/config.js";
import { openDbFromEnv, setOwnerRole } from "../server/db/client.js";
import { Audit } from "../server/audit/chain.js";
import {
  installPolicyPackage,
  packageContents,
  policyPackagePreview,
} from "../server/domain/policy_package.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";

const args = process.argv.slice(2);
if (args.length > 1 || args.some((arg) => arg !== "--install")) {
  throw new Error("Usage: tsx scripts/install_jawnarch_axioms.ts [--install]");
}
if (
  process.env.DATABASE_URL ||
  process.env.DATABASE_URL_DIRECT ||
  process.env.NODE_ENV === "production" ||
  !process.env.QCP_DB_DIR
) {
  throw new Error(
    "This local installation command requires an explicit QCP_DB_DIR and refuses hosted or production database settings.",
  );
}
const cfg = loadStateConfig();
if (cfg.environment === "production")
  throw new Error(
    "This command does not install into a production environment.",
  );
const db = await openDbFromEnv(process.env, { production: false });
try {
  const pkg = jawnarchPolicyPackage();
  const preview = await policyPackagePreview(db, packageContents(pkg));
  console.log(
    JSON.stringify({
      operation: "jawnarch.policy.preview",
      ...preview,
      active: pkg.accounting.active,
      draft: pkg.accounting.draft,
      unresolved: pkg.accounting.unresolved.length,
    }),
  );
  if (args.includes("--install")) {
    const result = await db.transaction(async (tx) => {
      await setOwnerRole(tx);
      return installPolicyPackage(
        tx,
        new Audit(db, cfg.agencyId),
        {},
        pkg.digest,
        "deployment",
        pkg,
      );
    });
    result.notify();
    console.log(
      JSON.stringify({
        operation: "jawnarch.policy.installed",
        inserted: result.inserted,
        digest: result.digest,
      }),
    );
  }
} finally {
  await db.close();
}
