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

Build the portal, then run the configured **Start application** workflow. It
explicitly ignores injected database URLs, uses the Replit preview host for
passkey registration, and points to a fresh local demo database:

```sh
unset DATABASE_URL DATABASE_URL_DIRECT
export PATH="$HOME/.cache/qc-platform/node-v26.13.0-linux-x64/bin:$PATH"
export HOST=0.0.0.0 PORT=5000 BASE_URL="https://${REPLIT_DEV_DOMAIN}"
export QCP_ALLOW_DEV_KEY=1 QCP_DB_DIR=data/replit-preview-clean
npm run dev
```

The preview uses a separate local database seeded with fictional demo accounts
and synthetic sample cases. The seed is under the ignored `data/` directory;
never put real household or medical information in it. To create another
synthetic copy, use `npm run demo:seed -- <new-empty-folder>`.

## Checks

The project documents `npm run verify` as its full check and test gate. Run
commands with the required Node version on `PATH`; the PDF and browser tests
also need `PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/qc-platform/pw"`, and the
Python tools installed from `requirements-dev.txt` on `PATH`.

This prototype is not for production use. Do not connect it to another
product's database or sign-in, and do not publish it as a production service.
