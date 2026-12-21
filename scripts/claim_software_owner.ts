// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Establishes the explicitly designated software owner, creating a password-change-required account when needed.
 * @module scripts/claim_software_owner
 * @remarks
 * Data handled: account email as an argument and optional initial password from the environment; never prints credentials.
 * Access: trusted workspace or production operator; requires explicit confirmation. Does not copy identities, databases or sessions between environments.
 */
import { parseArgs } from "node:util";
import { loadStateConfig } from "../server/config.js";
import { openDbFromEnv } from "../server/db/client.js";
import { bindAgency } from "../server/db/agency.js";
import { Audit } from "../server/audit/chain.js";
import { setupSoftwareOwner } from "../server/auth/software_owner_setup.js";
import { AuthService } from "../server/auth/service.js";
import { loadDataKey } from "../server/auth/crypto.js";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    name: { type: "string" },
    "transfer-from": { type: "string" },
    help: { type: "boolean" },
    "confirm-software-ownership": { type: "boolean" },
    agency: { type: "string" },
    environment: { type: "string" },
  },
});
if (values.help) {
  console.log(
    "Existing account: npm run owner:claim -- --email account@example.org --confirm-software-ownership\n" +
      'New owner account: npm run owner:claim -- --email account@example.org --name "Software Owner" --confirm-software-ownership\n' +
      "New-account creation reads QCP_OWNER_INITIAL_PASSWORD securely and requires password change and MFA; existing staff accounts do not block the first owner.\n" +
      "Recovery: add --transfer-from former-owner@example.org to explicitly move ownership to the existing destination account. This revokes both accounts’ sessions but preserves credentials and records.\n" +
      "Run separately against each intended client database. In production, supply --agency matching-agency --environment production to confirm the target. Set QCP_SOFTWARE_OWNER_LOCAL=1 for owner password sign-in and QCP_SOFTWARE_OWNER_SOLO=1 only when solo self-approval is authorized.\n" +
      "Agency sign-in: sign in to the configured OIDC/SAML provider first, then explicitly claim that existing account with this command. For local owner recovery, bootstrap the native owner and enable QCP_SOFTWARE_OWNER_LOCAL. No provider group or email match can claim ownership.",
  );
} else if (!values.email || !values["confirm-software-ownership"]) {
  console.error(
    "Usage: npm run owner:claim -- --email account@example.org --confirm-software-ownership",
  );
  process.exitCode = 2;
} else {
  const cfg = loadStateConfig();
  if (
    (values.agency && values.agency !== cfg.agencyId) ||
    (values.environment && values.environment !== cfg.environment) ||
    ((cfg.environment === "production" ||
      process.env.NODE_ENV === "production") &&
      (values.agency !== cfg.agencyId ||
        values.environment !== cfg.environment))
  )
    throw new Error(
      "Confirm the exact target with --agency and --environment before claiming a production/client owner.",
    );
  const db = await openDbFromEnv(process.env, {
    production:
      cfg.environment === "production" || process.env.NODE_ENV === "production",
  });
  try {
    await bindAgency(db, cfg.agencyId, { allowMigrationLogin: true });
    if (cfg.roles.software_owner?.kind !== "human")
      throw new Error(
        "This client configuration must define the reserved human software-owner role.",
      );
    const audit = new Audit(
      db,
      cfg.agencyId,
      cfg.softwareOwnership.soloApproval,
    );
    const result = await setupSoftwareOwner(
      db,
      audit,
      {
        createUser: (input) =>
          new AuthService(
            db,
            cfg,
            audit,
            loadDataKey(cfg.environment),
          ).createUser(input),
      },
      cfg.agencyId,
      {
        email: values.email,
        name: values.name,
        initialPassword: process.env.QCP_OWNER_INITIAL_PASSWORD,
        transferFrom: values["transfer-from"],
      },
    );
    console.log(
      result.changed
        ? "Software ownership assigned. Existing credentials were preserved; sign in again and complete MFA."
        : "This account already owns this QC Platform instance. No credentials or sessions were changed.",
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
