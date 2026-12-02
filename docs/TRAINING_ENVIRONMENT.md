---
description: 'How to start and keep a separate training deployment isolated from agency data.'
---

# Training environment

A training deployment uses its own database and deployment settings. Startup does
not add users, cases, rule rows, or demo defaults. Create training accounts and
records explicitly through the supported application workflows.

## Start a training deployment

1. Create an isolated database and apply the schema with `npm run db:migrate`.
2. Create the intended training accounts through the account-management path.
   There are no shared demonstration credentials.
3. Run `npm run training:start`. It uses the `training` settings and
   `data/training-pgdata` by default. It listens on `127.0.0.1:3000` unless
   `HOST` or `PORT` is set.
4. Sign in with the account and method configured for that deployment. Normal
   second-factor requirements still apply.

`QCP_ALLOW_DEV_KEY=1` permits a local development data key. Never use it for a
deployment that holds real cases.

## Isolation checks

- `settings/agencies/training/deployment.json` sets the environment to
  `training`.
- On first start, the server records the environment and agency id in
  `deployment_marker`. A later start with a different environment or agency id
  refuses to run.
- Startup also refuses if users, cases, or audit rows belong to another agency.
- Production refuses `auth.localSignIn: "demo"`.
- Every page shows a training notice; the deployment-status screen also states
  that the system is not configured for live work.
- The identifier scan checks case-number patterns, Social Security-number-shaped
  text, and user email domains. It refuses to run on a production database.

## Set up another training jurisdiction

1. Copy `settings/agencies/training` to a new folder under
   `settings/agencies`.
2. Set its agency and jurisdiction details, keeping `environment` set to
   `training`.
3. Use a separate database directory and set `QCP_DATA_KEY` for that deployment.
4. Start the server with `QCP_STATE` set to the new folder name and
   `QCP_DB_DIR` set to its isolated database directory.

The application does not restore, reload, or reset training records in the
background. Records remain in the training database until staff change them.
