# Review: authority/ package (excluding axiomData/ and citationData/)

Scope and method: code logic only, file contents treated as data, nothing executed from the archive.
Root: `/tmp/claude-0/-home-claude/0230acaf-3745-514b-a3ef-d68e6f6fe28e/scratchpad/zips/authority/authority/` (called `A/` below).
Line numbers are from `cat -n` of the files as extracted.

## Read ledger

- 23 files exist outside axiomData/ and citationData/. All 23 were read.
- Exception to "every line": in `sources/seedZ3FormalRules.ts` lines 2640-4362 and in `sources/seedAllStatePrograms.ts` lines 420-1300 I viewed lines truncated or condensed (long `description` strings cut at 330 chars; the repetitive program rows condensed). Every `z3Logic`, `id`, `programCode` and `statutoryCitation` line was seen in full. The SEBT block (1304-1665) was re-read in full for enrollment text.
- `sources/snap/` and `sources/decision-automation/` are EMPTY directories in this archive (0 files each; `ls -la` shows only `.` and `..`). Question 5 therefore cannot be answered from those folders. SNAP logic is found in `seedProgramParameters.ts` and `seedZ3FormalRules.ts` instead (section 5).
- Missing dependencies referenced but absent (so behavior there is unknown): `engine/policy/policyAsOf`, `engine/policy/racGoverningSources`, `../lifecycle/lifecycle`, `@workspace/domain-contracts`, `engine/policy/governedRules/*`, `../seeds/seedFederalPrograms`, `../data/benefitProgramDescriptions`, `../data/generated/program-descriptions*.json`, migrations 0019/0034/20260722120002/20260724180001, the z3 solver service, `derivedAssertions.ts`.

---

## 1. Runtime source of truth for eligibility parameters

### Table and columns
- Table: `program_parameters` (schema `jawn_iee`; read as `jawn_iee.program_parameters`, `A/referenceReview.ts:207-210`).
- Columns are inferred from the TS-to-DB field map in `A/referenceCandidateCorpus.ts:247-271`: `program_code, parameter_key, jurisdiction_code, jurisdiction_layer, unit, value_cents, value_percent, value_text, agi_basis, statutory_citation, source_publication, authority_id, source_digest, source_url, source_retrieved_at, source_quote, reviewed_by, reviewed_at, status, approved_by_user_id, approved_at, effective_date, expires_at`.
- Also present on rows: `id`, `tenant_id` (`A/referenceConflictReview.ts` tests 553-581; `referenceReview.test.ts:466-467`).
- Business key used by the review tooling: `[upper(program_code), parameter_key, lower(jurisdiction_code)|null, effective_date]` (`referenceConflictReview.ts:326-340`; same in `referenceCandidateCorpus.ts:278-283`). Tenant is deliberately NOT in the key ("source has no tenant assignment", 333-334).
- The TS corpus (`CANONICAL_PROGRAM_PARAMETERS`, `programParameters.ts:112-129`, 16 arrays from `sources/seedProgramParameters.ts`) is a "TypeScript-level source of truth for anti-drift testing" (`seedProgramParameters.ts:1-10`). It states the same values "are inserted into program_parameters by migration 20260722120002" (not in archive).
- Other benefit table: `benefit_programs` (`benefitProgramReferences.ts:1-6`).

### Who writes it
- `programParameters.ts:4-6` says only "the lifecycle parameter reconciler" may write `program_parameters`.
- No such reconciler exists in this archive. `referenceReconciliation.ts:715-726` throws `REFERENCE_PUBLISHER_UNRESOLVED` for `benefit-programs` and `program-parameters` ("no lifecycle publisher is registered"; "was not written").
- Net: the only demonstrated write path is a historical migration. The TS corpus has no live path into the DB here.

### Period / effective-date versioning
- Yes, schema-level: each row has `effective_date` and optional `expires_at`, and multiple versions per key are expected. Example: `TAX_CTC.ctc_amount_per_child_cents` has a 2018-01-01 row (200000) and a 2026-01-01 row (220000) (`seedProgramParameters.ts:454-463` and `497-507`).
- `programParameters.temporal.test.ts` tests validation only, not lookup. It covers: provenance pass-through (10-43), and rejection of missing / malformed / future / reversed dates (60-96), plus unit and digest checks (98-121).
- Validation (`programParameters.ts:158-190`):
  - uses `validateEffectiveDateRange(effectiveDate, expiresAt)` and `currentPolicyAsOf('UTC').asOfDate` from `engine/policy/policyAsOf` (absent);
  - rejects `effectiveDate > today` (181-183).
- Lookup by date: NO lookup function exists in this archive. The code that picks the row where `effective_date <= asOf < expires_at` is outside the package (presumably `policyAsOf` consumers). I cannot confirm tie-break or overlap handling.
- Nothing here enforces non-overlap. Duplicate detection (161-170) is exact-key including `effectiveDate`. The 2018 CTC rows have no `expiresAt` and the 2026 row also has none, so two open-ended rows overlap from 2026-01-01.

### Release gate (validator) behavior
- `validateProgramParameters` requires: citation + publication; effective date; exactly one of `valueCents/valuePercent/valueText` (193-203); unit/value match (204-213); and for `status==='approved'` the full provenance set: `authorityId`, `https://` `sourceUrl`, `sha256:<64hex>` digest, quote, retrieved/reviewed/approved timestamps and `approvedByUserId` (214-230).
- Today the canonical corpus fails this validator for every row. `canonicalizeParameter` copies `authorityId ?? null` (99), and no seed row carries evidence. The test asserts this (`programParameters.temporal.test.ts:18-24`).
- Same pattern for programs: `benefitProgramReferences.test.ts:7-9` asserts `validateBenefitProgramReferences().valid === false`.

---

## 2. Rules-as-Code (`rac_rules`) source registry

### What it imports
- `rulesAsCodeSourceRegistry.ts:14-71`: explicit named imports of every axiomData `*.rules.ts` module (all 49 files are imported), plus governed sources from `engine/policy/governedRules/` (`liheap-ccdf-index`, `state-energy-index`, `nslpRules`, `section8Rules`, `wicRules`, `ga-wa-co-nj-de-ma-nc-tn-az-index`). 56 `source()` families (`grep` count 56; test asserts 56 at `rulesAsCodeSourceRegistry.test.ts:86`).
- No filesystem scan, no generator execution (header 10-12). It does not import `seedZ3FormalRules.ts`.
- `ieeTaxAuthorityBoundary.test.ts:6-15` only greps the registry file text for `vita.rules|VITA_RAC_RULES|state-tax-credits|taxCalculation|...`.

### What it does
- `normalizeRecord` (535-602): lowercases `jurisdictionCode`/`programCode` (539-544); family defaults (`us`, `cross_enrollment`, `NSLP`, `SECTION_8`, `WIC`) apply only when the record lacks them; missing both throws. Requires six string fields (551-565). Requires non-empty `z3Logic` unless `ruleType==='manual_review_required'` (570-578). Dates normalized to `YYYY-MM-DD` (524-533); invalid date throws.
- `sourceKey = sourceId:id`; `sourceDigest = sha256(stable JSON of record+normalized codes)` (505-522, 579-599).
- Exports `RULES_AS_CODE_SOURCE_RECORDS` and `summarizeRulesAsCodeSources` (families, dated/undated counts, by-source/jurisdiction/program, and `duplicateOriginalIds`, 609-645).
- It is read-only candidate data. Nothing in the archive turns these records into `rac_rule_drafts`.

### What "approved" means (RAC)
The registry has no notion of "approved". Approval lives in the publisher, `referenceReconciliation.ts`:
1. A row in `rac_rule_drafts` with `status = 'approved_pending_reconciliation'` (486-497).
2. Latest row in `rac_rule_reviews` for the draft (`ORDER BY created_at DESC, id DESC LIMIT 1`, 515-522) must have `decision = 'approve'`, `reason` >= 10 chars, non-empty `reviewer_id` (332-337, 405-415).
3. `review.draft_snapshot_digest` must equal `snapshotDigest(draftSnapshotPayload(draft))` (416-426), otherwise `RULE_APPROVAL_EVIDENCE_STALE`. `reviewedAt >= submittedAt` (427-434).
4. Draft provenance: owner `^jawn_[a-z0-9_]+$`; domain regex; `ruleScopeSchema`/`ruleRepresentationSchema`; version >= 1; `source_identity`, `https://source_locator`, `authority_id`, `sha256` digest, citation, 40-64 hex `formalization_revision`; governing sources via `validateGoverningSources`; replay evidence object with fixture id/digest/locator(https)/solver config id/approvedBy/approvedAt and `expectedOutcomes` in {SAT, UNSAT, UNKNOWN} (252-331).
5. Valid date range, object `applicability` and `payload`, array `dependencies` with no self or duplicate refs (339-403).
6. Dependencies must be in the same locked batch or already `approved` in `rac_rules` (541-577).
7. Insert into `rac_rules` with `status='approved'`, `approved_by=reviewer_id`, `approved_at=review.created_at` (634-673), then flip the draft to `approved` (678-690). Whole thing in one transaction with `FOR UPDATE` (486-497, 596-607, 696-758). Idempotent if an identical projection exists; any difference throws `RULE_PROJECTION_CONFLICT` (617-632).
- Entry point is `publishApprovedRulesAsCode` (739-758); the generic `reconcileReferenceDomains` never writes and always throws (704-732).

### How Z3 is published
- For `representation==='z3'` the content is `draft.payload.z3Logic` and it must be a string (354-366). It is stored as `rac_rules.content = { z3Logic: <string> }` (591-594, 655). ('zen' is also accepted by the publisher via `payload.zenGraph`, but the registry type is `RuleRepresentation = 'z3'` only, `rulesAsCodeSourceRegistry.ts:75`.)
- No SMT parsing, no solver run, no fixture replay, no digest recomputation happens at publication. Replay evidence is checked for shape only (313-331). `fixtureDigest` and `formalizationRevision` are format-checked, never verified against anything.

### Linkage gap
`RulesAsCodeSourceRecord.sourceDigest` is a hash of the TS payload. The publisher's `draft.source_digest` is a regex-checked `sha256:` string with no comparison to registry records. Nothing in this archive ties a published rule back to its registry record.

---

## 3. Z3 formal rules vs program_parameters

- `sources/seedZ3FormalRules.ts:1-8` says it is "typed source payloads only", does not write `formal_rules`/`rac_rules`, "its historical filename does not make it a runnable seed", and "Z3 runtime evaluation reads approved, active Z3 records from `jawn_iee.rac_rules`".
- `formal_rules` is retired: `reconcileReferenceDomains` throws `REFERENCE_DOMAIN_RETIRED` (`referenceReconciliation.ts:709-714`). The registry test forbids seed files inserting into `formal_rules` (`rulesAsCodeSourceRegistry.test.ts:15-34`).
- Conclusion: Z3 is a runtime authority once published to `rac_rules`; the TS file is source only, not a seed that feeds the DB directly. `FORMAL_ELIGIBILITY_RULES` (`formalEligibilityRules.ts:245-261`) is a legacy projection of the TS arrays with `authorityId/Status = null` for all rows, so `validateFormalEligibilityRules` can never pass (292-293).
- Relationship to `program_parameters`: none in code. `programParameters.ts:4` says "Parameters remain separate from formal eligibility rules". Z3 predicates embed literals that duplicate parameter rows:
  - SNAP gross 130 (`seedZ3FormalRules.ts:180-191`) vs `gross_income_limit_pct=130` (`seedProgramParameters.ts:119-127`).
  - SNAP net 100 (192-203) vs `net_income_limit_pct=100`.
  - WIC 185, LIHEAP 150, CCDF 85, Lifeline 135, CHIP 200, Section 8 50, plus tax thresholds (`seedZ3FormalRules.ts` 633-680, 895-1060).
  - No link, import, or reconciliation test in this archive. (`seedProgramParameters.ts:7-9` references `hardcodedPolicyConstants.test.ts`, which is not included.)
- One comment claims a single source of truth that does not exist: `fr_phl_homestead_exemption_amount` (3718): "program_parameters(PHL_HOMESTEAD, exemption_amount_cents) must match". There is no such row in `seedProgramParameters.ts`, and `exemption_amount_cents` is not in `PARAMETER_UNITS` (`programParameters.ts:52-82`), so `canonicalizeParameter` would throw if it were added.

---

## 4. Reference reconciliation and conflict review

### Reconciliation (`referenceReconciliation.ts`)
- `ReferenceDomain` values: `benefit-programs`, `program-parameters`, `rules-as-code`, `formal-eligibility-rules` (44-51). Manifest ownership of tables is cross-checked (98-118).
- Behavior:
  - `formal-eligibility-rules`: retired error.
  - `benefit-programs`, `program-parameters`: `REFERENCE_PUBLISHER_UNRESOLVED`, no write.
  - `rules-as-code` via the generic path: `RULES_AS_CODE_PUBLISHER_REQUIRED`, no write.
  - Only `publishApprovedRulesAsCode` writes (RAC).
  - `rejectDirectReferenceWrite` always throws `REFERENCE_WRITE_REQUIRES_RECONCILIATION` (34-42).
- RAC state machine visible here: draft `approved_pending_reconciliation` -> `approved`; review decision `approve`; `rac_rules.status='approved'`. Earlier draft states (draft/submitted/rejected) are not in the archive.

### Conflict review (`referenceReview.ts`, `referenceConflictReview.ts`, `referenceCandidateCorpus.ts`)
- Purely read-only comparison; "not an approval or a data-change instruction" (render text, `referenceConflictReview.ts:468`). No state machine; per-candidate outcome is one of `absent | same-values | different-values | multiple-possible-matches` (270, 389-396).
- Runtime sequence (`referenceReview.ts:192-239`): `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY`; `SET LOCAL ROLE jawn_iee_reference_reviewer`; verify identity + RLS + exact policy; `SELECT * FROM jawn_iee.<table>`; COMMIT; any error -> ROLLBACK.
- Access assertions (`assertReviewAccess`, 46-103): `current_user` must be `jawn_iee_reference_reviewer`, `session_user` must be `jawn_iee_reference_review_operator`, reviewer not BYPASSRLS; `ENABLE` and `FORCE` RLS on both tables; exactly one reviewer-scoped policy named `jawn_iee_reference_reviewer_read`, SELECT, permissive, one role, USING normalized to `current_database()='jawn_iee' and current_setting('app.product_id',true)='jawn_iee'`, no WITH CHECK (43-44, 80-101).
- Roles: operator (LOGIN, NOINHERIT) -> reviewer (NOLOGIN) via `GRANT ... WITH INHERIT FALSE, SET TRUE` (`databaseAuthority.ts:112`, contract 35-49).
- Candidate sources (`referenceCandidateCorpus.ts:311-317`): benefit-programs = `JURISDICTION_PROGRAMS` (233 rows) + `LEGACY_FEDERAL_PROGRAM_CANDIDATES` (12), total 245 (test `referenceCandidateCorpus.test.ts:337`); program-parameters = `CANONICAL_PROGRAM_PARAMETERS`. Every candidate carries blockers (missing tenant scope; missing approved authority/provenance; unverified description corpus).
- Description corpus integrity check (`loadProgramDescriptionCorpus`, 70-168) compares SHA-256 of bytes to a manifest. The test asserts the hash does NOT match the manifest today (`referenceCandidateCorpus.test.ts:363`, `370-371`) while counts match (318). So the known-broken integrity state is enshrined in tests.
- Roles table (from `DATABASE_AUTHORITY_ROLES`, `databaseAuthority.ts:3-20`):
  - LOGIN: `jawn_iee_app, jawn_iee_key_registrar, jawn_reference_writer, jawn_iee_fixture, jawn_iee_retention_planner, jawn_iee_retention_disposer, jawn_iee_embedding_writer, jawn_iee_reference_review_operator`.
  - NOLOGIN: `jawn_lifecycle_authority` (BYPASSRLS, owns SECURITY DEFINER functions, 40-42), `jawn_lifecycle_invoker`, `jawn_iee_policy_ref`, `jawn_iee_reference_reviewer`.
  - `jawn_iee_app` is granted `jawn_lifecycle_invoker` and `jawn_iee_policy_ref` (132-133).
  - `authority_appointments` product roles (migration 0019 test): jawn_iee has `program_admin`, `platform_admin`; jawn_qc has `qc_reviewer`; generic `admin`/`administrator`/`super_admin` forbidden (`authorityAppointmentRoles.migration.test.ts:270-283`, regex-on-SQL only).

---

## 5. SNAP-specific logic

`sources/snap/` and `sources/decision-automation/` are empty. SNAP content that is present:

Parameters (`seedProgramParameters.ts`):
- ABAWD hours 20 / 80 / 240 stored as `valueText` with unit `hours` (53-83; units `programParameters.ts:53-55`). Effective 2018-02-07, no age ceiling, exemptions or waiver parameters.
- Variance thresholds: `income_variance_threshold_cents=5000`, `fns_variance_threshold_cents=5800`, both effective 2023-10-01, no expiry (90-110).
- Gross 130% and net 100% limits, effective 1977-09-29 (116-139).
- `max_allotment_1person=29800`, effective 2025-10-01, `expiresAt 2026-09-30` (145-157).

Z3 axioms (`seedZ3FormalRules.ts`): gross 130% FPL (180-191); net 100% (192-203); ABAWD `abawdCountableMonths <= 3` (`fr_fed_abawd_3month_limit`, 306-325); ABAWD compound exemption and area-waiver chaining as implications; expedited service (`<$150` income AND `<=$100` liquid resources); student exclusion `not studentEnrolled`; SSI non-pass-through exclusion; IEVS `discrepancyPct > 1000 AND discrepancyCents > 10000`; document recency (30-day income, 90-day utility), ID expiry, `verifiedHours >= 80`; H.R.1 items (cost sharing, work verification, SUA internet exclusion); state rows for UT/IN (130%), VA/CA/DC/MI/MD (200% BBCE), NM (165%), PA (160%).
- Hardcoded `ABAWD_MAX_AGE = 64` constant (34-35), used only in a description string (1438).

Logic observations specific to SNAP:
- Gross-income axiom is unconditional (190) although its description says categorically eligible households are exempt (184-186). The PA block (4252-4272) explicitly recognizes that an unconditional assertion "would produce false denials" under BBCE and omits the resource axiom for that reason; the same reasoning applies to the federal gross test.
- Implication-form axioms (`=> A B`) with free consequent variables are satisfiable by choosing B true; whether they ever constrain depends on the gateway pinning consequents (solver not in archive).
- State/administrative predicates (`stateAdminCostShareBps <= 7500`, 361; `statePaymentErrorRateBps <= 600`, 385) are modeled as pass/fail eligibility asserts. If evaluated per-household, a state over 600 bps would fail every household.
- Program-code namespace split: federal uses `SNAP`; state rows use `MD_SNAP`, `PA_SNAP`, `ut_snap` (3109) etc. The registry lowercases (`snap` vs `pa_snap`). Per the file's own comment (120-125) the runtime can fall back to the US rule when no jurisdiction-scoped rule matches, so a PA `snap` request may resolve to the 130% federal rule rather than PA 160% BBCE.

---

## 6. Every DB table / DB object name referenced

Tables (schema `jawn_iee`):
- `program_parameters` - `programParameters.ts`, `referenceReview.ts:17,209`, `referenceReconciliation.ts:49`, `seedProgramParameters.ts:6`
- `benefit_programs` - `benefitProgramReferences.ts:5`, `referenceReview.ts:17`, `referenceReconciliation.ts:45`
- `formal_rules` (retired) - `referenceReconciliation.ts:48`, `formalEligibilityRules.ts:5`, registry test regexes 33
- `rac_rule_drafts`, `rac_rule_reviews`, `rac_rules` - `referenceReconciliation.ts:50, 486-577, 596-673, 678`
- `authority_appointments` - constraint `authority_appointments_role_check`, migration 0019 test
- `sebt_program_limits` - comment only, `seedAllStatePrograms.ts:1307`
- `solver_runs` - comment only, `seedZ3FormalRules.ts` 4084
- Mentioned in comments only: `seedWicStateIncomeLimits.ts` (WIC state income limits seed), `server/config/smiThresholds.ts`, `shared/config/jurisdictionEitcTables`, `shared/citations/citationResolver`.

Catalogs read: `pg_roles`, `pg_auth_members`, `pg_class`, `pg_namespace`, `pg_policy` (`databaseAuthority.ts`, `referenceReview.ts`).
Schema/DB names: schema `jawn_iee`; database `jawn_iee`; GUC `app.product_id`.
Migrations referenced (not provided): `0019_authority_appointment_product_roles.sql`, `0034_reference_reviewer_read_access.sql`, `20260722120002` (parameter inserts), `20260724180001_section8_nslp_formal_rules.sql`.
RLS policies referenced by name: `tenant_isolation`, `jawn_iee_program_parameters_read`, `policy_reference_read`, `jawn_iee_reference_reviewer_read` (databaseAuthority.test.ts:123-125, 140).

---

## 7. Defects, fail-open paths, inconsistencies

Severity: H = could change a determination or bypass a control; M = governance/integrity gap; L = hygiene.

### H
1. **Empty Z3 can be published.** The registry permits empty `z3Logic` for `manual_review_required` (`rulesAsCodeSourceRegistry.ts:570-578`) and the publisher only checks `typeof content === 'string'` (`referenceReconciliation.ts:358-366`), so `''` passes and becomes an approved rule with `content.z3Logic = ''`. How the solver treats an empty assertion list (vacuous SAT) is outside the archive but is a plausible fail-open.
2. **No segregation of duties in the publisher.** `created_by` and `reviewer_id` are never compared (`referenceReconciliation.ts:229-444`; `created_by` only used at insert, 674). Self-approval is possible unless enforced by DB constraints or elsewhere (unknown).
3. **Medicaid work-requirement axioms are internally broken.** `fr_fed_medicaid_work_req_4001` (249-275) asserts `(=> medicaidWorkRequirementEnabled (>= hours 80))` with no reference to `medicaidWorkRequirementExempt`; the exemption axiom (279-296) only derives the exempt flag. Exempt people fail the hours rule when enabled. Its `z3Smt` enrichment (1795) drops the enable flag and asserts `>= 80` unconditionally, diverging from `z3Logic` (271). The citation includes "CMS CMCS Informational Bulletin Jan 2027" (273), a document that cannot exist as of 2026-10-06.
4. **Gross-income SNAP axiom is unconditional** despite its own description of categorical exemptions (see 5). Combined with the program-code namespace split and US fallback comment, can mis-deny households that BBCE (state rows) would pass.
5. **Silent privilege stripping in provisioning SQL.** `databaseAuthoritySql` emits `ALTER ROLE ... NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION` for every role (`databaseAuthority.ts:108`), which silently removes excessive attributes, while the comment at 99-101 and the helper at 166 say they "must never be reconciled automatically". The fatal check (`findExcessiveDatabaseAuthorityRoles`) is not invoked inside the SQL builder; it relies on the caller running it first.
6. **Expired and missing successor parameters (as of 2026-10-06).** `max_allotment_1person` expired 2026-09-30 (seed 152) with no FY2027 row; PA income tax rate expired 2025-12-31 (313), Philadelphia wage tax rows expired 2025-06-30 (325, 337), ACA Medicaid floor expired 2025-12-31 (355). A date-based lookup returns nothing for these; consumer behavior (error vs default) is unknown. The FNS QC variance threshold (`fns_variance_threshold_cents`, 5800) is a single non-expiring 2023-10-01 row for a value I recall being re-indexed annually (verify).
7. **Hard-coded year-specific values in Z3 with no versioning.** SSI FBR "FY2025" literals 96700 / 145000 (`fr_fed_ssi_individual_fbr_fy2025`, 762-790) are stale for a Jan 2026+ determination date; PHL senior tax freeze `$33,500 ... reflects the FY2025 threshold` (3460); EITC TY2025 caps. Replacement requires a new `rac_rules` version, and nothing here ties rule versions to parameter rows.

### M
8. **Legal-citation / statutory inconsistencies inside `seedZ3FormalRules.ts` (internal; external accuracy from memory, verify).**
   - P.L. 119-21 `§ 10104` is used for two different SNAP provisions: enhanced work-hour verification (21, 367-387) and SUA internet exclusion (391-435), plus a comment "CORRECTION" that the other section number was wrong (408, 426).
   - `§ 10103` described as state admin cost share "eff. Oct. 1, 2026 ... capped at 75%" (354-363), while the header says phased "60% FY2026, 75% FY2027" (73-75).
   - ABAWD verification cites `P.L. 119-21 § 2001 (OBBBA § 3101)` (1445, 2074) vs `§ 10102` elsewhere.
   - Medicaid work requirement cited as `§ 4001` (259-296). From memory the enacted Medicaid community-engagement section is § 71119 and `§ 4001` is the House bill number; the enacted SNAP error-rate provision relates to benefit cost share (starting FY2028), not "enhanced work-hour verification". Verify against the enrolled text.
   - EITC max credit cites Rev. Proc. 2024-61 §3.10 (980-992, 2269) while the rest of the EITC axioms cite 2024-40 §3.12.
   - File header comment says Michigan EITC is "6% of federal EITC" (2461) but the axiom body says 30% (2703).
   - `fr_md_ohep_60smi_md_program` cites "PA DHS LIHEAP State Plan CY2025" (3818), a copy-paste error; the PA block repeats the PA plan name correctly (4334).
   - From memory, Pennsylvania had no state EITC through TY2024 and Virginia's EITC is refundable (20%); the PA 15% non-refundable rows (2658-2700) and VA 15% non-refundable rows may be wrong. Verify.
9. **AOTC axiom mismatch.** `fr_fed_aotc_income_phaseout` asserts `annualMAGI <= 9000000` (1315) = the single-filer end ($90,000) although its description covers MFJ $160k-$180k (1308-1311); the sibling `fr_tax_aoc_magi_ceiling` uses 18,000,000 (MFJ). MFJ filers between $90k-$180k are excluded by the first rule.
10. **SSI comparison inconsistency.** `fr_fed_ssi_countable_income` uses `<` (`federalBenefitRate`) while the FY2025 literal rules use `<=` (762-790).
11. **Source duplication / drift between seedZ3FormalRules.ts and axiomData.** 153 ids in `seedZ3FormalRules.ts`; 111 also exist in axiomData; 42 exist only in the legacy file (state SNAP/Medicaid/LIHEAP rows such as `fr_ca_snap_gross_income_200fpl`, `fr_va_snap_gross_income_200fpl`, `fr_state_*_tax_eitc_*`, and `ss_pl_119_21_hr1`) and so have no source in the registry unless provided by `governedRules/*` (not provided). Within axiomData, 5 IDs appear in more than one file (`fr_md_medassist_magi_138fpl`, `fr_pa_medicaid_magi_138fpl`, `fr_pa_snap_gross_income_160fpl`, `fr_pa_tanf_income_185fpl`, `fr_pa_tanf_lifetime_limit`). The registry keys by `sourceId:id` so both survive; the summary exposes them (644) but nothing fails on them.
12. **`racCoverageReport.ts` can never fail.** `status = summary.records > 0 ? 'ready' : 'incomplete'` (`racCoverageReport.ts:340`), `reasons: []` hard-coded (347). Duplicate IDs, undated records (all `StateAxiom` rows have no date, `formalEligibilityRules.ts:235-237`) and missing exports do not change exit code.
13. **Undated source rules cannot be published as-is.** The publisher requires `effective_date` (339-346); `formalEligibilityRules.jurisdictionRule` and many registry records have `effectiveDate = null`. The registry test only asserts that the high-gap candidates are undated (46). Dates must be supplied by a human at drafting time.
14. **RAC date rules differ from parameter rules.** RAC publisher accepts `expiration == effective` (`expirationDate < effectiveDate` only, 341); parameter validator says expiry "must be after effective date" (test `programParameters.temporal.test.ts:84`). Parameters reject future `effectiveDate` (181-183) while RAC rules are authored with future dates (2026-10-01, 2027-01-01, `seedZ3FormalRules.ts:244-296, 346-390`) - scheduled changes can be expressed in rules but not in parameters.
15. **Dependency check is incomplete.** Only self/duplicate dependency is rejected (392-399). Mutual cycles among pending drafts pass; dependencies are not checked for date overlap/expiry; `rulesAsCodeIdentity` ignores effective dates so a dependency's validity window is never compared.
16. **Review report leaks cross-tenant rows.** `SELECT *` then `observedRows: result.rows` is embedded in the report and rendered as JSON (`referenceReview.ts:209-231`, `referenceConflictReview.ts:479-481`). The RLS policy is product-wide (database name + GUC), not tenant-scoped.
17. **Benefit-program comparison skips absent authority fields.** For benefits, `reference_authority_id` / `reference_status` are added to the compared values only when non-null (`referenceCandidateCorpus.ts:190-191`), so a candidate with no authority metadata can report `same-values` against a DB row that has authority set. For parameters nulls are compared. Inconsistent.
18. **Tests assert broken state.** `benefitProgramReferences.test.ts:7-9` (valid === false), `programParameters.temporal.test.ts:18-24` (corpus invalid), `referenceCandidateCorpus.test.ts:363` (hash mismatch is the expected state). There is no release gate that currently passes on this data.
19. **Parameter model weaknesses.** `status: 'approved'` is a literal type on every seed row (`seedProgramParameters.ts:32`) so the corpus self-asserts approval with no evidence (canonicalize copies it, `programParameters.ts:100`). Numeric ABAWD hours stored as text (57-81). `cents_per_1k_dollars` has no unit/value cross-check (204-213). The `missingUnits` counter is dead code because `canonicalizeParameter` throws first (87-92, 175-178). `jurisdictionCode` casing mixed (`'PA'`, `'PHL'`, `null` vs `'us'` in rules).
20. **Program code mismatch.** `SECTION8` in parameters (`seedProgramParameters.ts:226`) vs `SECTION_8` default in the registry (458); `TAX_PA40` (parameters) vs `TAX_EITC`/`TAX_CTC` (rules).
21. **Possible effective-date error for CTC.** Seed has the $2,200 amount effective 2026-01-01 (503) and the Z3 axiom says "$2,000 per qualifying child (TY2025)" (`seedZ3FormalRules.ts:1004`). From memory P.L. 119-21 §70104 applies to taxable years beginning after 2024; verify. The seed header also labels the block "TY2025 amounts" (449).
22. **Tax authority leaks into the IEE package.** `formalEligibilityRules.ts:164-174` imports `STATE_TAX_CREDIT_AXIOMS` and federal tax axioms (EITC/CTC/AOC/LLC/Saver's), and `seedZ3FormalRules.ts` imports `shared/config/jurisdictionEitcTables`. The boundary test (`ieeTaxAuthorityBoundary.test.ts:6-15`) only greps `rulesAsCodeSourceRegistry.ts` text. `ieeVitaImportBoundary.test.ts:21-48` allowlists 26 legacy consumers that still import VITA calculators.
23. **Provisioning requires PostgreSQL 16+.** `GRANT ... WITH INHERIT FALSE, SET TRUE` and the preflight on `auth_members.inherit_option/set_option` (`databaseAuthority.ts:65-92, 112`) are PG16 features; older versions error. `verifyDatabaseAuthority` checks role attributes only, not membership (179-193).
24. **Embedding writer memberships wiped each run.** `databaseAuthority.ts:113-130` revokes every membership of `jawn_iee_embedding_writer`, including legitimate ones, without preflight.

### L
25. Tautology test: `assert.ok(Object.keys(...).length >= 0)` (`rulesAsCodeSourceRegistry.test.ts:154`).
26. Test comments in `seedAllStatePrograms.ts` say SEBT portals for NY (`https://www.ny.gov/`) and MT (`https://opi.mt.gov/`) are generic home pages (1502, 1567); every `JURISDICTION_PROGRAMS` row has no `effectiveDate`, `authorityId`, or `authorityStatus`, and only 5 SEBT rows carry a citation. PA/MD/DC core programs (SNAP/TANF/Medicaid/LIHEAP) are absent from `JURISDICTION_PROGRAMS` (rows exist only for states plus PR and SEBT).
27. `fr_fed_doc_income_30d` cites `7 CFR 273.2(f)(1)(iii)` and `fr_fed_doc_id_not_expired` cites `(f)(1)(i)`; these look mismatched to the verification categories (from memory; verify). A 30-day pay-stub age is not a federal SNAP rule I know of.
28. `fr_fed_snap_work_verification_hr1` and `state_cost_sharing` are administrative parameters expressed as household eligibility axioms (see 5).
29. `formalEligibilityRules.ts` drops `z3Smt` and `metadata` when projecting `FederalAxiom` (`federalRule`, 199-219), including the SEBT `benefitStructure` metadata that the source comment says the cross-enrollment runtime consumes (`seedZ3FormalRules.ts:1160-1190`); `void AXIOM_ENRICHMENTS` (163) keeps the enrichment table in the module graph without using it. No publisher consumes `z3Smt`; it diverges from `z3Logic` for at least one rule (item 3).

## Suggested follow-ups
- Obtain `engine/policy/policyAsOf`, the solver service, `lifecycle/lifecycle.ts`, `racGoverningSources`, and migrations 20260722120002, 0034 to confirm date lookup, solver handling of empty/implication rules, and who writes `program_parameters`.
- Diff `seedZ3FormalRules.ts` vs axiomData for the 111 shared IDs (z3Logic equality) - not done here.
