# jawn_vita_efile_diy — TY2025 local filing verification

**Run date:** November 20, 2026. **Result:** Federal correction and resubmission worked after a separately retrieved acknowledgement was recorded. An immediate rejection did not persist, and Maryland electronic filing could not complete.

## Revision and isolation

- Product: `Nash0984/jawnarch`, `artifacts/jawn-vita-efile-diy`, revision `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`, as pinned in [the portfolio crosswalk](PORTFOLIO-COVERAGE.md). Restored 412 selected source and dependency files from the saved Git-object manifest, checked both Git blob hashes and SHA-256 digests, and rechecked the digests after the runs. No pinned application files were modified.
- Used the product's production server entry point and migration runner against a disposable PostgreSQL 16 cluster and the restricted product runtime role. Test users had real server-created sessions. Staff signed in via the password and WebAuthn challenge routes with synthetic passkeys. The isolated database supplied the synthetic identities, preparer assignment and reviewer certification.
- Test processes had a clean environment and a network namespace with only loopback up and no external route. Each submission went over HTTPS to a local fixture with an explicitly trusted throwaway certificate. No IRS or Maryland filing endpoint, existing database, shared credential, or customer data was used. The local acknowledgement IDs were fabricated for this test; this was not an IRS assurance test or a Maryland acceptance test.

## Calculation assertions

Both fixtures used a single taxpayer under 65 with no dependents or credits, wages as the sole income, and full-year Baltimore City residency. One fixture had only a federal filing record; the other had a linked Maryland record seeded from the calculation response because the mounted calculation route persisted only the federal record. The preparer corrected wages from **$45,000 to $46,000**. Money columns below are in dollars, not application storage cents.

| TY2025 assertion | Original | Corrected | Evidence |
| --- | ---: | ---: | --- |
| Federal adjusted gross income | $45,000 | $46,000 | Calculated and persisted after each preparation. |
| Federal standard deduction; taxable income | $15,750; $29,250 | $15,750; $30,250 | Matched the [2025 Form 1040 instructions](https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf), line 12e. |
| Federal tax before credits | $3,271.50 | $3,391.50 | **Mismatch.** The pinned engine applied brackets directly. The official single-filer Tax Table entries for these amounts are **$3,275** and **$3,395**. |
| Maryland taxable net income | $38,450 | $39,450 | Matched the $3,350 single standard deduction and $3,200 personal exemption in the [2025 Resident Instruction Booklet](https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/instructions/2025/resident-booklet.pdf), Instructions 10 and 16. |
| Maryland state tax | $1,775 | $1,823 | Matched the booklet's state tax table rows. |
| Baltimore City local tax, before form rounding | $1,230.40 | $1,262.40 | Matched the engine's 3.20% calculation under Instruction 19. |

The executable year-specific records included `federal.income_tax.standard_deduction.2025` and `maryland.income_tax.resident_worksheets.2025`, both effective January 1 through December 31, 2025. The engine returned the TY2025 Maryland state-table and local-rate citations. The [IRS Publication 1345](https://www.irs.gov/pub/irs-pdf/p1345.pdf) distinction matters here: a rejected return is not filed, and the $1,000 income correction exceeds its $50 threshold for retransmitting without new signatures or authorization.

## Filing assertions and observations

| Scenario | Observed result |
| --- | --- |
| Role separation and signature | The preparer calculated and attested; the taxpayer consented for TY2025 and signed; the certified reviewer reviewed and submitted. The preparer could neither review nor submit. The reviewer could not correct. Submit requests before approvals sent no bytes. The stored taxpayer signature hash matched the exact federal XML sent over TLS, for both the original and corrected filings. |
| Immediate federal rejection | The local HTTPS fixture received the Form 1040 XML and returned HTTP 200 with a `Rejected` acknowledgement and fixture rule code `FIXTURE-WAGES`. The submit route returned HTTP 422 with `classification: rejected`, but the next status request and PostgreSQL showed `ready`, no attempt, and no submission ID or reject code. The correction route returned HTTP 500; uploading the acknowledgement returned HTTP 409 `ACKNOWLEDGEMENT_NOT_EXPECTED`. The external send cannot be rolled back: `efile.routes.ts` returns 422, `compliance/audit.ts` marks the audited request for rollback, and `platform/tenantContext.ts` rolls back the recorded outcome. This leaves the return looking eligible to send again. |
| Separately retrieved federal rejection | In a separate scenario, the local fixture received the initial POST and returned HTTP 503. The app returned 202 and persisted a `transmitted` return with a `transient_error` attempt. The harness retrieved the rejected acknowledgement via HTTPS from the same local fixture and submitted the exact XML as the reviewer. The rejection, code, reason and acknowledgement ID persisted, a second upload was idempotent, and the retry route returned HTTP 422 `NOT_RETRYABLE`. The preparer was denied acknowledgement upload. This test did not recover the original immediate-rejection record. |
| Federal correction and resubmission | The preparer created a new draft linked to the original, edited wages and recalculated. The draft could not send without fresh attestation, consent, signature and independent review. The changed signed XML went to the fixture once, and its synthetic `Accepted` acknowledgement produced a persisted `accepted` status. The original stayed rejected and another submit of the accepted correction was refused without a second send. This worked in both the federal-only and Maryland-linked scenarios. The correction row was flagged `isAmended`, but the outgoing document was a Form 1040, not Form 1040-X. |
| Maryland record and Form 502 | The paired fixture generated a printable TY2025 Form 502 in the authenticated PDF export, before and after the wage change. The linked Maryland record did not carry over to the correction and had to be independently seeded in the isolated database. The attestation path passed an incomplete Maryland result into the Form 502 XML generator (`federalAGI` absent; `toFixed` on `undefined`) and persisted no state filing XML. The fixture saw federal XML only. Neither federal acknowledgement changed state status or timestamps; both state records stayed `draft`, and there were zero state transmission rows. No mounted Maryland submission, acknowledgement, or resubmission path was found in the pinned product. |
| Federal payload conformance | The local fixture accepted the bytes for lifecycle testing only. The federal XML serialized AGI as `4500000` and `4600000` from the cents-based calculation, and its generated `SUB…` identifier differed from the format required by the product's MeF acknowledgement parser. The fixture used a separate, parser-shaped ID; the tested acceptance does not prove submission-ID correlation or payload conformance with IRS requirements. |

## Validation

- **53 saved tests passed**: `tests/integration/filingLifecycle.postgres.test.ts`, `tests/integration/taxCalculations.test.ts`, and `tests/e2e/efileFailureFlow.test.ts`. The saved PostgreSQL test uses a transient HTTP 503 TLS fixture, the saved rejection suite substitutes the database and network, and some saved calculation tests validate fixture shape rather than calculating tax.
- **Three additional PostgreSQL/TLS scenarios passed their observation checks**: immediate rejection rollback, separately recorded federal rejection followed by correction and local acceptance, and that same federal flow with a Maryland record. These checks assert the observed failures as well as successes; a passing harness does not make the filing paths compliant.

**Baseline filing-path score: 1 of 3 passed.** The separate federal acknowledgement path completed locally; immediate federal rejection persistence and Maryland electronic filing did not pass. No VITA or QC application behavior was changed during that baseline run.

## Federal fix and review evidence — November 21, 2026

The implementation is in **`Nash0984/jawnarch`, `artifacts/jawn-vita-efile-diy`**. The QC Platform diff is not the implementation; QC supervisory review and SNAP-QCS changes are separate and are not evidence for this task.

- [Full federal code comparison](https://github.com/Nash0984/jawnarch/compare/a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89...71ae774574cf05fbaaa0b8b442d4f8a5d3343c2a) · [unified diff](https://github.com/Nash0984/jawnarch/compare/a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89...71ae774574cf05fbaaa0b8b442d4f8a5d3343c2a.diff).
- [Merged calculation, XML and tracking changes](https://github.com/Nash0984/jawnarch/pull/59) · [whole-return verification and final XML changes](https://github.com/Nash0984/jawnarch/pull/60).
- The path-limited `git diff --binary --full-index <base> <head> -- artifacts/jawn-vita-efile-diy` contains 19 changed files. Its checked patch has SHA-256 `160ccd566dbbadf7e0f592226712c34495da8167686e0df1cd77d2c10289f751` and is available in this workspace at `generated-artifacts/task77/jawn_vita_efile_diy-ty2025-filing.patch`. It is review evidence only, not part of the QC runtime or tracked source.

### Reproduce in the product checkout

Check out the comparison's head in `jawnarch`. Before isolating the network, install the locked product dependencies, PostgreSQL server/CLI, OpenSSL, libxml2 (`xmllint`), and iproute2. Extract the authorized TY2025 MeF schema outside Git. Point `VITA_TY2025_MEF_SCHEMA_DIR` at the version directory containing `Common` and `IndividualIncomeTax`. Run from `artifacts/jawn-vita-efile-diy`:

```sh
unshare -Unc --keep-caps bash -c '
  ip link set lo up &&
  env -i PATH="$PATH" HOME="$HOME" \
    VITA_TY2025_MEF_SCHEMA_DIR="$VITA_TY2025_MEF_SCHEMA_DIR" \
    ./node_modules/.bin/vitest run \
      tests/integration/filingLifecycle.postgres.test.ts \
      tests/integration/form1040-mef-amounts.test.ts \
      tests/integration/efile.test.ts \
      tests/integration/taxCalculations.test.ts \
      tests/e2e/efileFailureFlow.test.ts \
      tests/integration/apiContract.test.ts
'
```

Export `VITA_TY2025_MEF_SCHEMA_DIR` before running that command. All **185** selected tests passed with v5.7; the **10** tax and XML tests also passed with v5.4. Server TypeScript and `git diff --check` passed.

| Check | Expected and observed |
| --- | --- |
| Ordinary single-filer Form 1040 line 16 | $29,250 taxable income → $3,275; $30,250 → $3,395. These are the IRS Tax Table values, not a direct calculation at bracket boundaries. |
| Cents and complete XML | $45,000.49 → `45000`; two 25-cent components of the same line → `1`; a −$1.50 adjustment → `-2`. The IRS amount schema rejects cents represented as a decimal. A completed synthetic wages-only XML document validates with explicitly supplied synthetic IRS header fields. |
| Submission ID | 20 characters: 6-digit originator EFIN, 4-digit processing year, 3-digit ordinal day and 7 lowercase alphanumerics. Includes a leap year's last day, rollover into the next year, and invalid-format cases. PostgreSQL already holds the ID and attempt when the local HTTPS fixture receives the signed document. |
| Acknowledgement | Matching acceptance/rejection persists after restart. An acknowledgement with a different ID leaves the return unsettled and does not trigger a retry; the later matching acknowledgement settles it without a second send. The accepted/rejected XML fixtures pass `efileAttachments.xsd`. |

Authority: [TY2025 Form 1040 Instructions](https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf) line 16, rounding instructions and Tax Table; [Publication 4164](https://www.irs.gov/pub/irs-pdf/p4164.pdf) §§1.5.6, 5.2, 5.5 and Exhibit 2; archived TY2025 v5.4 and v5.7 `Return1040.xsd`, `IRS1040.xsd`, and `efileAttachments.xsd`; TY2025 v3.0 test business rule F1040-066-09 for payments arithmetic. The [IRS release table](https://www.irs.gov/tax-professionals/tax-year-2025-modernized-e-file-schema-and-business-rules-for-individual-tax-returns-and-extensions) distinguishes the checked ATS packages from listed production v5.3. These offline results do not certify the production release, all supported schedules, or actual filing acceptance.

## Immediate federal rejection and `qc_platform` comparison — November 21, 2026

See the [versioned branch preservation record](../../docs/task-history/jawnarch-qc-platform-branch-preservation.md)
for the split between code already on `jawnarch/main`, open whole-return XML
work, and the locally tested regression proposed in [jawnarch PR #61](https://github.com/Nash0984/jawnarch/pull/61).

**`jawn_vita_efile_diy` on [`jawnarch` main at `3bb97bc`](https://github.com/Nash0984/jawnarch/commit/3bb97bcc09e0cc1014a6b912cb6f72a445073c2d).** The live filing code in that checkout already commits the reservation and submission ID before the external call and records the matching acknowledgement in a separate tenant transaction. An HTTP 422 on the audited submission request cannot undo those writes. The rejection uses the IRS acknowledgement status and matching submission identity, not the HTTP 200 returned by the bridge.

An expanded `tests/integration/filingLifecycle.postgres.test.ts` in the isolated `jawnarch` checkout exercised the real application, PostgreSQL, staff passkey sign-in and a loopback-only TLS bridge. After a synthetic HTTP 200 `Rejected` acknowledgement, the status API and database showed the same rejection code, submission ID and single attempt after restart. The second submit and the retry both failed without sending any bytes. A preparer created a separate linked draft, corrected wages, and recalculated. The taxpayer consented and signed again, the draft could not send before independent review, and the reviewed correction went out once with a new submission ID and a signature matching its exact XML. The synthetic acceptance did not change the original rejection. Six selected test files passed: **183 tests passed**, including all four PostgreSQL/TLS scenarios; two optional checks against the official IRS schema were skipped because the schema files were not present. Server TypeScript and `git diff --check` passed. The reviewer page still offers “Queue again” for a rejected return; the server refuses that action. This was identified in source, not checked in a signed-in browser.

**`qc_platform` at `50457d2`.** Its mounted `/api/transmittals` routes and migrated `transmittals` table implement SNAP-QCS file drafting, approval, and staff confirmation of an external send. That confirmation changes the case state and writes audit evidence; it neither uploads the file nor checks for an agency acknowledgement. A fresh, locally migrated database had no tax filing or acknowledgement tables, and a signed-in director could list transmittals but received 404 on tax-filing status, submit, acknowledgement, and correction paths. Three focused SNAP-QCS workflow tests passed. Tax documents and IRS income records in this checkout are benefit-case evidence, not tax filing records.

**What an equivalent capability would take.** If `qc_platform` needs the same protection for its own submissions, it can independently implement the pattern using its existing agency access checks, review gates, audit chain and PostgreSQL: reserve an immutable submission identity and attempt before sending, record a matching acknowledgement separately, block duplicates, and handle correction without rewriting the original decision. For SNAP-QCS, that requires an authoritative acknowledgement source or a distinct staff-recorded receipt, not a tax adapter and not a reinterpretation of “record sent.” If `qc_platform` instead needs a tax workflow, retain filing, signatures, raw acknowledgements and tax data in the filing product by default; expose a permitted status and correction handoff only if the products have an authorized data-sharing arrangement. Direct filing from `qc_platform` would be a separate product capability with submission infrastructure and the applicable agency onboarding, security, tax-year formats and assurance testing. Federal, state and local adapters can share lifecycle controls, but each authority’s acknowledgements and correction rules need independent proof. This check does not assess other sister products’ jurisdiction coverage or establish any agency acceptance. [IRS Publication 1345](https://www.irs.gov/pub/irs-pdf/p1345.pdf) distinguishes an accepted return from a transmission; [Publication 4164](https://www.irs.gov/pub/irs-pdf/p4164.pdf) describes the federal MeF transmission and acknowledgement exchange.
