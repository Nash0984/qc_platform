---
name: Playwright on Nix workspaces
description: Running Playwright's downloaded Chromium in a Replit Nix environment.
---

Playwright's downloaded headless Chromium may not start in a Nix workspace because it expects shared libraries that are not available through the host loader by default. Installing Nix system dependencies alone does not necessarily make those paths available to a child process.

**Why:** The manual browser test uses an intentionally narrow environment allowlist for Chromium. Passing an arbitrary `LD_LIBRARY_PATH` through the application environment would weaken that boundary.

**How to apply:** Keep the application allowlist unchanged. Resolve a Nix-provided Chromium executable in the parent shell before launching tests, then pass its absolute path through the existing browser override. Do not run `nix shell` inside the restricted browser child: missing Nix environment configuration can make it attempt an unwritable store and fail with a misleading browser-closed error. A resolved Nix Chromium passed the local synthetic manual, account, handoff, rules, reviewer, permissions, and owner browser suites. This does not guarantee compatibility with every Chromium release: Playwright recommends its matched bundled browser. CI's `playwright-core install --with-deps chromium` uses conventional system libraries and should remain the matched-browser check.

In this workspace, a Nix package query returned a store path that was not materialized; the installed Replit tool launcher resolved to the usable browser executable.

When adding mobile checks to a desktop role scenario, return to the desktop viewport before continuing with desktop-only controls. Inspect at least one recorded control and its result rather than assuming a browser evaluation supplied it.

**Why:** A correctly collapsed mobile menu can hide the control the rest of a desktop test expects. A browser evaluation that returns `undefined` can also silently omit report fields.

**How to apply:** Isolate temporary viewport changes. Prefer Playwright's locators for evidence about controls; when using browser evaluation, check the returned value instead of treating a lack of exceptions as proof.

When testing many independent staff sign-ins against one in-process application, represent their client addresses in the test transport and assert the sign-in response before waiting for passkey controls.

**Why:** Two sign-ins per staff role from the same implicit client exhausted the application's sign-in limit mid-matrix. It looked like a missing passkey button and passed when the role ran alone.

**How to apply:** Keep the application's limits enabled. Assign each simulated client a distinct documentation-range address in the transport for role coverage; use a shared address deliberately when testing the rate limit.

When refreshing shared navigation, check both the rendered contrast and the visible current-page label at each breakpoint.

**Why:** A utility can override a component's intended text color across CSS layers, and a text locator can match the hidden desktop label as well as the visible mobile label.

**How to apply:** Inspect the captured browser image in addition to running behavior tests. Scope assertions to the visible navigation surface, and keep decorative labels separate from the text a user needs to identify.

Navigation labels and accessible names can differ when live count badges are
included. Including hidden elements does not correct an exact-name mismatch.

**Why:** A collapsed Cases link had both a hidden-state constraint and a count in
its accessible name; addressing only the hidden state still left it unfindable.

**How to apply:** For recording/navigation helpers, identify the real destination
link independently of its changing badge text, open its actual disclosure, then
click the visible link. Verify the rendered screen rather than assuming the
registered page label equals the browser's accessible name.

Headless Chromium is not evidence that a PDF's native print dialog or physical
printing works. Keep print-button availability separate from end-to-end printing
claims.

**Why:** The native PDF frame can fail to navigate in headless mode and can reject
the parent page's print call as cross-origin, even when the saved PDF downloads
and renders correctly.

**How to apply:** Use a normal, headed browser for print acceptance. Performance
benchmarks may assert print availability, but must state that limit rather than
suppress browser errors or substitute a fake print implementation.
