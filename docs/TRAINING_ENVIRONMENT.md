---
description: 'Shows how to start a training deployment that holds only fictional data, and the checks that keep it apart from real cases.'
---

# Training environment

A training deployment is isolated from other agency databases. The repository no longer creates training accounts, cases, rule rows, or default settings automatically. Configure the database and test identities explicitly before starting the application.

## Start a training deployment

{% stepper %}
{% step %}
Create an isolated database and apply the schema migrations with `npm run db:migrate`. Startup does not populate application data.
{% endstep %}
{% step %}
Create the intended administrator or test identities through the supported account-provisioning path. There are no shared demo credentials.
{% endstep %}
{% step %}
Run `npm run training:start`. The server runs on the `training` settings folder and the `data/training-pgdata` database. It listens on `127.0.0.1` port 3000 unless you set `HOST` or `PORT`.
{% endstep %}
{% step %}
Open the server address and sign in using the account and local sign-in method explicitly configured for training. No shared account or password is created.
{% endstep %}
{% endstepper %}

{% hint style="warning" %}
`QCP_ALLOW_DEV_KEY=1` permits a local development data key. Never use it for a deployment that holds real cases.
{% endhint %}

## What keeps it safe

```mermaid
flowchart TD
  A[Start the server] --> D[Server reads the deployment marker]
  D --> E{Marker matches the settings folder?}
  E -->|No| F[Server refuses to start]
  E -->|Yes| G[Server starts and every page shows the training notice]
```

- The settings file `settings/agencies/training/deployment.json` sets `environment` to `training`.
- On the first start, the server records the environment and the agency id in the database table `deployment_marker`. A later start with a different environment or agency id fails with a message that names both. The check is `assertDeployment` in `server/domain/ops.ts`.
- The same check fails the start if the users, cases or audit log hold rows for another agency.
- A production deployment refuses `auth.localSignIn` set to `demo`. `server/config.ts` holds this check.
- Every page shows a banner that reads "Training environment" and "Fictional cases only". A test deployment reads "Test environment" and the same second line. The banner is in `portal/components/app/shell.tsx`.
- The list of open decisions shows an item "Live system". The note says the system is set up for training and not for live work (`server/domain/deployment.ts`).

## Scan for real data

`GET /api/ops/identifier-scan` looks for real data in a training or test database. It needs the same permission as reading system status. It returns:

| Result                      | What it counts                                                                    |
| --------------------------- | --------------------------------------------------------------------------------- |
| `casesNotMarkedSynthetic`   | Cases whose number does not start with `SYN-` or match the generated test pattern |
| `casesWithSsnPattern`       | Cases whose data holds text shaped like a Social Security number                  |
| `usersWithRealLookingEmail` | Users whose email does not end in `@example.invalid` or `@demo.example`           |
| `clean`                     | `true` only when all three counts are zero                                        |

The scan refuses to run on a production database. `test/ops.verify.test.ts` tests it.

## Set up training for your jurisdiction

{% stepper %}
{% step %}
Copy the folder `settings/agencies/training` to a new folder in `settings/agencies`.
{% endstep %}
{% step %}
In the new `deployment.json`, change the `brand` block and the `agencyId`. Keep `environment` set to `training`.
{% endstep %}
{% step %}
Pick a database folder that no other deployment uses. Pick your own data key and set it in `QCP_DATA_KEY`.
{% endstep %}
{% step %}
Run the server with `QCP_STATE` set to the new folder name and `QCP_DB_DIR` set to the isolated database folder. The `package.json` script `training:start` shows the form.
{% endstep %}
{% endstepper %}

{% hint style="info" %}
`test/ops.verify.test.ts` loads the `training` settings and checks the environment and the scan. No test starts the server with `npm run training:start`.
{% endhint %}
