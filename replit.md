# Replit setup

QC Platform is a separate product from JAWN Quality Control. It keeps its own
local PGlite database and authentication. The Replit preview serves the existing
React portal through the existing Fastify server; it does not use a mockup or
another product's services.

## Where application files belong

- `portal/pages/`: routed screens and styles owned by one screen, such as the policy manual and public glossary.
- `portal/components/app/`: shared product layouts and components, such as the staff workspace and sign-in frame. Generic controls belong in `portal/components/ui/`.
- `server/routes/` and `server/domain/`: HTTP endpoints and server-side business behavior, respectively.
- `test/`: executable checks. `generated-artifacts/` holds local screenshots and test outputs; `research/` holds reference material, not application runtime code.

## Git branch roles

Keep this shared application checkout on local `main`, tracking `origin/main`.
`origin` is the QC Platform GitHub repository, `Nash0984/qc_platform`;
`origin/main` is the locally recorded GitHub branch, not a second local branch.
Check the live remote before declaring synchronization: a tracking ref can be
stale. Use `git status --short --branch`, `git branch -avv`, and
`git ls-remote --heads origin` to distinguish these states.

`gitsafe-backup/main` belongs to Replit's internal backup remote. It is not
another product branch, a development branch, or proof that GitHub is current.
Do not rename or delete platform-managed backup refs. Inspect historical work
without switching the shared checkout; remove obsolete user branches only with
authorization and after checking both ancestry and source differences.

## Run the app

This repository requires Node.js 26.13.0 or newer and a working npm. The
repository's setup hook downloads the pinned Node version from nodejs.org and
checks its published SHA-256 checksum. npm is intentionally not pinned to an
exact release; setup verifies that the available package manager runs. The
Replit Nix packages in `.replit` provide the native libraries required by Node
and Chromium.

Replit currently offers Node 24 as its Node IDE module; it is not the
application runtime. Before running Node or npm commands manually in the Shell,
run `source scripts/replit_env.sh`. This selects and verifies the required
Node 26.13.0 runtime and a working npm. The application workflow already loads
this environment.

Build the portal, then run the configured **Start application** workflow:

```sh
bash scripts/replit_owner.sh start
```

It explicitly ignores injected database URLs and serves the actual portal using
the local owner database at `data/replit-owner`. Agency deployments use their
configured OIDC or SAML identity provider; application-owned roles and permissions
remain separate. The development owner uses the explicitly enabled local owner
sign-in with a password and passkey. No personal account details belong here.

The previous demo database is preserved. To return to that separate demo copy,
replace the workflow command with:

```sh
unset DATABASE_URL DATABASE_URL_DIRECT
source scripts/replit_env.sh
export HOST=0.0.0.0 PORT=5000 BASE_URL="https://${REPLIT_DEV_DOMAIN}"
export QCP_ALLOW_DEV_KEY=1 QCP_DB_DIR=data/replit-preview-clean
npm run agency:configure
npm run dev
```

Application startup does not create demo users, cases, rules, or agency
defaults. Run `agency:configure` once for a new local database; it writes only
the migration-login mapping, deployment marker, and workflow stage positions.
Do not put real household or medical information in the preview database.

To include the delivered policy package in an explicitly targeted deployment,
run `npm run agency:configure -- --install-policy`. Without that flag,
configuration still writes metadata only. Alternatively, the authenticated
software owner can review and import the package from the policy-setup screen,
or from **Rules → Delivered policy package**. Both paths use the same
content-fingerprinted, validated package and atomic audit entry. Existing
agency rules are never overwritten; conflicting changes use the rule-change
review. This installs policy data, not cases or accounts, and never runs as a
background or application-startup action.

## First owner account

The reserved `software_owner` role is the software owner's full-access account.
It can perform every workflow role and, where explicitly configured, approve
its own work for the authorized solo operation. Ordinary agency staff retain
their separation-of-duties controls. Provider sign-up, email matching, metadata,
and normal role-management screens cannot claim software ownership.

In Replit's private **Shell**, not a workflow or chat, run:

```sh
bash scripts/replit_owner.sh setup "Your Name" your-email@example.org
```

While developing, use a fictional name and an `.example` email. This creates
the first account and claims software ownership in the separate, unseeded
`data/replit-owner` database.
It ignores injected database URLs and does not modify or replace the demo
database. No public first-visitor registration is enabled.

Set `QCP_OWNER_INITIAL_PASSWORD` through Replit's secure Secrets form before
setup. Both `setup` and `setup-secret` read it without printing it. Never paste
credentials into chat. First sign-in requires changing it and enrolling a
passkey/security key. Setup does not create a new account when an administrator
already exists. After first sign-in and the required password change, remove
the temporary secret from Replit Secrets.
The `start` command removes it from the server process's environment.
Running setup again refuses to create another administrator while an active
administrator exists. The underlying bootstrap is also the documented recovery
path if every administrator has been disabled; workspace access is trusted.

The configured preview already uses `bash scripts/replit_owner.sh start`.
To return to the untouched demo database, stop it, restore the demo workflow
command above, then start it again. Do not run both copies on port 5000.

For ordinary agency staff, a different authorized person approves privileged
role requests. Set up a security manager in the same private Shell:

```sh
bash scripts/replit_owner.sh setup "Security Manager" security@example.org --security-manager
```

Do not grant ordinary staff the reserved owner role to bypass controls. The
configured owner wrapper enables authorized solo approval only for the claimed
software owner. To claim an existing account, use
`bash scripts/replit_owner.sh owner owner@example.org` in the private Shell.
This is a development setup, not a production onboarding procedure. For each
intended client database, `npm run owner:claim -- --help` documents the explicit
target confirmation and production ownership process. No account or session is
implicitly shared between databases or identity providers.

## Rules inventory entry point

Before repeating source discovery, consult **Rules → Coverage → Source
inventory** and the existing registers under `research/rules-mining`,
`research/rules-inventory`, and `analysis/jawnarch/harvest`.

```sh
source scripts/replit_env.sh
npm run rules:inventory
npm run rules:inventory:check
npm run rules:recover:check
npm run rules:workbooks:check
```

The JSON export is written under ignored `generated-artifacts/`. The CLI is a
source-only snapshot; only the authenticated application response includes its
scoped runtime records. Exact source hashes, original locators, overlapping
occurrences, review status and runtime installation are separate. Tree listings,
workbook extraction and historical claims are not full semantic inspection or
proof of complete national policy coverage. The scope is the entire US safety
net and tax preparation/filing across all jurisdictions and historical periods.

## Verification

Replit's supported Python package setup installs the repository-required
`reuse[charset-normalizer]==6.3.0` license checker from `pyproject.toml` into
`.pythonlibs`. The explicit encoding extra avoids depending on a discoverable
libmagic shared library in this Nix environment.
REUSE is GPL-licensed development tooling, not an application library or part
of the browser bundle. `npm run check:headers` uses it; other full-verification
Python tools are still listed in `requirements-dev.txt`. The pinned NumPy,
pandas and pytest packages in `pyproject.toml` also support `npm run ml:test`;
they are development tools, not a production model-serving dependency.

The project documents `npm run verify` as its full check and test gate. Run
commands with the required Node version on `PATH`; the PDF and browser tests
also need a browser. `scripts/replit_env.sh` explicitly selects the installed
system Chromium with `QCP_PDF_BROWSER_EXECUTABLE` when no override is supplied.
Other environments can use an absolute system-browser path or install the
Playwright browser and configure `PLAYWRIGHT_BROWSERS_PATH`. An invalid explicit
executable fails rather than silently using a different browser.

Applied numbered SQL migrations are byte-immutable, including comments. Do not
edit one to satisfy documentation/header checks or rebuild an existing database
to accommodate such edits. A hash-bound `.sql.metadata.json` sidecar can supply
descriptive header metadata without changing the SQL; automatic header fixes
refuse numbered migrations. Schema changes belong in a new numbered migration.

`npm run test:reviewer-ui` rebuilds the real portal and checks the signed-in
extra-check work list on desktop and phone in an isolated synthetic fixture.
It refuses external test database settings, uses normal native authentication,
and writes screenshots only under ignored `generated-artifacts/`.

This Replit environment is development-only; production readiness is assessed
separately. Do not connect it to another product's database or sign-in, and do
not publish it as a production service.
