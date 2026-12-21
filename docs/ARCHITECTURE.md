---
description: "How the qc-platform server, web app and database fit together, who may decide what, and how the policy manual works."
---

# Architecture

qc-platform is one codebase. Each agency gets its own settings, its own database and its own sign-in provider.

## Parts

| Part     | Folder                 | What it uses                                                                                                                                                                                     |
| -------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Server   | `server/`              | Fastify 5 and TypeScript. Route schemas use zod. `npm run api:spec` turns them into `openapi.json`.                                                                                              |
| Web app  | `portal/`              | React 19, Vite, Tailwind 4 and the U.S. Web Design System (USWDS). `npm run build` writes it to `public/`. Git does not track `public/`. See [Design tokens](DESIGN_TOKENS.md).                  |
| Database | `server/db/schema.sql` | Postgres 18. The embedded copy (PGlite) runs when `DATABASE_URL` is empty. See [Database](DATABASE.md).                                                                                          |
| Settings | `settings/`            | `settings/policy/base.json` is the shared starting policy. Each folder in `settings/agencies/` holds one agency's `deployment.json` and `policy.json`. `settings/rules/` holds the rule records. |

## Server modules

| Module                         | What it does                                                                                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/config.ts`             | Reads an agency's settings with a zod schema. At start it checks the rules in the next section and refuses to boot when one fails.                                                                            |
| `server/auth/`                 | Password hashing (PBKDF2-HMAC-SHA-512), one-time codes (TOTP), WebAuthn, OpenID Connect (OIDC), SAML, SCIM, break-glass access, sessions and API keys.                                                        |
| `server/policy/permissions.ts` | One place that answers "may this person do this to this case". It covers permissions, case reading scope, human decision gates, step-up sign-in and separation of duties.                                     |
| `server/domain/`               | The business logic. Examples: the FNS-380 worksheet (`calc.ts`), findings, case stages, deadlines, disputes, corrective actions, letters, the extra check list and the policy chat.                           |
| `server/rules/`                | The rules engine. It loads dated rule records, picks the rule in force for a date and jurisdiction, and evaluates it. See [Rule file layout](rules-layout.md).                                                |
| `server/iee/`                  | Read-only loads of eligibility-system extracts.                                                                                                                                                               |
| `server/manual/`               | Splits policy documents into manual pages.                                                                                                                                                                    |
| `server/audit/chain.ts`        | The audit log. Each row holds the hash of the row before it: SHA-256, or HMAC-SHA-256 when `QCP_AUDIT_KEY` is set. A database trigger blocks update and delete. `GET /api/audit/verify` recomputes the chain. |
| `server/export/snapqcs.ts`     | Builds the SNAP-QCS upload file. The file layout is not verified. See [Technical north star](NORTH_STAR_TECHNICAL.md).                                                                                        |
| `server/outbound.ts`           | Refuses any call to a host that is not on the agency's `outboundHosts` list.                                                                                                                                  |

## Rules the server checks at start

`validateInvariants` in `server/config.ts` stops the server when any of these fail:

- Every human gate has `systemMayDecide` set to false.
- Every human gate names a role that exists and is a human role.
- A service role holds only `intake:` permissions.
- A read-only role holds only read permissions.
- A role that waits until after transmission holds no case permission except `case:read:transmitted`.
- Every role named in `roleExclusions` exists.
- A production deployment does not use `auth.localSignIn` set to `demo`.
- A production deployment reaches its identity provider over https.
- When supervisory review is on, gate HG-3 exists.

## Case life cycle

Each agency names its stages in its settings. The engine knows seven fixed points and checks that the agency lists them in order. The names below are the defaults in `settings/policy/base.json`.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Assigned
    Assigned --> FieldInvestigation: Field investigation
    FieldInvestigation --> Determination
    Determination --> ReportingOfReviewFindings: Reporting of review findings
    ReportingOfReviewFindings --> SupervisoryReview: Supervisory review
    SupervisoryReview --> Cleared
    Cleared --> Transmitted
    Transmitted --> [*]
```

At intake the server sets the case due date. It adds the days from the rule `qc.disposition_days` to the end of the sample month (115 days under 7 CFR 275.21(b)(2)). The rule is in `settings/rules/snap-qc-procedure.json`. The server checks gate permissions on every move between stages and writes each move to the audit log.

## Human decision gates

A gate names who may decide, whether a recent multi-factor sign-in is needed (step-up) and whether the person must give a written reason. `settings/policy/base.json` lists the gates. This table groups them.

| Gates         | Decision                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------- |
| HG-1 to HG-6  | Findings, model suggestions, supervisory review, intake exceptions, transmittal and disputes.              |
| HG-7          | A change to a rule value, source or verified status.                                                       |
| HG-8 and HG-9 | A change to what a role may do. The director approves. The security manager concurs.                       |
| HG-10         | The extra check list settings.                                                                             |
| HG-11         | An eligibility-system field mapping.                                                                       |
| HG-12         | The help contacts and help topics each role sees.                                                          |
| HG-13         | A sign-in reset after a lost passkey or security key. The security manager decides.                        |
| HG-14         | A privileged role given by hand, or turning back on an account that has one. The security manager decides. |

Every gate needs a person signed in with multi-factor sign-in. The system can suggest, but it cannot decide. `Policy.canDecide` in `server/policy/permissions.ts` enforces this. An API key cannot decide either.

## Separation of duties

`settings/policy/base.json` lists eight rules, SOD-1 to SOD-8.

- SOD-1: a supervisor cannot clear a case they reviewed.
- SOD-2: someone other than the original reviewer makes an amendment during supervisory review, and the amendment is recorded.
- SOD-3: the transmittal approver did not clear any case in the batch.
- SOD-4 to SOD-7: the person who proposes a change cannot decide it. The changes are a rule value, the extra check settings, an eligibility-system mapping and the help contacts.
- SOD-8: a supervisor cannot reopen a case they reviewed.

Role pairs in `roleExclusions` are checked when you assign roles. For example, an agency administrator cannot also hold a reviewer role.

## Intake from the eligibility system

The platform reads from the eligibility system. It never writes back.

- `POST /api/intake` takes one case. `POST /api/intake/batch` takes a batch. Both need a key with the `intake:write` permission.
- A review number must be six digits. It is unique within an agency, so a second copy of the same case is refused.
- When the agency turns on `sampling.requireSampleList`, a case needs a sample list for its month and type.
- `sampling.undersampleLimitPct` (default 5, from 0 to 50) is how far, in percent, the sample list may fall behind the plan's share for the months so far. Past it, the plan read says how many cases to add before the fiscal year ends (7 CFR 275.11(c)(2)).
- `server/iee/` loads extract files on a schedule, under a field mapping that a director approves (gate HG-11).

Not built: serving the web app under a host system's path. Sign-in through the host's identity provider works today through OIDC and SAML.

## Policy manual

The manual serves any policy document. No document type is written into the code.

1. A split profile says how to cut a kind of document into pages. The profile is stored in the database and edited on the admin screen. The modes are `heading`, `xml`, `size` and `whole`.
2. Loading a document stores a book (one edition of a manual), its pages and its passages. See `server/manual/pages.ts` and `server/domain/manual.ts`.
3. A new edition of the same manual marks the older book `superseded`. The older pages stay, so you can compare editions and old cases keep the text they were read against.
4. A page lists the rule records whose citations name its section. Rules that name no page appear at the end.
5. Search ranks passages by keyword (BM25). The policy chat adds manual passages to what it retrieves and cites the section (`server/domain/policy_chat/service.ts`).
6. A flag ("unclear or wrong") and an edition change share one table, `manual_flags`. A director decides each under gate HG-7. The person who raised it cannot decide it.
7. Staff can link a section to a test or a screen built from it.

Pages are stored when the document loads. A changed profile does not re-cut a loaded book. Load a new edition to apply it.

Not built: embeddings. The vector index in `server/domain/policy_chat/retrieval.ts` is a placeholder with no caller.

## Extra check list

The extra check list has 18 routes in `server/routes/second_look.ts` and two screens, `portal/pages/second_look_list.tsx` and `portal/pages/second_look_case_panel.tsx`. It only suggests. It never decides. See [Extra check list design](SECOND_LOOK_DESIGN.md) for how it works and what is not built.
