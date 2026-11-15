---
name: Replit toolchain persistence
description: Why the required Node and npm must be checked separately after environment recreation.
---

Do not assume a previously downloaded Node runtime under the home cache
survives environment recreation. Keep reproducible runtime downloads in an
ignored workspace folder, preserve the Node baseline in `.nvmrc`, and verify
that a working npm is available. Do not require an exact npm version.

**Why:** The project requires Node 26.13 or newer, but the user clarified on
2026-11-11 that the repository does not need to pin npm to an exact version.
The official Node 26.13 archive bundles npm 11.20, while the workspace also
provides a separately installed npm.

The raw agent shell can select Node 24 while the managed application already
uses the required Node 26 runtime. Passing checks in that shell alone do not
verify the supported baseline.

**Why:** Workflow setup and ordinary shell commands can have different runtime
search paths even within the same workspace.

**How to apply:** Load the project's runtime bootstrap before every validation,
inventory export, build or application start. Check the command's Node version,
not just the running application's version. Keep the Node minimum; allow any
available working npm. Put the
workspace npm directory before Node's bundled npm when intentionally choosing
the workspace package-manager executable.

Nix system-package changes can remain absent from the active runtime PATH even
after the package list and install callback report success. Restarting only the
app workflow may not reload the Nix shell; Replit documents restarting compute
from the command palette (Cmd/Ctrl+K → “Restart compute”) to apply the change.

**Why:** The ClamAV package was configured on the current Nix channel, but the
workflow still could not find `freshclam` until the shell environment is
reloaded.

**How to apply:** After changing Nix channels or packages, restart compute from
the command palette, then verify required commands with `command -v` in the
environment that starts the app.
