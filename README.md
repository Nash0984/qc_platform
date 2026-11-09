# QC Platform (working name)

White-label SNAP Quality Control platform. Runs standalone as a sidecar (receives case extracts, holds the whole QC workflow) or embedded beside an eligibility system. Roles, duties, human decision gates, vocabulary, auth policy and workflow are agency configuration (`settings/*.json`), not code.

**Status: working prototype with synthetic data. Not for production use.** Rule values (thresholds, benefit tables) are unverified placeholders and flagged as such in the UI. Open work is tracked in the Open work tracker tab of the SNAP QC Platform Requirements Specification.

## Run it

Claude Code cloud sessions run these steps on their own through `.claude/hooks/session-start.sh`.

```
nvm use                          # the Node version in .nvmrc (on Windows, nvm-windows: nvm install, then nvm use, with that version)
npm install -g npm@<version>     # the version in devEngines.packageManager in package.json; npm 12 runs no package install script unless allowScripts in package.json approves it
npm ci
pnpm --dir portal install --frozen-lockfile   # the web app's own packages
npm run hooks                    # once per clone: turns on the pre-commit checks in .githooks/
npm run tools:python             # the hash-pinned lint and coverage tools in .venv, which the pre-commit checks and npm run verify put on PATH
npx playwright-core install chromium   # once per server, and again after a playwright-core upgrade: the browser that makes letter PDFs (also install the Noto Sans, Noto Sans CJK and Noto Naskh Arabic fonts)
npm run build                    # the web app, into public/ (QCP_WEB_DIR to serve another folder)
npm run admin:create -- --email you@example.org --name "Your Name"   # while no active account is an administrator
npm run admin:create -- --email isso@example.org --name "Their Name" --security-manager   # while no active account holds the role that approves privileged roles (gate HG-14); either order
npm run db:migrate               # hosted database in production only: runs the schema files with DATABASE_URL_DIRECT (the migration login); the server then only checks them (docs/DATABASE.md)
npm start                        # http://localhost:3000
npm run demo:seed -- <new folder>   # optional: a training copy with synthetic cases and demo users (never production)
npm run verify                   # every check and every test; run it before you open a pull request (GitHub Actions and CircleCI also run it on each push; `docs/CONVENTIONS.md`, "Running the tests", says what counts for a merge)
npm test                         # every test in test/; to run them on Postgres, set TEST_DATABASE_URL to a throwaway server where the login may create databases (docs/CONVENTIONS.md, "Running the tests")
npm run typecheck
```

Demo logins: `reviewer1@`, `supervisor@`, `director@`, `county@`, `policy@`, `corrective@`, `fns@`, `admin@`, `auditor@demo.example`; password `Demo-Passphrase-2026!`. First login forces authenticator enrolment: scan the QR, or type the key into any TOTP app. Seeding is refused when `NODE_ENV=production`.

Data lives in an embedded Postgres (PGlite) under `./data`. No hosting or external database is assumed; the SQL is plain Postgres so any server can replace it later.

## Docs

- `docs/ARCHITECTURE.md` modules, data model, request path
- `docs/AUTH_DESIGN.md` authentication, MFA, sessions, federation, threat notes
- `docs/SUPERVISOR_DUTIES.md` sourced duty set and how to reconfigure it
- `docs/COMPETITOR_PARITY.md` feature matrix against public vendor material
