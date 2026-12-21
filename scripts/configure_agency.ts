// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Configures agency metadata, with an explicit --install-policy deployment option; never runs at application startup.
 * @module scripts/configure_agency
 * @see server/configure_agency.ts
 * @remarks
 * Data handled: agency metadata and optional delivered policy records; no accounts or cases.
 * Access: trusted database operator using the migration login.
 */
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStateConfig } from "../server/config.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";
import { openDbFromEnv, openPgDb } from "../server/db/client.js";

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--install-policy")) {
    console.error("Usage: npm run agency:configure -- [--install-policy]");
    process.exit(2);
  }
  const installPolicy = args.includes("--install-policy");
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
    await configureAgencyDatabase(db, cfg, { installPolicy });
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
