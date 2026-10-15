# Architecture

**Server** (`src/`): Fastify + TypeScript. **UI** (`public/`): dependency-free ES-module SPA. **DB**: PGlite (embedded Postgres), schema in `src/db/001_init.sql`.

| Module | Role |
|---|---|
| `config.ts` | zod schema for the tenant config plus invariants checked at boot (e.g. every human gate has `systemMayDecide=false`, no role holds incompatible pairs, every permission referenced exists) |
| `auth/` | passwords (PBKDF2-HMAC-SHA-512; local sign-in limited by auth.localSignIn), TOTP, recovery codes, WebAuthn, OIDC, SAML, sessions, API keys |
| `policy/engine.ts` | one place that answers "may this principal do X to this case": permissions, office scope, post-transmission-only roles, separation of duties, step-up, human-only gates |
| `domain/` | Handbook code tables, FNS-380 computation lines 1-34, finding validation, extra check list (rebuild in progress: slices 1 to 5 exist as services only, no routes or screens; see SECOND_LOOK_DESIGN.md), `CaseService` (intake, assign, stage advance, clearance, transmittal, analytics) |
| `audit/chain.ts` | append-only SHA-256 hash chain; a DB trigger blocks update/delete; `/api/audit/verify` recomputes the chain |
| `export/snapqcs.ts` | builds a SNAP-QCS variable-length upload from the public schema (layout unverified) |

## Case life cycle (configurable)
Assigned -> Field work -> Determination -> File assembly -> Clearance -> Cleared -> Transmitted. Each stage has a gate checklist the server enforces. The 115-day clock runs from the end of the sample month.

## Human decision gates
HG-1 findings, HG-2 model suggestions, HG-3 second-party clearance, HG-4 intake exceptions, HG-5 transmittal approval, HG-6 disputes. Each names who may decide, whether recent MFA is needed, whether a written reason is needed. The system can suggest (extra check list) but `systemMayDecide` is forced false and a service account cannot decide anything.

## Separation of duties
SOD-1 supervisor cannot clear a case they reviewed. SOD-2 amender differs from reviewer, amendments logged. SOD-3 transmittal approver did not clear cases in the batch. Role-pair exclusions (admin cannot also review, etc.) are enforced on role assignment.

## Sidecar and embedded
Intake is `POST /api/intake` with an API key (`intake:write` only). The IES pushes or a scheduled adapter posts extracts; QC never writes back to the IES. Embedded mode serves the same SPA under the host's path and delegates login to its IdP via OIDC/SAML.
