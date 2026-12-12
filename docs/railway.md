---
description: 'How to run qc-platform on Railway: the image, the settings to add, the order of steps, and the one step only the owner can take, pointing the qc.appliedpolicysystems.com address at Railway.'
---

# Running on Railway

{% hint style="info" %}
Railway is no longer the plan. The Railway trial ended on December 12, 2026, and the owner wants no new monthly cost. The image built there without errors. See [Running on Cloud Run](cloud-run.md).
{% endhint %}

qc-platform does not run on Railway today. It runs on Render, and the live site still answers with the header `x-render-origin-server: Render`. This page and the files `railway.json` and `Dockerfile` get the repository ready for a move. They do not make the move.

{% hint style="warning" %}
Untested. This page was written on December 11, 2026 in a session where Docker had a client but no running daemon, so the image was never built. No Railway service was created or deployed. The build and the first deploy are the tests. Read every log line of the first build before you trust the image.
{% endhint %}

## What the repository holds

| File           | What it does                                                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `railway.json` | Tells Railway to build the `Dockerfile`, run `npm run db:migrate` before each deploy, start with `npm start`, and check `/api/health`.                                                                         |
| `Dockerfile`   | Node 26.13.1 (the `.nvmrc` version, which meets `engines` in `package.json`, >=26.13.0), then `npm ci` and `pnpm --dir portal install --frozen-lockfile` (both with `--ignore-scripts`) and `npm run build`. It also installs what two features need. |

The two features:

- Letter PDFs need a headless Chromium. `server/domain/letters_pdf.ts` starts it through `playwright-core`. The image installs Chromium into `/ms-playwright` with `playwright-core install --with-deps chromium`, and installs the Noto fonts for Latin, Arabic and CJK letters.
- Scanned mail reading needs `pdftoppm` (the `poppler-utils` package) and `tesseract` with the `eng` and `spa` language files, which `server/domain/mailroom/neural_reader.ts` calls. The image sets `TESSDATA_PREFIX` to `/usr/share/tesseract-ocr/5/tessdata`, where Debian bookworm puts the files. Check that folder in the first build.

`railway.json` sets the builder to `DOCKERFILE`, so Railway ignores any build command. The build steps are `RUN` lines in the `Dockerfile`.

The image sets `HOST=0.0.0.0`. Without it the server listens on `127.0.0.1` and Railway cannot reach it. Railway sets `PORT` itself.

## Settings the server reads

These are names only. Never put a value in a file in this repository. Set them in the Railway service's Variables tab, and keep each key in a secret store. `.env.example` explains each one.

The image sets these, so you do not add them: `NODE_ENV`, `HOST`, `TESSDATA_PREFIX`, `PLAYWRIGHT_BROWSERS_PATH`. Railway sets `PORT`.

| Group              | Names                                                                                                                   |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Required           | `QCP_STATE`, `BASE_URL`, `DATABASE_URL`, `DATABASE_URL_DIRECT`, `QCP_DATA_KEY`                                          |
| Server             | `PORT`, `HOST`, `NODE_ENV`, `TRUSTED_PROXIES`, `REDIRECT_HOSTS`, `QCP_WEB_DIR`, `QCP_SCHEDULER`                         |
| Database           | `DATABASE_POOL_MAX`, `QCP_DB_DIR` (embedded database only, unused when `DATABASE_URL` is set)                           |
| Keys               | `QCP_AUDIT_KEY`, `CALL_HASH_KEY`, `QCP_ALLOW_DEV_KEY` (developer machines only)                                         |
| Letters and mail   | `QCP_PDF_BROWSER_EXECUTABLE`, `TESSDATA_PREFIX`                                                                         |
| Messages           | `SMTP_URL`, `SMS_GATEWAY_URL`, `SMS_GATEWAY_TOKEN`, `NOTIFY_INBOUND_SECRET`, `NOTIFY_ALLOW_CONSOLE`                     |
| Policy chat models | `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_COMPATIBLE_API_KEY`, `GEMINI_API_KEY`, `POLICY_SEARCH_API_KEY`           |
| Security log       | `SIEM_URL`, `SIEM_TOKEN`                                                                                                |
| Eligibility loads  | `QCP_IEE_ROOT`, `QCP_IEE_HOSTS`, `QCP_IEE_HEADERS`                                                                      |
| Software owner     | `QCP_SOFTWARE_OWNER_LOCAL`, `QCP_SOFTWARE_OWNER_SOLO`                                                                   |

Some names come from the State settings, not from code: `server/config.ts`, `server/auth/oidc_sign_in.ts` and `server/routes/scim.ts` read the variable that a setting names. `SCIM_TOKEN` is the default for `auth.scim.tokenEnv`, and each sign-in provider's `clientSecretEnv` names its client secret. Copy the same names the current Render service holds.

Notes:

- With `NODE_ENV=production`, the server refuses to start unless `QCP_STATE` is set and `BASE_URL` starts with `https://`.
- Set `QCP_SCHEDULER=1` on at least one running service. Each timer takes a short lease in the database, so more than one server can run it without overlap.
- `QCP_DATA_KEY` and `QCP_AUDIT_KEY` must match the values the database already uses. A new key cannot read data the old key encrypted.
- `DATABASE_URL` is the app login at the pooled address. `DATABASE_URL_DIRECT` is the migration login at the direct address. See [Database](DATABASE.md).
- Letters need about 300 MB of memory while Chromium runs. Size the service for it, or set `letters.pdfEnabled` to false in the State settings.
- The `vector` extension must exist in the database before the first migration. See [Database](DATABASE.md).

## Order of steps

1. Create a Railway project and a service from the `Nash0984/qc_platform` repository. Turn off automatic deploys for the first run, so you can read the build log before anything starts.
2. Add the variables in the table above to the service, with the same values the Render service uses. Point `DATABASE_URL` and `DATABASE_URL_DIRECT` at the database the Render service uses, or at a restored copy. See [Database](DATABASE.md) for backup and restore.
3. Set `BASE_URL` to the Railway-generated address while you test. Change it to `https://qc.appliedpolicysystems.com` only at step 7.
4. Back up the database, then deploy. Railway builds the image, runs `npm run db:migrate` in a pre-deploy container with the service variables, and starts `npm start` if the migration succeeds. Migrations run on every deploy, so back up the database before each one that adds a schema file.
5. Check `/api/health` on the Railway address. It answers `{"ok":true}` with no sign-in. Then sign in, open a letter PDF and upload one scanned mail file, since those two features have no health check.
6. Run both services side by side for as long as you need. Both can keep `QCP_SCHEDULER=1`, because the timers take a lease in the database.
7. Owner only: add `qc.appliedpolicysystems.com` as a custom domain on the Railway service, then change the DNS record. Details are in the next section.
8. After the address answers from Railway, change `BASE_URL` to the public address, redeploy, and keep the Render service for a rollback until the owner decides to remove it.

## Pointing qc.appliedpolicysystems.com at Railway

This step belongs to the owner. No agent changes DNS, buys a domain or deploys without the owner's decision.

1. In the Railway service, open Settings, Networking, Custom Domain, and add `qc.appliedpolicysystems.com`. Railway shows the DNS record to create, and the value it shows is the one to use.
2. In the DNS host for `appliedpolicysystems.com`, replace the current record for `qc` (which points at Render) with the record Railway shows. Lower its time to live (TTL) before the change so a rollback is quick.
3. Do not enable inbound Cloudflare Email Routing on `appliedpolicysystems.com`. It would replace the Google Workspace MX records.
4. Wait for Railway to show the domain as active and issue its certificate. Then check the live header: `x-render-origin-server: Render` should be gone.
5. To roll back, point the `qc` record at Render again and set `BASE_URL` back.

## Not yet checked

- The `Dockerfile` has not been built, so the apt package names, the tesseract folder and the Chromium install are unconfirmed.
- Railway's handling of `preDeployCommand` with this database, and the `vector` extension on the production database, are unconfirmed.
- `railway.json` was checked against Railway's published schema (`https://railway.com/railway.schema.json`, fetched December 11, 2026). No Railway service has read it.
