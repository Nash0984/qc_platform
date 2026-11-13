---
name: Replit toolchain persistence
description: Why the required Node and npm must be checked separately after environment recreation.
---

Do not assume a previously downloaded toolchain under the home cache survives
environment recreation. Keep reproducible runtime downloads in an ignored
workspace folder, and check both Node and npm before verification.

**Why:** A later session had only the default Node 20 available even though
earlier setup had run Node 26.13 from the home cache. The official Node 26.13
archive also bundles npm 11.20, not this repository's required npm 12.2.1.
Restoring Node alone is insufficient.

**How to apply:** Use the Replit runtime setup when starting or rebuilding this
project. Preserve the repository's version requirements; do not lower them to
match the default module. A missing pinned package manager must fail clearly,
not silently use the archive's bundled npm.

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
