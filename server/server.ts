// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Process entry point: loads the State configuration, applies production safety checks, opens the database, validates configured data, and starts the web server.
 * @module server
 * @remarks
 * Data handled: none directly; it hands the encryption key and database to the application. It creates no demo users, cases, or policy rows.
 * Access: none - start-up script.
 */
import { mkdirSync } from "node:fs";
import { buildApp } from "./app.js";
import {
  registerProvider,
  ConsoleProvider,
} from "./domain/notify/providers.js";
import { openProviderFromEnv } from "./domain/notify/open_providers.js";
import { loadStateConfig } from "./config.js";
import { openDbFromEnv } from "./db/client.js";
import { loadDataKey } from "./auth/crypto.js";
import { parseRedirectHosts } from "./http/primary_host_redirect.js";
import { webRootFromEnv } from "./routes/web.js";
import { useSourceReports } from "./rules/source_reports.js";
import { startReferenceData } from "./reference_data_storage/start_reference_data.js";

if (process.env.NODE_ENV === "production" && !process.env.QCP_STATE) {
  console.error(
    "Refusing to start: QCP_STATE is not set. In production, name the State folder to run (for example QCP_STATE=de); the demonstration State is never used by default.",
  );
  process.exit(1);
}
const cfg = loadStateConfig();
// Reference data (research, analysis, source documents): the repository copy by default, or the verified copy from the bucket.
try {
  const reference = await startReferenceData(cfg, process.env);
  if (reference.source === "bucket")
    console.log(
      `Reference data ready in ${reference.root} (${reference.downloaded ? "downloaded from the bucket" : "reused from the cache"}).`,
    );
} catch (e) {
  console.error(`Refusing to start: ${(e as Error).message}`);
  process.exit(1);
}
// The container image stores the reports built from the rule source files. Unset, each report is built when someone asks for it.
useSourceReports(process.env.QCP_SOURCE_REPORTS);
if (!cfg.brand.jurisdictionId && !cfg.brand.federalOnly) {
  const msg =
    "brand.jurisdictionId is not set in the state configuration (set brand.federalOnly to run on Federal rules alone, on purpose), so every State-layer rule (the state's options and waivers) would be silently ignored.";
  if (process.env.NODE_ENV === "production") {
    console.error(`Refusing to start: ${msg}`);
    process.exit(1);
  }
  console.warn(`WARNING: ${msg}`);
}
// AC-2: break-glass expiry and the account watch run only on a server with QCP_SCHEDULER=1. System health shows whether any server runs them.
if (process.env.NODE_ENV === "production" && process.env.QCP_SCHEDULER !== "1")
  console.warn(
    "This server runs no scheduled security work. At least one server must set QCP_SCHEDULER=1 (break-glass expiry, inactive accounts, access reviews, security notices).",
  );
if (!cfg.documents.virusScan)
  console.warn(
    "WARNING: no deployment-owned document scanner is configured. Uploads remain unavailable until an approved provider is configured; no unscanned file will be accepted.",
  );
const port = Number(process.env.PORT ?? 3000);
const baseUrl = process.env.BASE_URL ?? `http://localhost:${port}`;
if (process.env.NODE_ENV === "production" && !baseUrl.startsWith("https://")) {
  console.error(
    "Refusing to start: BASE_URL must be https:// in production, so every connection is encrypted in transit.",
  );
  process.exit(1);
}
if (!process.env.DATABASE_URL)
  mkdirSync(process.env.QCP_DB_DIR ?? "data/pgdata", { recursive: true });
// Production checks the schema and never migrates: `npm run db:migrate` runs the migrations at deploy (docs/DATABASE.md).
const db = await openDbFromEnv(process.env, {
  production:
    cfg.environment === "production" || process.env.NODE_ENV === "production",
});
let key: Buffer;
try {
  key = loadDataKey(cfg.environment);
} catch (e) {
  console.error(`Refusing to start: ${(e as Error).message}`);
  process.exit(1);
}
const userCount = (
  (await db.query("SELECT COUNT(*)::int AS n FROM users")).rows[0] as {
    n: number;
  }
).n;
if (userCount === 0)
  console.log(
    'This database has no users, so nobody can sign in. Create the first administrator with: npm run admin:create -- --email <address> --name "<name>"',
  );
// The console provider only records messages. It is registered only when explicitly allowed, so a production state cannot run on it by accident.
if (process.env.NOTIFY_ALLOW_CONSOLE === "1")
  registerProvider(new ConsoleProvider());
const openProvider = openProviderFromEnv(
  process.env,
  cfg.outboundHosts,
  cfg.brand.emailSender,
  cfg.environment === "production" || process.env.NODE_ENV === "production",
);
if (openProvider) registerProvider(openProvider);
const { app } = await buildApp({
  db,
  cfg,
  key,
  baseUrl,
  redirectHosts: parseRedirectHosts(process.env.REDIRECT_HOSTS),
  webRoot: webRootFromEnv(),
  logger: true,
  trustedProxies: (process.env.TRUSTED_PROXIES ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean),
});
await app.listen({ port, host: process.env.HOST ?? "127.0.0.1" });
console.log(`QC Platform listening on ${baseUrl}`);
