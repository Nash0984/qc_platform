// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Configures agency metadata, with explicit --install-policy, --replace-rules and read-only --check-rules options; never runs at application startup.
 * @module scripts/configure_agency
 * @see server/configure_agency.ts
 * @remarks
 * Data handled: agency metadata and optional delivered policy records; no accounts or cases.
 * Access: trusted database operator using the migration login.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadStateConfig } from "../server/config.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";
import { openDbFromEnv, openPgDb, setOwnerRole } from "../server/db/client.js";
import { checkRuleReplacement } from "../server/domain/policy_package.js";

async function main() {
  const usage =
    "Usage: npm run agency:configure -- [--install-policy [--replace-rules=id,id]] | [--check-rules=id,id]";
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        "install-policy": { type: "boolean" },
        "replace-rules": { type: "string" },
        "check-rules": { type: "string" },
      },
    }));
  } catch {
    console.error(usage);
    process.exit(2);
  }
  const installPolicy = values["install-policy"] ?? false;
  const replaceRules = values["replace-rules"]?.split(",") ?? [];
  const checkRules = values["check-rules"]?.split(",");
  if (
    (replaceRules.length && !installPolicy) ||
    (checkRules && (installPolicy || replaceRules.length))
  ) {
    console.error(usage);
    process.exit(2);
  }
  const cfg = loadStateConfig();
  const production =
    cfg.environment === "production" || process.env.NODE_ENV === "production";
  const hostedUrl = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL;
  if (production && !hostedUrl) {
    console.error(
      "Production agency configuration requires the intended hosted DATABASE_URL_DIRECT migration login; no local database was opened.",
    );
    process.exit(2);
  }
  const db = hostedUrl
    ? await openPgDb({
        url: hostedUrl,
        migrationUrl: hostedUrl,
        production,
      })
    : await openDbFromEnv(process.env, { production });
  try {
    if (checkRules) {
      const { replaced: _records, ...report } = await db.transaction(
        async (tx) => {
          await tx.query("SET TRANSACTION READ ONLY");
          await setOwnerRole(tx);
          return checkRuleReplacement(tx, checkRules);
        },
      );
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    await configureAgencyDatabase(db, cfg, { installPolicy, replaceRules });
    console.log(
      `Configured database metadata for ${cfg.agencyId} (${cfg.environment}). ${installPolicy ? "Delivered policy package installed without overwriting agency rules." : "No business records were created."}`,
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? ""))
  await main();
