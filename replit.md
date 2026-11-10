# Replit setup

QC Platform is a separate product from JAWN Quality Control. It keeps its own
local PGlite database and authentication. The Replit preview serves the existing
React portal through the existing Fastify server; it does not use a mockup or
another product's services.

## Run the app

This repository requires Node.js 26.13.0, npm 12.2.1, and pnpm 12.16.1. The
Replit-managed Node modules available during setup did not include Node 26, so
the repository's setup hook downloaded Node 26.13.0 from nodejs.org and checked
its published SHA-256 checksum. The Replit Nix packages in `.replit` provide
the native libraries required by Node and Chromium.

Build the portal, then run the configured **Start application** workflow:

```sh
bash scripts/replit_owner.sh start
```

It explicitly ignores injected database URLs, uses the Replit preview host for
passkey registration, and serves the actual portal using the local owner
database at `data/replit-owner`. The owner account uses native QC Platform
sign-in, not Clerk. No personal account details belong in this document.

The previous demo database is preserved. To return to that separate demo copy,
replace the workflow command with:

```sh
unset DATABASE_URL DATABASE_URL_DIRECT
source scripts/replit_env.sh
export HOST=0.0.0.0 PORT=5000 BASE_URL="https://${REPLIT_DEV_DOMAIN}"
export QCP_ALLOW_DEV_KEY=1 QCP_DB_DIR=data/replit-preview-clean
npm run dev
```

The demo copy has fictional accounts and synthetic sample cases; these were
not copied into the owner database. Both databases are under ignored `data/`;
never put real household or medical information in it. To create another
synthetic copy, use `npm run demo:seed -- <new-empty-folder>`.

## First owner account

There is no unrestricted `owner` role in QC Platform. The first owner's
administrative account uses the existing **Agency administrator** role
(`system_admin`): it manages accounts and settings, not casework or security
approvals. The product's separation of duties remains in force.

In Replit's private **Shell**, not a workflow or chat, run:

```sh
bash scripts/replit_owner.sh setup "Your Name" your-email@example.org
```

While developing, use a fictional name and an `.example` email. This creates
the first administrator in the separate, unseeded `data/replit-owner` database.
It ignores injected database URLs and does not modify or replace the demo
database. No public first-visitor registration is enabled.

The one-time password appears only in your Shell. Do not paste it into chat.
First sign-in requires changing it and enrolling a passkey/security key.
Alternatively, set `QCP_OWNER_INITIAL_PASSWORD` through Replit's secure Secrets
form and use `setup-secret` instead of `setup`. This mode never prints the
password and can run without a private terminal. It does not create a new
account when an administrator already exists. After first sign-in and the
required password change, remove the temporary secret from Replit Secrets.
The `start` command removes it from the server process's environment.
Running setup again refuses to create another administrator while an active
administrator exists. The underlying bootstrap is also the documented recovery
path if every administrator has been disabled; workspace access is trusted.

The configured preview already uses `bash scripts/replit_owner.sh start`.
To return to the untouched demo database, stop it, restore the demo workflow
command above, then start it again. Do not run both copies on port 5000.

A different person must hold the security manager role to approve privileged
role requests. Set up that first account in the same private Shell:

```sh
bash scripts/replit_owner.sh setup "Security Manager" security@example.org --security-manager
```

Do not assign both roles to one person to bypass approval controls. This is a
development-only setup, not a production onboarding procedure.

## Verification

Replit's supported Python package setup installs the repository-required
`reuse==6.3.0` license checker from `pyproject.toml` into `.pythonlibs`.
The Nix `file` package supplies libmagic, which its encoding detector needs.
REUSE is GPL-licensed development tooling, not an application library or part
of the browser bundle. `npm run check:headers` uses it; other full-verification
Python tools are still listed in `requirements-dev.txt`.

The project documents `npm run verify` as its full check and test gate. Run
commands with the required Node version on `PATH`; the PDF and browser tests
also need `PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/qc-platform/pw"`, and the
Python tools installed from `requirements-dev.txt` on `PATH`.

This prototype is not for production use. Do not connect it to another
product's database or sign-in, and do not publish it as a production service.
