---
name: Playwright on Nix workspaces
description: Running Playwright's downloaded Chromium in a Replit Nix environment.
---

Playwright's downloaded headless Chromium may not start in a Nix workspace because it expects shared libraries that are not available through the host loader by default. Installing Nix system dependencies alone does not necessarily make those paths available to a child process.

**Why:** The manual browser test uses an intentionally narrow environment allowlist for Chromium. Passing an arbitrary `LD_LIBRARY_PATH` through the application environment would weaken that boundary.

**How to apply:** Keep the application allowlist unchanged. For a local-only test, use the configured browser executable override with a temporary wrapper that sets the Nix library paths before launching Chromium. CI's `playwright-core install --with-deps chromium` uses the conventional system libraries and does not need this workaround.
