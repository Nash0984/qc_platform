# JAWN SNAP rules: governance (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### V-024 Rule-extraction pipeline gating
- **Category:** Validation
- **Priority:** P0
- **Source:** `ruleExtraction.service.ts:211-251`, `838-865`, `997-1049`.
- **Plain English:** An extracted rule is "valid" if its text has balanced parentheses, starts with an allowed operator, and contains an operator token. Valid rules become `pending_review` with confidence 0.85. Invalid ones become `draft` at 0.40. Approval sets `status='approved'`.
- **Specification:**
  - Given an LLM output `Implies(A, B)`. When validated, then `isValid=true`, status `pending_review`, confidence 0.85.
  - Given an output with an unbalanced parenthesis. When validated, then `draft`, 0.40.
- **Parameters:** 0.85 / 0.40 confidence, the operator list.
- **Suspected defect:**
  - Validation is syntax-only (substring match on `-` or `+` passes anything).
  - The confidence figures are constants, not measured.
  - `getRulesByProgram` and `getRulesByDomain` filter on `isValid=true` only, so unapproved `pending_review` rules are returned to consumers.
  - `approveRule` has no author-versus-approver check and no status precondition. By contrast, V-025 requires independence.
- **Confidence:** Medium. SME question: do runtime consumers filter on `status='approved'`?

### V-025 Canonical RAC rule validation
- **Category:** Validation, fail-closed
- **Priority:** P0
- **Source:** `rulesAsCodeCanonical.validation.ts:48-166`.
- **Plain English:** A rule can run only if it passes all of these:
  - Governing sources are valid, and the status is `approved`.
  - Approval evidence (approver and timestamp) is present, with an author different from the approver.
  - Provenance is complete: source identity, authority, citation, locator, `sha256:` digest, and a 40–64 hex revision.
  - The locator is credential-free HTTPS.
  - Replay evidence is complete (fixture ID and digest, solver config, SAT/UNSAT/UNKNOWN outcomes).
  - The date range is valid, and the representation is `zen`.
- **Specification:**
  - Given a row where `approved_by == created_by`. When validated, then error "Rule approval was not independent of its author."
  - Given `representation='json'`. When evaluated, then "Selected rule representation is not executable."
- **Parameters:** Digest and revision regexes, allowed outcomes.
- **Suspected defect:**
  - The effective and expiration dates are validated only for ordering, not against today, so an expired rule could still pass.
  - The author/approver comparison is case-sensitive.
  - `replay.approvedBy` independence is not checked.
- **Confidence:** High

### L-018 Rules-as-Code draft and publish lifecycle
**Category:** State transition (rule status)
**Priority:** P0
**Source:** `rulesAsCodeDrafts.schema.ts:12-60`, `rulesAsCodeDrafts.schema.ts:62-78`; `rulesAsCodeReconciliation.test.ts:211-350`
**Plain English:** A rule draft starts as `draft`. It is submitted, reviewed with a decision, and becomes `approved_pending_reconciliation`. A publisher then writes it to the live rules table as `approved` and marks the draft `approved`. Publication is blocked if the review is missing, rejects, or is stale.
**Specification:**
```
Given a draft in 'approved_pending_reconciliation' with an 'approve' review whose draft_snapshot_digest matches the draft's current snapshot
When publishApprovedRulesAsCode runs
Then rac_rules gets a row (status 'approved'), the draft becomes 'approved', the audit event RULES_AS_CODE_PUBLISHED is written, and the transaction commits; a repeat run changes 0 rows

Given the latest review decision is 'reject' -> error RULE_APPROVAL_EVIDENCE_MISSING, rollback
Given governing_sources is null -> RULE_GOVERNING_SOURCES_INVALID
Given the payload or the source list changed after the review -> RULE_APPROVAL_EVIDENCE_STALE
Given an existing projection with different content -> RULE_PROJECTION_CONFLICT, no overwrite
```
**Parameters:** status column default 'draft'; reviews have a decision (16-char) and a reason (required) plus reviewer ID. Rule has `effectiveDate` (required), `expirationDate` (optional), `version` (integer), `replay_evidence` (fixture, solver config, approver).
**Edge cases handled:** idempotent publish. Stale-approval detection through a digest of the draft snapshot. Rollback on every failure.
**Suspected defect:**
1. The schema file defines no status enum or check constraint. Only `draft`, `approved_pending_reconciliation` and `approved` are evidenced, in the test fixtures. `deprecated`, `rejected` and `superseded` are not present in any assigned file, so a deprecation lifecycle is undocumented here.
2. Unique constraints are not defined, only an index on (domain, jurisdiction, program, status). Two drafts for the same rule_set and version are possible at the schema level.
3. The reviewer-versus-author separation is not tested: the fixture has `created_by: 'author-1'`, `reviewer_id: 'reviewer-1'`, but no test shows an author self-approving is blocked.
4. The test never checks that `effective_date` is not in the past, nor that `expiration_date` is after `effective_date`.
5. The reviewer's `decision` values other than 'approve' and 'reject' are not defined.
6. Only the test double is visible. The real publisher code, `referenceReconciliation`, is not among the assigned files, so these behaviors come from test expectations and should be confirmed in the implementation.

**Confidence:** High for the transitions the tests assert; Medium overall for the full lifecycle.
**SME question:** What are all rule statuses, and who may deprecate or supersede a published rule?

---

### L-019 Migration journal gate for rule and schema versions
**Category:** Validation / versioning
**Priority:** P1
**Source:** `migrationJournal.ts:20-65`, `migrationJournal.ts:67-100`, `migrationJournal.ts:106-163`
**Plain English:** The database may only be used if it is either empty or its migration ledger exactly matches an in-order prefix of the checked-in journal, by SHA-256 of each migration and its timestamp.
**Specification:**
```
Given the jawn_iee schema has objects but no migration ledger
Then error MIGRATION_JOURNAL_RECONCILIATION_REQUIRED
Given no ledger and no objects
Then 'clean-baseline'
Given ledger rows [1..k] whose hash and created_at equal the first k journal entries, with ids strictly increasing
Then 'current'
Given a hash mismatch, an unordered id, or more ledger rows than journal entries
Then MIGRATION_JOURNAL_RECONCILIATION_REQUIRED
Given the checked-in journal is empty, has an idx gap, a tag not matching ^[0-9]{4}_[a-z0-9_]+$, or timestamps not strictly increasing
Then MIGRATION_JOURNAL_UNRESOLVED
```
**Edge cases handled:** SERIAL gaps are tolerated (ids need only increase). A ledger that is a strict prefix is accepted, so pending migrations are allowed.
**Suspected defect:** a prefix match returns `'current'` even when migrations are pending, so the label is misleading. It does not govern rule effective dates. It only gates schema state. The journal tracks DDL, not rule versions, so the question "which rule version applies" lives in L-018 and L-020.
**Confidence:** High

---

### L-020 Effective-date logic across rules
**Category:** Effective-date
**Priority:** P0
**Source:** `qcCaseReview.service.ts:163-185`, `qcCaseReview.service.ts:555-559`, `rulesAsCodeDrafts.schema.ts:35-38`, `_live/snapFallbackConstants.ts:3`, `qcThresholds.loader.ts:35-39`
**Plain English:** SNAP allotment, earned-income rate and standard deductions are looked up as-of the sample month. Rules carry effective and expiration timestamps. FPL, income limits and thresholds do not take an as-of date.
**Specification:**
```
Given a QC review for sample month 09/2025 (FY2025)
When the allotment is computed
Then max allotment, earned-income rate and standard deductions are fetched as of 2025-09-01 UTC

Given the same review
When the 130% gross limit is fetched
Then getSNAPIncomeLimits(householdSize) is called without an as-of date (current limit)
```
**Parameters:** FY2025 values in a `_live` comment: allotments [292, 536, 768, 975, 1158, 1390, 1536, 1756], shelter cap $712, minimum benefit $23, additional person $220, standard deductions [204, 217, 254, 291].
**Suspected defect:**
1. A mixed-year review is possible: current-year gross limit against a past-year allotment. That can create an erroneous exceeds130 warning.
2. The SNAP fiscal year changes on October 1, and the sample month is also the effective-date boundary. The SNAP-year COLA applies to certifications from that date. There is no handling of the rule that benefits for a month use the parameters in effect for that month (accurate here), but it does not handle the October and January split for the shelter cap.
3. Because `_live` line numbers are not live-repo lines, cite the function names `getSnapMaxAllotment`, `getSnapEarnedIncomeRate` and `getSnapStandardDeductions`, which I did not read in the live file set.

**Confidence:** Low
**SME question:** Which SNAP parameters change on October 1 versus January 1, and does the QC review use the sample month or the certification month for each?

---

### L-021 `ruleChangeLogs.routes.ts` is a read-only log
**Category:** Audit / display
**Priority:** P2
**Source:** `ruleChangeLogs.routes.ts:10-23`, `ruleChangeLogs.routes.ts:25`
**Plain English:** Any authenticated user can read the most recent rule change entries, default 50, maximum 200.
**Specification:**
```
Given limit=500 -> 200 rows. Given no limit -> 50. Given limit=abc or 0 -> 50.
```
**Suspected defect:**
1. Authentication only, with no role check, so any logged-in user can read rule change history.
2. The trailing `@apiDoc` comment at `:25` describes "Create Determine" with a request shape of caseId, program and householdData. No such route exists in the file. This is a misleading comment. It is a documentation discrepancy, not a rule, and I am flagging it as such.

**Confidence:** High

---

### L-023 `qc-capability.manifest.json` model identities
**Category:** Versioning
**Priority:** P2
**Source:** `qc-capability.manifest.json:1-13`, `qc-capability.manifest.json:18-32`
**Plain English:** The manifest names 13 model identities and 3 capabilities at contract version 1.0.0, with authoritative records kept in the local database and no cross-product reads.
**Specification:**
```
Given contractId 'jawn.qc-capability-parity.v1', contractVersion '1.0.0', crossProductDatabaseReads=false
Then each capability and model identity must carry contractVersion 1.0.0 and have an implementation path and a behavior test
```
**Suspected defect:** the manifest uses `phl_city_error_prediction` and `summer_ebt_error_prediction`. The labeler maps use the prediction types `phl_error_prediction` and `sebt_error_prediction` (`qcOutcomeLabeler.service.ts:84-92`). The `MODEL_NAMES` map (`:258-271`) and `PROGRAM_CALIBRATION_REGISTRY` also use the short forms, so a lookup by manifest identity will not find the labeler's rows. Only the SNAP identity is in scope for this review.
**Confidence:** High

---

