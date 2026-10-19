# Training environment (DE-10.7)

A training deployment holds synthetic data only, so new staff can practise without touching real cases.

## Start one

1. `npm run training:seed` fills a new folder, `data/training-pgdata`, with 13 demo users and 24 synthetic cases. It refuses a folder that already has users.
2. `npm run training:start` runs the server against that folder with the `training` State file.
3. Every demo user signs in with the demo password the seed command prints.

## What keeps it safe

- The State file `settings/agencies/training/deployment.json` sets `environment` to `training`. Start-up records that on the database and refuses a later start with a different environment or State (DE-10.2).
- Every screen shows a "Training environment" notice (shell.tsx).
- The seed command refuses to run when the environment is `production`.
- `GET /api/ops/identifier-scan` (DE-10.3) looks for real-looking identifiers in non-production databases.

## For a State

Copy `settings/agencies/training` to your own State folder, change the brand block, keep `environment` as `training`, and give it its own database folder and keys.
