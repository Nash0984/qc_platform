# QC Platform (working name)

White-label SNAP Quality Control platform. Runs standalone as a sidecar (receives case extracts, holds the whole QC workflow) or embedded beside an eligibility system. Roles, duties, human decision gates, vocabulary, auth policy and workflow are agency configuration (`settings/*.json`), not code.

**Status: working prototype with synthetic data. Not for production use.** Rule values (thresholds, benefit tables) are unverified placeholders and flagged as such in the UI. Open work is tracked in the Open work tracker tab of the SNAP QC Platform Requirements Specification.

## Run it

Claude Code cloud sessions run these steps on their own through `.claude/hooks/session-start.sh`.

```
nvm use                          # Node 26.13.0, the version in .nvmrc (on Windows, nvm-windows: nvm install 26.13.0, then nvm use 26.13.0)
npm install -g npm@12.2.1        # the npm version in devEngines in package.json; npm 12 runs no package install script unless allowScripts in package.json approves it
npm ci
pnpm --dir portal install --frozen-lockfile   # the web app's own packages
npm run hooks                    # once per clone: turns on the pre-commit checks in .githooks/
python3 -m pip install -r requirements-dev.txt   # in a virtual environment: the pinned lint and coverage tools the pre-commit checks and npm run verify need
npx playwright-core install chromium   # once per server, and again after a playwright-core upgrade: the browser that makes letter PDFs (also install the Noto Sans, Noto Sans CJK and Noto Naskh Arabic fonts)
npm run build                    # the web app, into public/ (QCP_WEB_DIR to serve another folder)
npm run admin:create -- --email you@example.org --name "Your Name"   # once, on an empty database
npm start                        # http://localhost:3000
npm run demo:seed -- <new folder>   # optional: a training copy with synthetic cases and demo users (never production)
npm run verify                   # every check and every test; run it before you open a pull request (there is no CI service; run it in a Claude Code session or locally and post the result on the pull request)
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
