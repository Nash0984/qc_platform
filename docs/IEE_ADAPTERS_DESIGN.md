# Eligibility-system (IEE) adapters: design (DRAFT for Graham's review)

Status, 2026-10-19 (code check): built and tested are the extract store, mappings with the HG-11 approval gate (a mapping change takes effect only after the QC director approves it with a second sign-in check, and never the person who proposed it), the four connector kinds, scheduled loads and the API routes (`server/iee/`, `server/routes/iee.ts`, `test/iee*.ts`). Not built: a real SSH File Transfer Protocol (SFTP) client, the hand-worked golden set, screens, a link from each QC case to its extract (X-4.2), and a test that SSN and federal tax fields never load (X-4.3). It answers requirement rows X-4.1 to X-4.4 (eligibility-system data intake) and supplies the case facts the extra check list, the QC review and the back-test all need. Rows: X-4.1 (load case data by file transfer or interface, mapped per agency, with a reject report), X-4.2 (keep the raw extract, mapping version and load time so the worker's view can be reproduced), X-4.3 (load only the fields the agency allows; federal tax information goes only into a separate FedRAMP-authorized database, which is not built, so no federal tax information loads today; see `docs/DATABASE.md`), X-4.4 (daily scheduled and on-request loads). Related: X-3 and X-16 (error prediction, model lifecycle), DB-3 and DB-4 (sample sizes, error rates).

## Why this exists

The historical case data for a State is not ours and not available to us. It lives in that State's integrated eligibility system (the IEE). Decision, Graham, 2026-10-13:

1. Build read-only adapters, an example IEE schema, and make the platform's own engine able to do all quality-control work on any IEE it is configured for.
2. The engine's role is **independent recompute**: from the raw facts the IEE holds, the platform recomputes eligibility and benefit with its own rules-as-code configured per State. It never re-runs the IEE's logic and never writes back to the IEE.
3. The example IEE is **a composite of several States**.
4. Look in the Replit/JAWN material for real layouts, and do not invent any. Where no layout has been seen, say so in the field's provenance.

## Principles (each is tested, not just stated)

1. **Read-only.** No adapter has a write path. A test asserts the adapter interface has no method that sends data to the IEE, and that the transport layer never issues a non-read request.
2. **Independent recompute.** The IEE's own determination and benefit amount are loaded as data to compare against ("what the agency certified"). They are never inputs to the recompute.
3. **No guessing.** A value the adapter cannot map is `unavailable` with a reason. It is never defaulted (no 0, false, today's date, or 'US'), never inferred from another field, and never returned as a plausible result. Errors are raised or recorded as rejects; they are never returned as eligibility results, benefit amounts or empty successes.
4. **Integer cents** for money, with the unit in the field name. Dates are parsed to a calendar date or rejected; the raw string is kept beside it.
5. **Per-field provenance.** Every canonical field carries one of three labels: **S** seen in a real reference layout (file named), **J** seen only in JAWN's own schema (so a checklist, not a State layout), **R** required by our engine with no layout seen.
6. **Per-State parameters live in one place**, each with a primary citation, effective and expiry dates, an approver, a source digest and a verification status (verified, unverified, contested). Resolution is as of an explicit date, never the current date.
7. **Data minimisation.** No names, no SSN (not even last four), no date of birth. Federal tax information is accepted, because the income match under 7 CFR 272.8 requires IRS unearned income; it is held in its own labeled fields with IRS Publication 1075 safeguards (decided 2026-10-16, `docs/DATABASE.md`). A pseudonymous case key and member sequence numbers only. Fields on the State's deny list are dropped at read time and the reject report says a field was dropped by policy.
8. **Everything audited, nothing silent.** Every load, every mapping change and every external call writes an audit entry, in the same transaction as the change where one exists; a failed audit write fails the load. Secrets and keys are redacted from audit details.
9. **Synthetic data stays out of live paths.** The example IEE and its generator live in `test/` and `tools/`; no live code imports them, and a static scan proves it (the same approach as the sampling firewall).
10. **The IEE data never selects the federal QC sample.** The sample frame comes from its own path (7 CFR 275.11). The canonical store may feed a frame as data, but the screen and the adapters have no path into sample selection.

## Architecture

```
 IEE (State-owned)                    qc-platform
 -----------------   read-only   ------------------------------------------------------------
 file drop / SFTP    ---------->  Connector   (transport: manual upload, file path, SFTP, HTTP, read replica;
 report export                                  timeout, circuit breaker, fail-closed config, audit per call)
 interface / API                   |
 read replica                      v
                                  Reader      (delimited, fixed-width, JSON; encoding and size checks; row digest)
                                   |
                                   v
                                  Mapper      (declarative, versioned per State: field map, code tables,
                                              units, dates; unmapped = unavailable; code/description check)
                                   |            \
                                   v             -> Reject report (row, field, reason; dropped-by-policy fields)
                                  Canonical   (zod, versioned, integer cents, per-field provenance)
                                   |
                                   v
                                  Extract store  (append-only: digest, mapping version, load time, counts,
                                   |              allowed-field raw copy) -> reproduces the worker's view (X-4.2)
                                   v
                                  case_for_recompute -> calc Inputs + EligibilityBlock (recompute)
                                              -> CertFacts (extra check list)
                                              -> agency-certified figures (to compare against the recompute)
```

### Connector

- Interface: `IeeConnector { id; version(); describe(); fetch(request): AsyncIterable<RawChunk> }` with no write methods. A registry maps a State's configured connector id to an implementation. `versionMeta` (id, version, capabilities, last verified date) is part of every extract record.
- Hardening taken from the Replit adapter layer: a fail-closed `requireConfig` (a missing host, path, credential reference or State code stops the load; nothing is assumed); an `AbortController` timeout on every call; a circuit breaker that opens after repeated failure and says so in the load result; one audit entry per external call with keys redacted.
- Not taken: stubs that return plausible data on failure (the Replit adapters do this, for example the SWICA and DES ONE skeletons). A connector with nothing configured fails with `iee_not_configured`.
- Connector kinds, built in this order: (1) **uploaded file** (a person uploads an extract; this is how X-4.1 is demonstrated and how a State without an interface starts); (2) **server path / drop folder**; (3) **SFTP pull**; (4) **HTTP/JSON pull**; (5) **read-replica SQL** (deferred; needs a State to name the schema). Kinds 3 to 5 are interface-only until a State's real transport is known; they ship with a conformance test double, not with invented endpoints.

### Reader

Delimited (CSV and pipe), fixed-width (column spec from the mapping), and JSON lines. Checks: declared encoding, maximum size and row count, a header row that matches the mapping, a trailer count if the State's file carries one, duplicate keys, and truncated final rows. Each row gets a digest. A file with a bad header, wrong column count or failed trailer is refused whole, with a reason; it is not partly loaded.

### Mapper

Declarative JSON per State, versioned and published through the same approval path as other governed configuration (see Governance). It holds: source column or JSON path, target canonical field, type, unit (dollars to cents, monthly versus weekly or biweekly with the conversion rule named), date format, code tables (IEE code to canonical value, with the description the IEE sends), and a `required` flag. Rules:

- A code with no table entry is `unavailable(unmapped_code)`. It is not coerced.
- If both a code and its description are sent and they disagree with the table, the row is rejected (`code_description_mismatch`). The Maryland/Delaware-style EE layouts send both for case status, case mode, ABAWD status, exemption reason and work program, so this check is real.
- Frequency conversion is explicit and per State (the IEE may send weekly, biweekly, semimonthly or monthly amounts). The conversion factor is a governed value with a citation, not a constant in code.
- Amounts that are negative, non-numeric, or have more than two decimals are rejected for money fields. The `monthly_income` and `household_income` columns seen in the reference schema state no unit; the mapper refuses to guess and requires the unit in the mapping.

### Canonical model (v1)

One record per extract row set, assembled into a case. Money is `*Cents`, an integer. Every field is optional at read time and is marked `unavailable` with a reason when missing; the engine decides what it needs.

Provenance key: **S** = seen in a real reference layout; **J** = seen in JAWN's own schema only; **R** = required by our engine, no layout seen.

**Case** (one per certification case)

| Canonical field                                        | Meaning                                                             | Prov.                    | Where seen                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------ | -------------------------------------------- |
| `caseKey`                                              | Pseudonymous case key (keyed hash of the IEE case number)           | S (source `case_number`) | `ee_synthetic_cases`                         |
| `sourceCaseNumberDigest`                               | Digest of the IEE case number, so the IEE can be asked about it     | R                        |                                              |
| `headOfHouseholdMemberSeq`                             | Which member is head of household                                   | S                        | `hoh_individual_id`, `hoh_indicator`         |
| `caseStatus` (code, description)                       | Case status                                                         | S                        | `case_status_code`, `case_status`            |
| `caseMode` (code, description)                         | Case mode                                                           | S                        | `case_mode_code`, `case_mode`                |
| `effectiveBegin`, `effectiveEnd`                       | Period the row is effective                                         | S                        | `effective_begin_date`, `effective_end_date` |
| `office` (local agency code, district office)          | Where the case is administered                                      | S                        | `ldss_code`, `district_office`               |
| `householdSize`                                        | Certified household size                                            | S                        | `household_size`                             |
| `agencyMonthlyIncomeCents`                             | Income the agency recorded (unit must be mapped)                    | S (unit unknown)         | `monthly_income`                             |
| `agencyMonthlyExpensesCents`                           | Expenses the agency recorded                                        | S (unit unknown)         | `monthly_expenses`                           |
| `program`                                              | SNAP (others later)                                                 | J                        | `cases.program`                              |
| `certificationPeriod` (start, end, months)             | Certification period                                                | J                        | cases effective/expiration dates             |
| `certifiedUnder` (BBCE, expedited, regular)            | Basis of eligibility                                                | J, R                     |                                              |
| `expedited`, `monthsSinceCert`                         | For screen features                                                 | R                        |                                              |
| `agencyAllotmentCents`, `agencyUncappedAllotmentCents` | What the agency certified (to compare, never to feed the recompute) | R                        |                                              |
| `agencyDeterminationDate`, `agencyAction`              | When and what the agency decided                                    | J, R                     |                                              |

**Member** (one per household member)

| Field                                                                                                                                                                                                                                   | Meaning                                       | Prov.                      | Where seen                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | -------------------------- | -------------------------------- |
| `memberSeq`                                                                                                                                                                                                                             | Sequence within the case (no name, no SSN)    | S (source `individual_id`) | `ee_synthetic_abawd`             |
| `relationship`                                                                                                                                                                                                                          | Relationship to head                          | J                          | `household_members.relationship` |
| `ageBand` or `dobYearMonth` (derived at load, original not kept)                                                                                                                                                                        | Needed for elderly, child and ABAWD age tests | R                          | DOB itself is not loaded         |
| `isDisabled`, `isStudent`, `isDependent`                                                                                                                                                                                                |                                               | J                          | `household_members`              |
| `citizenshipClass`, `immigrationClass`                                                                                                                                                                                                  | Coarse classes only                           | J                          |                                  |
| `employmentStatus`, `incomeType`, `incomeFrequency`                                                                                                                                                                                     |                                               | J                          |                                  |
| `incomeAmountCents`                                                                                                                                                                                                                     | Per source, see Income                        | J                          |                                  |
| `abawd`: status (code, description), `isAbawd`, `isExempt`, exemption (code, description, start), `countableMonthsIn36`, `monthsUsed`, `monthsRemaining`, `workHoursPerWeek`, work program (code, status), `sanctioned`, `waiverCounty` | ABAWD time limit state                        | S                          | `ee_synthetic_abawd`             |

**Income sources, deductions, resources** (the part with the weakest evidence)

| Field                                                                                                                                         | Prov.                                                                                    | Note                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Income source rows: member, type (earned, unearned, self-employment), `amountCents`, `frequency`, `verifiedFlag`, begin/end                   | J (`employmentIncome`, `unearnedIncome`, `selfEmploymentIncome` in `household_profiles`) | No State layout seen. The mapper accepts one row per source or aggregate fields; aggregates make the screen's per-source checks `unavailable`. |
| Deductions: `medicalCents`, `dependentCareCents`, `childSupportPaidCents`, `rentOrMortgageCents`, `utilityCents`, `propertyTaxInsuranceCents` | J (`medicalExpenses`, `childcareExpenses`, `rentOrMortgage`, `utilityCosts`)             | calc needs `medical`, `depcare`, `rent`, `util`. Child support paid has no field seen anywhere: R.                                             |
| Utility facts (`heatCool`, `energyAssistance`, `otherUtility`, `phone`, region)                                                               | R                                                                                        | Needed by the State standard-utility check (`uf`).                                                                                             |
| Homeless flag and the choice of actual shelter costs                                                                                          | R                                                                                        | `homeless` coding is an open item; the choice is Handbook 310 s.1157.1.                                                                        |
| Resources: other countable resources, vehicles (value facts)                                                                                  | R                                                                                        | `elig` block.                                                                                                                                  |
| Verification records (type, result, date, source)                                                                                             | J (`verificationRecords`)                                                                | Used for QC comparison (what was verified), not for the recompute.                                                                             |

Anything marked R has **no seen layout**. The example IEE fills it, labelled as invented-for-test. A real State's mapping must supply it or the field is `unavailable` and the dependent checks say so.

### case_for_recompute

Pure functions: `toInputs(case, rulesInForceOn, stateConfig) -> Inputs | Unavailable`, `toEligibilityBlock(...)`, `toCertFacts(...)`, `toAgencyFigures(...)`. They convert the canonical case into the exact shapes `calc()`, `evaluateEligibility()` and `secondLookFeatures()` already take. If a field the engine needs is `unavailable`, the result lists what is missing and which downstream results are therefore `unavailable`; the screen's evidence contract (missing is never low) carries through unchanged.

### Recompute and comparison

For a sampled case the QC reviewer's figures are the comparison, as today. For the whole-file screen and the back-test, the platform recomputes from IEE facts and compares to `agencyAllotmentCents`. A difference is reported as a variance with the rule trace; it is **not** an error finding, because the facts could be wrong (the IEE's income may differ from reality). This is the spec's "engine allotment check" and feeds the transparent checks in the screen.

## Per-State parameters and the resolver

One resolver, modelled on the Replit `terminologyAuthority` pattern: `resolve(state, key, rulesInForceOn) -> available(value, provenance) | unavailable(reason)`.

- A value is returned only if it is approved, in its effective period, not superseded, and unique for that scope. Two candidates, none, or a missing approver or source digest is `unavailable` with the reason named. No inheritance from another State and no fall-through to a default.
- Provenance on every value: primary citation, source URL, source digest, effective date, expiry, approver and time, verification status (verified, unverified, contested).
- Contested values: where the reference files conflict (the Delaware constants disagree across `DE.ts`, `de.rules.ts` and `de.rulesEngine.ts`), the parameter is stored once, marked contested, and the resolver returns it only to callers that accept contested values (the default is not to).
- A **scope-conformance registry** (from the Replit conformal service) lists which State, program, agency and period combinations a feature is accepted for. The screen, the back-test and any recompute check refuse an unlisted scope with `scope_unsupported`.
- A **source-freshness monitor** (from `primarySourceMonitor`) shows for each State's parameters and mapping: healthy, stale, error, pending review, with last sync and next check. It reads our own source records; it does not scrape. A parameter past its expiry is `stale`, and the resolver already refuses it.
- The rule corpus and State layers in `settings/rules` remain the home of policy. The resolver reads them; it does not copy numbers into the adapter layer.

## Extract store and reproducibility (X-4.2)

Append-only tables (in the baseline schema): `iee_sources` (State, connector id and version, mapping id and version), `iee_extracts` (extract id, source, received time, file digest, size, row counts: read, accepted, rejected, dropped-by-policy; status; load duration), `iee_rows_raw` (allowed fields only, per row digest; **never** the disallowed fields), `iee_rejects` (extract, row number, field, reason code, message), `iee_cases` (canonical case, mapping version, extract id, effective period; a new row per reload, never an update). A case view can show "this is the extract and mapping this came from" and re-render the same canonical case from the stored allowed-field copy. A reload with the same file digest is idempotent. A reload with a different digest creates a new extract; earlier ones stay.

Retention: the raw copy follows the State's retention rule from governed configuration (no hard-coded 90 days; the Replit 90-day default is not a source). Deletion is a governed, audited job, not a delete route.

## Governance and permissions

- New permissions, held in the policy file: `iee:read` (see extracts, rejects, canonical cases in scope), `iee:load` (run or schedule a load), `iee:configure` (propose a mapping, connector or State parameter change). A decider is a different person from the proposer (SOD, same pattern as SOD-5 and HG-10), reason of at least 10 characters, step-up authentication, and a stale-approval check (an approval is void if the mapping changed after it was proposed). Suggested roles: `iee:load` to qc_director and system_admin; `iee:read` to qc_supervisor, qc_reviewer (scoped to cases they may read), policy_staff, fns_reviewer; `iee:configure` to system_admin, decided by qc_director. These are proposals for Graham to confirm.
- Publication follows the Replit ontology-lifecycle pattern: an already-approved publication (mapping version, source revision, source digest, operator, approval id, reason) is projected in **one transaction with its audit row**; replacement is forward-only; the same publication twice is idempotent. A mapping in use cannot be edited, only superseded.
- Loads and mapping changes appear in the existing audit chain.
- An emergency switch-off for a connector (stop pulling from a State) uses the same circuit breaker state, set by a person with `iee:configure` and recorded.

## Example IEE: a composite of several States

Purpose: exercise every adapter path with data that is plainly not any State's.

- Name: "Composite State (test)". Its layout is assembled only from layouts actually seen: the case and ABAWD fields in the EE reference schema (provenance S). Everything else is labelled invented-for-test (provenance R) in the mapping and in the generated file header, so nobody mistakes it for a State's real layout.
- Three transport variants of the same data: delimited file, fixed-width file, JSON lines. This proves the mapping layer is independent of format.
- A deterministic, hash-seeded generator (from the Replit caseload twin): the same seed gives the same households. Households are anchored on federal poverty bands and USDA participation shares, with no real person's data. Snapshots are named, stored as test fixtures, and replayable.
- Hand-worked golden cases (a small set, worked on paper from Handbook 310 and the rules, exact to the cent) are separate from generated volume cases. Generated cases test throughput, rejection and idempotence; golden cases test arithmetic.
- It lives under `test/fixtures/iee-composite/` and `tools/`; live code cannot import it.

## Conformance suite and failure injection

One suite every connector, mapping and State configuration must pass:

- Happy path: extract loads, counts match, canonical cases equal the expected figures.
- Rejects: bad header, wrong column count, failed trailer, duplicate key, truncated last row, invalid date, negative money, unknown code, code/description mismatch, unit missing, disallowed field present. Each yields the named reject; none loads partly.
- Policy exclusion: a test extract with SSN, name, date of birth and a federal-tax-information field loads **without** them (X-4.3); the raw store holds none of them (asserted by scanning the stored bytes).
- Reproduction: the stored allowed-field copy re-renders the same canonical case (X-4.2).
- Idempotence and supersession: same digest twice is one extract; a changed file is a second extract.
- Failure injection (from the caseload twin's chaos mode): typed errors thrown **at the connector boundary**, not annotated afterwards: timeout, connection refused, HTTP 5xx, malformed body, partial file, wrong encoding, slow stream. Expected outcome each time: load fails closed with a reason, the circuit breaker behaves, an audit entry exists, and **no** eligibility result or benefit figure is produced from the failed load.
- Read-only: the adapter interface exposes no write; the transport issues no non-read request.
- Independence: the recompute path never reads the agency allotment (checked by a test that changes the agency figure and sees the recompute unchanged).
- Replay: a recorded run's scenarios can be replayed and give identical results.
- Static scans: no live import of fixtures or the generator; no hard-coded State constant outside config; no use of the current date in a resolver.

## Integration with the extra check list and the back-test

- `toCertFacts` replaces the empty `certFacts()` stub in `SecondLookService`; this is slice 4b (case-record plumbing). Screen features that need a field marked `unavailable` stay `unavailable`.
- The screen reads IEE facts as the agency certified them (never the reviewer's findings), consistent with the evidence contract.
- **Back-test (slice 6)**: labels are final QC outcomes, joined to screen predictions; they are never the IEE's own confidence or verification results (the Replit conformal service calibrates on those, which is circular). The split is temporal-first with an evidence cutoff before the as-of date, approved parameters only, minimum class counts, and an empirical-coverage-style monitor. Scope is checked against the scope-conformance registry.
- **Fairness and promotion (slice 7)**: aggregate-only fairness reports; a promotion gate wired into HG-10 (the Replit `adminBurdenReduction` equity-metrics idea is the only part worth keeping: disparity flags by group on aggregates).
- The sampling firewall scan is extended to cover `server/iee/**`: nothing there may import sample selection, and sample selection may not import it.

## What to build in from the reference files (nothing left out)

Disposition for every idea read in the Replit/JAWN files. **Build** = in this increment or a named slice. **Pattern** = adopt the idea, not the code. **Reject** = do not copy, with the reason, and a test where it is an anti-pattern.

| Source                                                                                                       | Idea                                                                                                                                                                             | Disposition                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| adapter.interface.ts, registry.ts                                                                            | Adapter interface, registry, `versionMeta`                                                                                                                                       | **Build** (Connector)                                                                                                                                                      |
| Replit adapter layer                                                                                         | Circuit breaker, fail-closed `requireConfig`, `AbortController` timeout, audit entry per call with key redaction                                                                 | **Build**                                                                                                                                                                  |
| 20 stub adapters, pa.swica, arizonaDESONE                                                                    | Stubs returned on failure; silent defaults                                                                                                                                       | **Reject**; test `iee_not_configured` and no stub data                                                                                                                     |
| pa.swica.adapter.ts                                                                                          | Wage-record shape (jurisdiction, employer name and FEIN, quarter, wages, hours)                                                                                                  | **Pattern**: a possible later wage-match record type; not in v1 (data matches are a spec gap; carry to the data-match item)                                                |
| EE Data Dictionary, ee_synthetic_cases, ee_synthetic_abawd                                                   | Case and ABAWD field set                                                                                                                                                         | **Build** (canonical case and ABAWD, provenance S)                                                                                                                         |
| ee_synthetic_*                                                                                               | Code plus description pairs                                                                                                                                                      | **Build** (mismatch reject)                                                                                                                                                |
| ee_datasets, ee_dataset_files                                                                                | Total, valid, invalid counts; processing status; error text                                                                                                                      | **Build** (extract counts, reject report)                                                                                                                                  |
| ee_clients                                                                                                   | Raw row kept; match method, confidence, review status                                                                                                                            | **Pattern**: raw copy limited to allowed fields; match review is a later case-linking feature                                                                              |
| ee_clients                                                                                                   | Plaintext DOB, SSN last four, client name                                                                                                                                        | **Reject**; excluded by policy, tested                                                                                                                                     |
| ee_synthetic_*                                                                                               | Money without a unit; dates as strings; synthetic beside live                                                                                                                    | **Reject**; unit required, dates parsed, fixtures separate                                                                                                                 |
| cross_enrollment tables                                                                                      | Cross-program opportunity and sharing audit                                                                                                                                      | **Pattern, later**: not QC. Noted for the data-sharing audit idea (who shared which data type with whom, for what purpose) when a data-sharing feature exists              |
| aive__, evaluation__                                                                                         | Golden-case registry; runs with pass counts; results with variance                                                                                                               | **Build** (conformance suite, golden cases)                                                                                                                                |
| aive_evaluations.llm_judgment                                                                                | LLM judgment as a pass criterion; 0.95 tolerance                                                                                                                                 | **Reject**; exact cents, no judge                                                                                                                                          |
| household.schema, householdProfiles                                                                          | Field checklist (members, relationship, income type and frequency, disability, student, citizenship, assets, rent, utilities, medical, childcare, elderly or disabled)           | **Build** (provenance J)                                                                                                                                                   |
| household.schema                                                                                             | Blind indexes, encrypted DOB and SSN                                                                                                                                             | **Pattern**: we do not load these; if a State requires member matching, a keyed blind index of a State-supplied member id is the approach                                  |
| eligibility.schema                                                                                           | cases, determinations, verification records, ABAWD tracking, supervisor alerts, EBT claims                                                                                       | **Pattern** for field checklist (J); EBT theft claims (10-business-day replacement, 24-hour supervisor SLA) noted as an out-of-scope program rule to verify before any use |
| eligibility.schema                                                                                           | Cliff counselling, UX test tables, telemetry                                                                                                                                     | **Reject** (not QC)                                                                                                                                                        |
| CaseLifecycleModel, caseMachine                                                                              | One transition authority; unmapped legacy vocabulary is "unavailable rather than guessed"                                                                                        | **Build** (mapper rule); also a review item for our own stage machine (single authority)                                                                                   |
| caseworkWorkflow                                                                                             | Notice of missed interview must be delivered before denial (7 CFR 273.13)                                                                                                        | **Build later** as a QC review check on IEE data when the field exists (R)                                                                                                 |
| caseworkWorkflow                                                                                             | Rules unconfigured routes to a manual queue, never a guess                                                                                                                       | **Build** (`unavailable`, `scope_unsupported`)                                                                                                                             |
| caseworkWorkflow                                                                                             | Fire-and-forget audit, silent 'US', fake confidence from a boolean                                                                                                               | **Reject**; tested                                                                                                                                                         |
| gatedWorkflow                                                                                                | 8 QC gates (sampling through determination) with CFR 275 citations; fail-closed on engine error; override reason required; sequence enforced; separation of duties; Z3 trace ids | **Pattern**: the gate list is a checklist input to the already-planned workflow rebuild to 11 stages; fail-closed and override-reason rules already match ours             |
| gatedWorkflow                                                                                                | Swallowed populate errors returning empty data; no role check in skip/return                                                                                                     | **Reject**; tested                                                                                                                                                         |
| caseloadTwin.service and schema                                                                              | Snapshot, run and result tables; replay corpus; hash-seeded generation; chaos config                                                                                             | **Build** (example IEE, conformance replay and chaos)                                                                                                                      |
| conformalPrediction                                                                                          | Scope registry; approved parameters with provenance; fail closed; temporal-first split with evidence cutoff; coverage monitor                                                    | **Build** (resolver, scope registry, back-test); label source corrected to QC outcomes                                                                                     |
| terminologyAuthority                                                                                         | `available                                                                                                                                                                       | unavailable(reason)` resolver                                                                                                                                              | **Build** (parameter resolver) |
| program_parameters fields                                                                                    | Approval, authority id, source digest, effective, expiry, superseded                                                                                                             | **Build** (parameter provenance)                                                                                                                                           |
| ontologyLifecycle                                                                                            | Approved publication, one transaction with audit, forward-only, idempotent, operator and approval ids                                                                            | **Build** (mapping and parameter publication)                                                                                                                              |
| primarySourceMonitor                                                                                         | Source freshness status; action transmittals and information memos tracked                                                                                                       | **Build** (freshness monitor over our own sources); **Pattern** (AT/IM tracking is the policy-manual item X-19)                                                            |
| primarySourceMonitor                                                                                         | Rejected transmittal marked "superseded"; errors return false                                                                                                                    | **Reject**; tested                                                                                                                                                         |
| documentStateMachine                                                                                         | Document processing states; confidence threshold routes to review; retention table                                                                                               | **Pattern** (document screening X-5); retention table **Reject** (unverified)                                                                                              |
| adminBurdenReduction                                                                                         | Equity metrics with disparity flags                                                                                                                                              | **Build later** (slice 7, aggregate only)                                                                                                                                  |
| adminBurdenReduction                                                                                         | Re-application rate, churn, median time to determination, step abandonment                                                                                                       | **Pattern, later**: application-side measures, not QC                                                                                                                      |
| adminBurdenReduction                                                                                         | Null to 0 coercion; `[]` on error; hard-coded thresholds                                                                                                                         | **Reject**; tested                                                                                                                                                         |
| communityPartnerCertification                                                                                | Duplicate submission check; batch cap; partner activity types                                                                                                                    | **Pattern, later**: ABAWD work-activity certification is a data-match item                                                                                                 |
| communityPartnerCertification                                                                                | Fail-open fraud score; success with empty list on error; mismatched column names                                                                                                 | **Reject**                                                                                                                                                                 |
| jurisdictionRouting, jurisdictionRulesEngines                                                                | County and office routing; per-State engine classes                                                                                                                              | **Pattern**: office and county routing informs office scope (X-1.4); per-State classes **Reject** (one engine plus data)                                                   |
| de.rulesEngine, DE.ts, de.rules.ts                                                                           | Delaware figures                                                                                                                                                                 | **Reject as sources**; contested parameters recorded as contested; the engine's BBCE net-test, 5% MAGI and current-year issues become test cases against our own engine    |
| mailroom, noticeVault, plainLanguageCompliance, appointment, callCenter.schema, communityResourceSearchTerms | Notices, mail, appointments, call center                                                                                                                                         | **Reject for QC** (appointment cancel-without-ownership is an anti-pattern test)                                                                                           |

## Decisions from Graham (2026-10-13)

- **Recompute scope: every loaded case.** Not flagged-plus-sample. The aim is to predict errors before determination and to catch them after it. Cost on large extracts is accepted; the run must therefore be batched, resumable and idempotent per extract.
- **Amount unit:** each money column in a State's mapping declares dollars or cents; a mapping without it is refused when proposed.

## Build status (2026-10-19)

Built and tested: items 1 to 3 below, the extract store (in the baseline schema), `iee:*` permissions, the composite example mapping and generator, and the screen's `certFacts()` wiring. Also built later the same day: the mapping registry with the HG-11 gate, `parameters.ts` (thin, on the existing rule store), the four connector kinds with test doubles, and the failure-injection suite. Not built: a real SFTP client, the hand-worked golden set and screens. Routes were built later (`server/routes/iee.ts`, tested in `test/iee_routes.test.ts`).

## Build order (this increment)

1. `docs/IEE_ADAPTERS_DESIGN.md` (this file). _Task 201._
2. `server/iee/canonical.ts` (zod, versioned, integer cents, provenance map) and `server/iee/case_for_recompute.ts`, with tests: canonical case to `Inputs`, `EligibilityBlock` and `CertFacts`; unavailable propagation; recompute independent of the agency figure. _Task 202._
3. `server/iee/mapping.ts`, `server/iee/readers.ts` (delimited, fixed-width, JSON lines), `server/iee/rejects.ts`, extract digest, policy field exclusion, with tests. _Task 203._
4. `server/iee/parameters.ts` (resolver and scope registry) and the baseline schema (extract store, append-only). _Task 203 continued._
5. Composite example IEE config, fixtures, deterministic generator under `test/` and `tools/`; conformance suite with failure injection. _Task 204._
6. Verify (tsc, fast suite, headers), update `SECOND_LOOK_DESIGN.md`, `CHANGELOG.md`, `TEST_MAP.md`; extend the sampling firewall scan; commit. _Task 205._

Later, in order: freshness monitor; screens for extracts, rejects and the case "came from this extract" view (screenshots at four widths, per the standing rule); slice 6 back-test; slice 7 fairness and promotion gates.

## Deferred, with the reason

- Real State transports and layouts: none seen; ship interfaces and doubles only.
- Wage and other data matches (SWICA, NDNH and similar): a separate item; the record shape is noted above.
- Member matching across cases (blind indexes): needs a State-supplied member id and a privacy decision.
- Read-replica SQL connector: needs a State to name a schema.
- Sample frame loading from an IEE (7 CFR 275.11): separate path; do not couple to the screen.
- Medicaid and other programs: SNAP first; the canonical model has a `program` field so others can follow.
- Federal tax information: accepted, because 7 CFR 272.8 requires the IRS unearned income match. It is stored in its own labeled tables in a FedRAMP-authorized database with IRS Publication 1075 safeguards (decided 2026-10-16, `docs/DATABASE.md`). That database is not built yet; each agency confirms its safeguards under Document checks before IRS income loads. Still open: whether mode 2 fits IRS Publication 1075. Mode 2 means vendor staff reading production data. See tracker item 50 on the QC Platform Build Status dashboard.

## Open questions for Graham

1. ANSWERED 2026-10-13: `iee:read`, `iee:load` (held by qc_director) and `iee:configure` (system_admin) as proposed. ANSWERED 2026-10-13: the QC director alone approves a mapping change, with step-up, and never the person who proposed it. The publication gate is built (`server/iee/field_mapping_approvals.ts`).
2. Is monthly income in a real State extract ever in dollars? (The reference schema is silent, so the mapping requires the unit; the question is only whether to ship a default unit in the composite example.)
3. ANSWERED 2026-10-13: no single State first; the platform supports every State. Mappings, parameters and the composite example are therefore keyed by State code, and a State with no mapping reads "unavailable", never another State's layout.
4. Retention for the raw allowed-field copy: State-set (my default) or a platform minimum?
5. Should the platform recompute for every case in a file, or only for cases the screen flags and the sampled ones? (Cost and noise versus coverage.)

## Noted for later

Pulled in from earlier design and planning artifacts on 2026-10-16 (spec, Open work tracker, items A6, A27).

- Version contract with the eligibility system for live calls (today `CANONICAL_VERSION` covers file extracts only): a version header, and tests for wrong scope, wrong agency, version mismatch and slow responses.
- The mailroom thresholds seen in the JAWN demo (accept at 0.90, reject below 0.50) stay out of scope for QC.
