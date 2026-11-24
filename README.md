# QC Platform

White-label SNAP Quality Control platform. Runs standalone as a sidecar (receives case extracts, holds the whole QC workflow) or embedded beside an eligibility system. Roles, duties, human decision gates, vocabulary, auth policy and workflow are agency configuration (`settings/*.json`), not code.

**Development status:** this is the QC Platform application, developed with synthetic records and separate from sibling JAWN products. Development verification is not production certification. Inspect current code and source-specific review evidence before making claims about policy validity, coverage or release readiness; older reports are not authoritative for today's implementation.

## Repository map

The repository keeps the application, policy configuration and supporting tools in separate directories:

| Path                        | Purpose                                                                    |
| --------------------------- | -------------------------------------------------------------------------- |
| `server/`                   | Fastify API, authentication, domain services and database migrations       |
| `portal/`                   | React application source and frontend dependencies                         |
| `settings/`                 | Agency configuration, policy assets and attributed source material         |
| `test/`                     | Automated regression and synthetic browser tests                           |
| `scripts/`                  | Application administration, setup and quality checks                       |
| `tools/`                    | Reusable developer and corpus-processing tools                             |
| `ml_pipeline/`              | Machine-learning data preparation and validation                           |
| `research/`, `analysis/`    | Source-backed research, inventory indexes and analysis code                |
| `docs/`                     | Architecture, operating procedures and engineering conventions             |
| `artifacts/mockup-sandbox/` | Separate design sandbox; not the application implementation                |
| `generated-artifacts/`      | Local corpus captures, exports and verification outputs; excluded from Git |
| `data/`, `public/`          | Local database files and compiled frontend output; excluded from Git       |

Keep source in these existing areas rather than creating parallel application roots. Follow [the engineering conventions](docs/CONVENTIONS.md) for file headers, naming, script registration and checks. Preserve third-party attribution through `REUSE.toml` and `LICENSES/`.

For the consolidated rules corpus, start with [the inventory entry point](research/rules-inventory/README.md) and its machine-readable index. Generated downloads are outputs of that inventory, not competing registers. They and the local database are not recovered by cloning Git: retain their verified backups separately.

The three retained plans under `docs/task-history/` are versioned historical project records, not current execution instructions. Platform state under `.local/` remains excluded. Corpus source captures remain valuable reusable evidence even when stored outside Git; their manifests do not replace the underlying bytes.

See [corpus preservation and portability](research/rules-inventory/PRESERVATION.md) for the full asset categories and remaining restore requirements. `npm run rules:portability:audit` verifies the saved archive and audits excluded project artifacts; it is not a semantic rules review or an off-machine backup.

For the configured Replit preview, isolated owner database and owner-account setup, follow [the Replit setup instructions](replit.md). The generic commands below also support other development environments; they do not replace that preview configuration.

## Run it

Claude Code cloud sessions run these steps on their own through `.claude/hooks/session-start.sh`.

```
nvm use                          # Node 26.13.1, as pinned in .nvmrc
npm --version                   # npm 12.2.1, as required by package.json
npm ci
pnpm --dir portal install --frozen-lockfile   # the web app's own packages
npm run tools:python             # the hash-pinned lint and coverage tools in .venv, used by npm run verify
npx playwright-core install chromium   # once per server, and again after a playwright-core upgrade: the browser that makes letter PDFs (also install the Noto Sans, Noto Sans CJK and Noto Naskh Arabic fonts)
npm run build                    # the web app, into public/ (QCP_WEB_DIR to serve another folder)
npm run db:migrate               # hosted database: apply schema with DATABASE_URL_DIRECT before provisioning
npm run agency:configure         # explicitly writes metadata with DATABASE_URL_DIRECT (the migration login) or the local dev DB
npm run admin:create -- --email you@example.org --name "Your Name" --password-from-env   # QCP_OWNER_INITIAL_PASSWORD must be set securely
npm run admin:create -- --email isso@example.org --name "Their Name" --security-manager --password-from-env
npm start                        # http://localhost:3000
npm run verify                   # every check and every test; run it before opening a pull request (Semaphore CI runs the same verification gate; see `docs/CONVENTIONS.md`)
npm test                         # every test in test/; to run them on Postgres, set TEST_DATABASE_URL to a throwaway server where the login may create databases (docs/CONVENTIONS.md, "Running the tests")
npm run typecheck
```

Application startup creates no demo users, cases, or policy records. The agency metadata command above is an explicit setup step; a fresh local database also applies schema migrations when opened. Normal startup only checks configuration and does not write these metadata rows.

Local data lives in an embedded Postgres (PGlite) under `./data`; hosted PostgreSQL is also supported through the documented database configuration. The configured Replit owner preview deliberately uses its isolated local database. See [database operations](docs/DATABASE.md); never point development or tests at another product's database.

## Docs

- `docs/ARCHITECTURE.md` modules, data model, request path
- `docs/AUTH_DESIGN.md` authentication, MFA, sessions, federation, threat notes
- `docs/SUPERVISOR_DUTIES.md` sourced duty set and how to reconfigure it
- `docs/COMPETITOR_PARITY.md` feature matrix against public vendor material
