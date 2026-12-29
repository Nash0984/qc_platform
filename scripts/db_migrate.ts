// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the schema migrations on a hosted database with the migration login, at deploy and before the server starts in production. The server in production only checks that they ran.
 * @module scripts/db_migrate
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - runs the schema files and records each one's checksum; it reads and changes no rows.
 * Access: needs DATABASE_URL_DIRECT, the migration login (it may SET ROLE qcp_owner). The server in production holds only the app login, so it cannot migrate.
 */
import { runMigrations } from "../server/db/client.js";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Run only when started as a script, not when a test imports it.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  const url = process.env.DATABASE_URL_DIRECT;
  if (!url) {
    console.error(
      "Set DATABASE_URL_DIRECT to the migration login at the direct (non-pooled) address, then run npm run db:migrate again (docs/DATABASE.md).",
    );
    process.exit(2);
  }
  await runMigrations(url, {
    production: process.env.NODE_ENV === "production",
  });
  console.log(
    "The database schema is up to date. Start the server with DATABASE_URL (the app login).",
  );
}
