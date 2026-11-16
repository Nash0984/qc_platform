# Diagnose Clerk Enabled-State Mismatch

## What & Why

Determine why a Clerk-connected account remains usable while one or more screens report Clerk as disabled. The code and git history show that Replit's connected-integration status, Clerk's own account availability, frontend configuration, and server-side application authentication are distinct states; identify which one the reported screen represents and whether the app is actually configured for Clerk sign-in.

## Done looks like

- The exact disabled screen and the meaning/source of its status are identified.
- Findings distinguish the Clerk account/provider state, the connected integration state, and the app's frontend and server enablement checks.
- Git history and current implementation provide evidence for the explanation.
- A concise root-cause report states whether this is expected behavior, a status-display mismatch, or a runtime configuration issue, and recommends the smallest next action.
- No credentials, account links, integration settings, or application code are changed during investigation.

## Out of scope

- Enabling or disabling Clerk, changing environment variables or connected integrations, or changing deployment settings.
- Creating, linking, or migrating user accounts; changing roles, MFA, or application authorization.
- Implementing a UI or authentication fix before the cause is confirmed and approved.

## Steps

1. **Review history and intended behavior** — Trace the commits that introduced the Clerk sign-in screen and explicit identity linking, and review the associated implementation and tests to establish intended behavior and known gates.
2. **Trace status and sign-in paths** — Follow the reported screen's status source through frontend public configuration and server route registration, then distinguish those checks from the Clerk SDK's provider account/session state and local sign-in modes.
3. **Compare the observed environment safely** — Inspect the exact affected screen and non-secret integration/runtime status in the relevant environment. Do not reveal or copy keys; do not treat an existing Clerk identity or session alone as proof that the application server is enabled.
4. **Report the cause and next action** — Cite the relevant current code and git-history evidence, explain the observed state mismatch, and recommend whether the fix belongs in the integration configuration, app environment, or status copy. Make no changes as part of this investigation.

## Relevant files

- `portal/components/app/clerk_auth.tsx`
- `portal/components/app/auth.tsx`
- `server/routes/auth_routes.ts`
- `server/routes/clerk.ts`
- `server/auth/clerk.ts`
- `docs/CLERK_AUTH.md`
- `test/clerk_auth.test.ts`
- `test/clerk_auth_ui.browser.ts`
