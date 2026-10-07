# QC Platform (working name)

White-label SNAP Quality Control platform. Runs standalone as a sidecar (receives case extracts, holds the whole QC workflow) or embedded beside an eligibility system. Roles, duties, human decision gates, vocabulary, auth policy and workflow are tenant configuration (`config/*.json`), not code.

**Status: working prototype with synthetic data. Not for production use.** Rule values (thresholds, benefit tables) are unverified placeholders and flagged as such in the UI. See `docs/GAPS.md`.

## Run it
```
npm install
QCP_SEED_DEMO=1 npm start        # http://localhost:3000, seeds synthetic cases and 10 demo users
npm test                         # 13 tests: auth, workflow, API
npm run typecheck
```
Demo logins: `reviewer1@`, `supervisor@`, `director@`, `county@`, `policy@`, `corrective@`, `fns@`, `admin@`, `auditor@demo.example`; password `Demo-Passphrase-2026!`. First login forces authenticator enrolment (scan the QR, or type the key into any TOTP app) and shows 10 one-time recovery codes. Seeding is refused when `NODE_ENV=production`.

Data lives in an embedded Postgres (PGlite) under `./data`. No hosting or external database is assumed; the SQL is plain Postgres so any server can replace it later.

## Docs
- `docs/ARCHITECTURE.md` modules, data model, request path
- `docs/AUTH_DESIGN.md` authentication, MFA, sessions, federation, threat notes
- `docs/SUPERVISOR_DUTIES.md` sourced duty set and how to reconfigure it
- `docs/COMPETITOR_PARITY.md` feature matrix against public vendor material
- `docs/GAPS.md` what is unverified or not built
