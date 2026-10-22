# Architecture

**Server** (`server/`): Fastify + TypeScript. **UI** (`portal/`): React, Vite, Tailwind and USWDS; `npm run build` writes it to `public/`, which is not committed. **DB**: PGlite (embedded Postgres) or Postgres, schema in `server/db/schema.sql`.

| Module              | Role                                                                                                                                                                                                                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`         | zod schema for the agency config plus invariants checked at boot (e.g. every human gate has `systemMayDecide=false`, no role holds incompatible pairs, every permission referenced exists)                                                                                                |
| `auth/`             | passwords (PBKDF2-HMAC-SHA-512; local sign-in limited by auth.localSignIn), TOTP, recovery codes, WebAuthn, OIDC, SAML, sessions, API keys                                                                                                                                                |
| `policy/engine.ts`  | one place that answers "may this principal do X to this case": permissions, office scope, post-transmission-only roles, separation of duties, step-up, human-only gates                                                                                                                   |
| `domain/`           | Handbook code tables, FNS-380 computation lines 1-34, finding validation, extra check list (rebuild in progress: slices 1 to 5 exist as services only, no routes or screens; see SECOND_LOOK_DESIGN.md), `CaseService` (intake, assign, stage advance, clearance, transmittal, analytics) |
| `audit/chain.ts`    | append-only SHA-256 hash chain; a DB trigger blocks update/delete; `/api/audit/verify` recomputes the chain                                                                                                                                                                               |
| `export/snapqcs.ts` | builds a SNAP-QCS variable-length upload from the public schema (layout unverified)                                                                                                                                                                                                       |

## Case life cycle (configurable)

Assigned -> Field work -> Determination -> File assembly -> Supervisory review -> Cleared -> Transmitted. Each stage has a gate checklist the server enforces. The 115-day clock runs from the end of the sample month.

## Human decision gates

HG-1 findings, HG-2 model suggestions, HG-3 supervisory review, HG-4 intake exceptions, HG-5 transmittal approval, HG-6 disputes. Each names who may decide, whether recent MFA is needed, whether a written reason is needed. The system can suggest (extra check list) but `systemMayDecide` is forced false and a service account cannot decide anything.

## Separation of duties

SOD-1 supervisor cannot clear a case they reviewed. SOD-2 amender differs from reviewer, amendments logged. SOD-3 transmittal approver did not clear cases in the batch. Role-pair exclusions (admin cannot also review, etc.) are enforced on role assignment.

## Sidecar and embedded

Intake is `POST /api/intake` with an API key (`intake:write` only). The IES pushes or a scheduled adapter posts extracts; QC never writes back to the IES. Embedded mode serves the same SPA under the host's path and delegates login to its IdP via OIDC/SAML.

## Policy manual

Spec rows X-19.1 to X-19.4. The manual serves every kind of policy document, with no document type in the code.

- A split profile, kept in the database and edited on the admin screen, says how a kind of document is cut into pages: by heading pattern, XML element, size, or whole.
- Loading a document stores a book (one edition of a manual family), its pages and its passages (`server/manual/pages.ts`, `server/domain/manual.ts`). An earlier edition stays, marked superseded, so editions can be compared and old cases keep the text they were read against.
- A page lists the rule records whose citations name its section. Rules that name no page are listed at the end.
- Retrieval is keyword (BM25) over passages, the same ranking policy chat uses. Policy chat adds manual passages to what it retrieves and cites the section (`server/domain/policy_chat/service.ts`). The vector-index port stays the place for embeddings.
- Flags and edition changes share one table and one approval list, decided under gate HG-7 by someone other than the person who raised it.
- Pages are stored at load time, not cut on every read. A changed profile does not re-cut a loaded book: load a new edition to apply it. Staff-written pages were rejected because they drift from the source text.
- Open: embeddings; links from rules to the screens and tests built from them; caseworker-mode chat that records worker-confirmed facts in the case record.
