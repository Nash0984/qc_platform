---
name: Playwright on Nix workspaces
description: Running Playwright's downloaded Chromium in a Replit Nix environment.
---

Playwright's downloaded headless Chromium may not start in a Nix workspace because it expects shared libraries that are not available through the host loader by default. Installing Nix system dependencies alone does not necessarily make those paths available to a child process.

**Why:** The manual browser test uses an intentionally narrow environment allowlist for Chromium. Passing an arbitrary `LD_LIBRARY_PATH` through the application environment would weaken that boundary.

**How to apply:** Keep the application allowlist unchanged. Resolve a Nix-provided Chromium executable in the parent shell before launching tests, then pass its absolute path through the existing browser override. Do not run `nix shell` inside the restricted browser child: missing Nix environment configuration can make it attempt an unwritable store and fail with a misleading browser-closed error. A resolved Nix Chromium passed the local synthetic manual, account, handoff, rules, reviewer, permissions, and owner browser suites. This does not guarantee compatibility with every Chromium release: Playwright recommends its matched bundled browser. CI's `playwright-core install --with-deps chromium` uses conventional system libraries and should remain the matched-browser check.
