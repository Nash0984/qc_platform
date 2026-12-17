---
description: 'How qc-platform runs on Railway: the Docker image, railway.json config-as-code, environment variables, observability, and custom domain cutover for qc.appliedpolicysystems.com.'
---

# Running on Railway

`qc-platform` runs on Railway in project `qc_platform` (service `qc-platform`, `development` environment at `https://qc-platform-development.up.railway.app`). The service builds from `Nash0984/qc_platform` (`main`) using `railway.json` and `Dockerfile`.

## What the repository holds

| File           | What it does                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `railway.json` | Railway auto-detects this root config file; no separate `configFile` path is set. It tells Railway to build the `Dockerfile`, run `npm run db:migrate` before production deploys (and `npm run agency:prepare-training` in `development`, which runs `db:migrate`, `db:login`, and `agency:configure -- --install-policy`), start with `npm start`, and check `/api/health`. |
| `Dockerfile`   | Node 26.13.1 (the `.nvmrc` version, which meets `engines` in `package.json`, >=26.13.0), then `npm ci` and `pnpm --dir portal install --frozen-lockfile` (both with `--ignore-scripts`) and `npm run build`. It also installs runtime tools for three features below.                                                                                                        |

The three runtime dependencies installed in the image:

- Letter PDFs need headless Chromium. `server/domain/letters_pdf.ts` starts it through `playwright-core`. The image installs Chromium into `/ms-playwright` with `playwright-core install --with-deps chromium`, and installs Noto fonts (`fonts-noto-core`, `fonts-noto-cjk`) for Latin, Arabic, and CJK letters.
- Scanned mail reading needs `pdftoppm` (`poppler-utils`) and `tesseract` with the `eng` and `spa` language files, which `server/domain/mailroom/neural_reader.ts` calls. The image sets `TESSDATA_PREFIX` to `/usr/share/tesseract-ocr/5/tessdata`.
- Pilot impact randomization inference (`ml_pipeline/pilot_impact_stats.py`) uses `python3`, `python3-numpy`, and `python3-scipy`.

`railway.json` sets the builder to `DOCKERFILE`, so Railway ignores any separate build command. The build steps are `RUN` lines in `Dockerfile`.

The image sets `HOST=0.0.0.0`. Without it the server listens on `127.0.0.1` and Railway cannot reach it. Railway sets `PORT` itself.

## Settings the server reads

These are names only. Never put a value in a file in this repository. Set them in the Railway service's Variables tab, and keep each key in a secret store. `.env.example` explains each one.

The image sets these, so you do not add them: `NODE_ENV`, `HOST`, `TESSDATA_PREFIX`, `PLAYWRIGHT_BROWSERS_PATH`. Railway sets `PORT`.

| Group              | Names                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Required           | `QCP_STATE`, `BASE_URL`, `DATABASE_URL`, `DATABASE_URL_DIRECT`, `QCP_DATA_KEY`                                     |
| Server             | `PORT`, `HOST`, `NODE_ENV`, `TRUSTED_PROXIES`, `REDIRECT_HOSTS`, `QCP_WEB_DIR`, `QCP_SCHEDULER`                    |
| Database           | `DATABASE_POOL_MAX`, `DB_LOGIN_PASSWORD`, `QCP_DB_DIR` (embedded database only, unused when `DATABASE_URL` is set) |
| Keys               | `QCP_AUDIT_KEY`, `CALL_HASH_KEY`, `QCP_ALLOW_DEV_KEY` (developer machines only)                                    |
| Letters and mail   | `QCP_PDF_BROWSER_EXECUTABLE`, `TESSDATA_PREFIX`                                                                    |
| Messages           | `SMTP_URL`, `SMS_GATEWAY_URL`, `SMS_GATEWAY_TOKEN`, `NOTIFY_INBOUND_SECRET`, `NOTIFY_ALLOW_CONSOLE`                |
| Policy chat models | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `GEMINI_API_KEY`, `POLICY_SEARCH_API_KEY`      |
| Security log       | `SIEM_URL`, `SIEM_TOKEN`                                                                                           |
| Eligibility loads  | `QCP_IEE_ROOT`, `QCP_IEE_HOSTS`, `QCP_IEE_HEADERS`                                                                 |
| Software owner     | `QCP_SOFTWARE_OWNER_LOCAL`, `QCP_SOFTWARE_OWNER_SOLO`                                                              |

Some names come from the State settings, not from code: `server/config.ts`, `server/auth/oidc_sign_in.ts`, and `server/routes/scim.ts` read the variable that a setting names. `SCIM_TOKEN` is the default for `auth.scim.tokenEnv`, and each sign-in provider's `clientSecretEnv` names its client secret.

Notes:

- With `NODE_ENV=production`, the server refuses to start unless `QCP_STATE` is set and `BASE_URL` starts with `https://`.
- Set `QCP_SCHEDULER=1` on at least one running service. Each timer takes a short lease in the database, so more than one server can run it without overlap.
- `QCP_DATA_KEY` and `QCP_AUDIT_KEY` must match the values the database already uses. A new key cannot read data the old key encrypted.
- `DATABASE_URL` is the app login at the pooled address. `DATABASE_URL_DIRECT` is the migration login at the direct address. See [Database](DATABASE.md).
- Letters need about 300 MB of memory while Chromium runs. Size the service for it, or set `letters.pdfEnabled` to false in the State settings.
- The `vector` extension must exist in the database before the first migration. See [Database](DATABASE.md).

## Observability

- **Edge tracing:** Enabled on `qc-platform` in Railway (`tracingEnabled: true`), recording edge spans and injecting OpenTelemetry exporter variables.
- **Observability dashboard:** Configured with RailQL panels for HTTP requests by status class, 5xx error count, HTTP p95 latency, CPU usage, and memory usage.
- **Alert monitors:** Railway's threshold alert monitors require a Pro workspace (the Hobby plan supports dashboard queries and tracing, but not automated monitor alerts).

## Production environment and custom domain cutover

1. Create a `production` environment in Railway project `qc_platform` (Railway dashboard: Environments -> New Environment, or `railway environment new production`).
2. Configure production service variables pointing at the production database (`DATABASE_URL`, `DATABASE_URL_DIRECT`, `QCP_DATA_KEY`, `QCP_AUDIT_KEY`, `CALL_HASH_KEY`, `QCP_STATE`, `QCP_SCHEDULER=1`, and `BASE_URL=https://qc.appliedpolicysystems.com`). Never share the `development` database with `production`.
3. Attach `qc.appliedpolicysystems.com` as a custom domain on the `production` service (Settings -> Networking -> Custom Domain, or `mcpRailway_generateDomain` with the `domain` parameter set). Railway returns the required CNAME / TXT verification records.
4. In the DNS host for `appliedpolicysystems.com`, replace the `qc` record with the CNAME value Railway provides. Lower the TTL beforehand for quick rollback.
5. Do not enable inbound Cloudflare Email Routing on `appliedpolicysystems.com`; it would replace the Google Workspace MX records.
6. Wait for Railway to verify the domain and issue its TLS certificate, then verify `https://qc.appliedpolicysystems.com/api/health` returns HTTP 200 with `{"ok":true}` and no `x-render-origin-server: Render` header.
