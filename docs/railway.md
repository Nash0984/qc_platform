---
description: "How qc-platform runs on Railway: the Docker image, railway.json config-as-code, environment variables, observability, and custom domain cutover for qc.appliedpolicysystems.com."
---

# Running on Railway

`qc-platform` runs on Railway in one project:

- **Production:** project `qc-platform-production` (`production` environment) serves `https://qc.appliedpolicysystems.com` and `https://qc-platform-production.up.railway.app`. It uses private Railway PostgreSQL 18 (`postgres.railway.internal`, no public TCP proxy, `vector` extension installed). Separate logins handle migrations (`DATABASE_URL_DIRECT`) and least-privilege app access (`DATABASE_URL`, `qcp_app_training`).

The service builds from `Nash0984/qc_platform` (`main`) using `railway.json` and `Dockerfile`.

## What the repository holds

| File           | What it does                                                                                                                                                                                                                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `railway.json` | Railway auto-detects this root config file; no separate `configFile` path is set. It tells Railway to build the `Dockerfile`, run `npm run deploy:predeploy` before deploys (`db:migrate`, plus `agency:configure -- --install-policy` when `QCP_INSTALL_DELIVERED_POLICY=1` is explicitly set on the service), start with `npm start`, and check `/api/health`. |
| `Dockerfile`   | Node 26.13.1 (the `.nvmrc` version, which meets `engines` in `package.json`, >=26.13.0), then `npm ci` and `pnpm --dir portal install --frozen-lockfile` (both with `--ignore-scripts`) and `npm run build`. A separate Python 3.13 stage installs the hash-locked model runtime.                                                                                |

## Moving between Replit and Railway

`.replit` selects the Replit development runtimes; it does not add application packages. Keep application dependencies in the existing npm, pnpm, and hash-pinned Python manifests and lockfiles. Railway ignores `.replit` and builds the `Dockerfile` selected by `railway.json`. The runtime configuration test checks that Replit, CI, and the production image continue to agree on their Node and Python versions, and that Railway still uses the production start command. The current `.replit` file does not define a Run command or Preview port mapping, so the Replit preview startup path still needs a workspace-level configuration.

## Runtime tools installed in the image

- Letter PDFs need headless Chromium. `server/domain/letters_pdf.ts` starts it through `playwright-core`. The image installs Chromium into `/ms-playwright` with `playwright-core install --with-deps chromium`, and installs Noto fonts (`fonts-noto-core`, `fonts-noto-cjk`) for Latin, Arabic, and CJK letters.
- Scanned mail reading needs `pdftoppm` (`poppler-utils`) and `tesseract` with the `eng` and `spa` language files, which `server/domain/mailroom/neural_reader.ts` calls. The image sets `TESSDATA_PREFIX` to `/usr/share/tesseract-ocr/5/tessdata`.
- The SNAP candidate trainer runs both XGBoost and scikit-learn random forests through Python 3.13. The image installs the hash-pinned `ml-runtime` group from `requirements-ml-runtime.txt`; it includes SciPy because both model packages require it. Pilot impact Fisher and cluster-permutation tests run in TypeScript and do not start a Python process.

`railway.json` sets the builder to `DOCKERFILE`, so Railway ignores any separate build command. The build steps are `RUN` lines in `Dockerfile`.

The image sets `HOST=0.0.0.0`. Without it the server listens on `127.0.0.1` and Railway cannot reach it. Railway sets `PORT` itself.

## Settings the server reads

These are names only. Never put a value in a file in this repository. Set them in the Railway service's Variables tab, and keep each key in a secret store. `.env.example` explains each one.

The image sets these, so you do not add them: `NODE_ENV`, `HOST`, `TESSDATA_PREFIX`, `PLAYWRIGHT_BROWSERS_PATH`, `QCP_SOURCE_REPORTS`. Railway sets `PORT`.

| Group              | Names                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Required           | `QCP_STATE`, `BASE_URL`, `DATABASE_URL`, `DATABASE_URL_DIRECT`, `QCP_DATA_KEY`                                        |
| Server             | `PORT`, `HOST`, `NODE_ENV`, `TRUSTED_PROXIES`, `REDIRECT_HOSTS`, `QCP_WEB_DIR`, `QCP_SCHEDULER`, `QCP_SOURCE_REPORTS` |
| Database           | `DATABASE_POOL_MAX`, `DB_LOGIN_PASSWORD`, `QCP_DB_DIR` (embedded database only, unused when `DATABASE_URL` is set)    |
| Keys               | `QCP_AUDIT_KEY`, `CALL_HASH_KEY`, `QCP_ALLOW_DEV_KEY` (developer machines only)                                       |
| Letters and mail   | `QCP_PDF_BROWSER_EXECUTABLE`, `TESSDATA_PREFIX`                                                                       |
| Messages           | `RESEND_API_KEY`, `SMTP_URL`, `SMS_GATEWAY_URL`, `SMS_GATEWAY_TOKEN`, `NOTIFY_INBOUND_SECRET`, `NOTIFY_ALLOW_CONSOLE` |
| Policy chat models | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `GEMINI_API_KEY`, `POLICY_SEARCH_API_KEY`         |
| Security log       | `SIEM_URL`, `SIEM_TOKEN`                                                                                              |
| Eligibility loads  | `QCP_IEE_ROOT`, `QCP_IEE_HOSTS`, `QCP_IEE_HEADERS`                                                                    |
| Software owner     | `QCP_SOFTWARE_OWNER_LOCAL`, `QCP_SOFTWARE_OWNER_SOLO`                                                                 |

Some names come from the State settings, not from code: `server/config.ts`, `server/auth/oidc_sign_in.ts`, and `server/routes/scim.ts` read the variable that a setting names. `SCIM_TOKEN` is the default for `auth.scim.tokenEnv`, and each sign-in provider's `clientSecretEnv` names its client secret.

Notes:

- With `NODE_ENV=production`, the server refuses to start unless `QCP_STATE` is set and `BASE_URL` starts with `https://`.
- Set `QCP_SCHEDULER=1` on at least one running service. Each timer takes a short lease in the database, so more than one server can run it without overlap.
- `QCP_DATA_KEY` and `QCP_AUDIT_KEY` must match the values the database already uses. A new key cannot read data the old key encrypted.
- `DATABASE_URL` is the app login at the pooled address. `DATABASE_URL_DIRECT` is the migration login at the direct address. See [Database](DATABASE.md).
- Letters need about 300 MB of memory while Chromium runs. Size the service for it, or set `letters.pdfEnabled` to false in the State settings.
- The `vector` extension must exist in the database before the first migration. See [Database](DATABASE.md).

## Replace a rule after its dates change

The policy import stops when a stored version and a new version of one rule cover the same dates. Run these inside the service (`railway ssh`):

1. `npm run agency:configure -- --check-rules=snap.cost_share.tiers`. It reads only.
2. If `retire` lists a version, take a backup. Then run `npm run agency:configure -- --install-policy --replace-rules=snap.cost_share.tiers`. This also loads every delivered rule the database does not have yet.
3. Restart the service. The server reads rules when it starts.

## Observability, backups, and alerting

- **Edge tracing:** Enabled on `qc-platform` in Railway (`tracingEnabled: true`), recording edge spans and injecting OpenTelemetry exporter variables.
- **Railway webhooks and uptime monitoring:** In `qc-platform-production`, a project webhook sends deploy, crash, OOM, failure, and volume alerts to `qc-platform-alerts` (`/webhook`, status at `/status`). Events are stored in the `qc-platform-backups` bucket. `qc-platform-uptime` checks `https://qc.appliedpolicysystems.com/api/health` every 5 minutes (`*/5 * * * *`) and forwards failures to `qc-platform-alerts`. Set `ALERT_WEBHOOK_URL` on `qc-platform-alerts` to forward events to Discord, Slack, or an email bridge.
- **Scheduled backups and restore:** `Backup CRON` runs daily PostgreSQL 18 `pg_dump` backups to Railway Object Storage (`Bucket`, 00:00 UTC) over the private network. Restore drills pull a `.dump.gz` archive into an isolated temporary database, verify `schema_migrations`, `db_login_agency`, and `deployment_marker`, and drop the temporary database.
- **Alert monitors and built-in volume schedules:** Railway's threshold alert monitors and built-in volume backup schedules require a Pro workspace. The Hobby plan supports RailQL queries, tracing, webhooks, cron services, and object storage.

## Custom domain cutover

`qc.appliedpolicysystems.com` is attached to `qc-platform` in `qc-platform-production` (`production` environment) with Railway-managed TLS and HTTP-to-HTTPS redirect (301):

1. Cloudflare DNS (`appliedpolicysystems.com`) routes `qc.appliedpolicysystems.com` as a DNS-only CNAME to Railway's target (`p1ovlklm.up.railway.app`) alongside the `_railway-verify.qc` ownership TXT record.
2. Do not enable inbound Cloudflare Email Routing on `appliedpolicysystems.com`; it would replace the Google Workspace MX records.
3. Verify `https://qc.appliedpolicysystems.com/api/health` returns HTTP 200 with `{"ok":true}` and no `x-render-origin-server: Render` header.
