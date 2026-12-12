# Research continuation checkpoint

This is a work checkpoint, **not a second rules register**. The corpus authority
remains [portable-corpus-index.json](portable-corpus-index.json). Read this
checkpoint before repeating source discovery. First recorded November 17, 2026;
updated with the local content pass November 19, 2026.

The [Medicaid, CHIP and tax coverage reconciliation](PORTFOLIO-COVERAGE.md)
uses this saved corpus and the pinned repository bodies. It records selected
rules and product paths, with separate limits for legal applicability,
installation and test execution. It does not close the source-review queue.

## November 19: local content pass before any GitHub refresh

Checkout: `Nash0984/qc_platform` at `a5a00cf24f54eabf8f9e90684f7e892860357a2a`.
The recursive walk had no directory-depth cutoff and did not follow symlinks.
The mechanical pass checked 1,614 candidate files, including all 1,433 tracked
files, for policy expressions, citations, workflow/QC, ML, and architecture or
market evidence. It looked at text content, PDF text layers and readable
container members; filenames or extensions alone were not relevance decisions.
Of 580 file-level hits, 487 matched existing corpus source bytes. The remaining
93 need lineage and content review; absence of an exact match is not new material
or a reason to reject a body. Dependencies, protected runtime/credential state,
live database storage, and caches were accounted for separately, not treated as
reviewed policy sources. Binary, nested and oversized deferred items are recorded.
The existing corpus native bodies also received separate pattern passes: 703
paths matched rule-shape patterns and 1,200 matched the ML/architecture/research
pattern set. These groups overlap and are leads, not rule totals or a full review.

**Start with already captured material.**

| Existing material | Verified reason to resume here |
| --- | --- |
| `generated-artifacts/portable-rules-corpus/body-index.json` | Three saved workbooks: JAWN policy, 60,274 rows and 389 reconstructed bodies; an outside rules library's U.S. candidate corpus, 29,124 rows and 5,964 bodies; that library's U.S. policy tests, 4,672 rows and 4,635 bodies. Do not add rows, bodies, and tests as if they were unique rules or claim those totals as QC Platform coverage. |
| `research/rules-mining/recovered-jawnarch/jawn-iee/` | Actual payload, SMT logic, date and citation fields were located for Alabama Medicaid and TANF, Cook County homeowner exemption, WIC, LIHEAP, CCDF, EITC, CTC, and other policies. Examples: `rules-001.json#/rules/4`, `rules-001.json#/rules/25`, `rules-002.json#/rules/6`. These are source records; applicability and installation are separate. |
| `generated-artifacts/source-census/repository-content/` | File bodies are already saved for seven pinned trees: QC Platform, JAWNarch, JAWNmono1, income-verification-screens, ogqc1, apsllccode and og2. JAWNarch alone has 5,343 captured files; JAWNmono1 has 4,713. Use the recorded body-to-original-path mappings before another fetch. This is not proof that all those files have been semantically reviewed. |
| `analysis/jawnarch/harvest/`, `research/qc-platform-competitive-analysis.md`, and the locally captured `apsllccode` source `docs/demos/audited-neurosymbolic-eligibility.md` | Existing lineage, design and competitive research. Their product thesis is to reconstruct expected outcomes/steps with traceable rules and facts, explain the result in plain language, and preserve both the reproducible computation record and the AI interaction record. Recheck implementation claims against current code. |

**Distinguish the implementations.** Current QC Platform source includes
threshold-rule learning (`server/domain/second_look_train.ts`), an aggregate
forecast route (`server/routes/analytics.ts`), and an independent state-and-period
recomputation flow (`server/iee/recompute.ts`). Learning review signals is not
setting eligibility policy. At saved JAWNarch revision
`a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`, the IEE artifact contains separate
administrative-churn and error-direction code under
`artifacts/jawn-iee/source/quality-control/prediction/`. In that same repo, VITA’s
`artifacts/jawn-vita-efile-diy/server/tax/neuroSymbolicHybridGateway.ts` runs
deterministic tax checks; the name alone does not imply a live LLM or a Z3 solver.
At saved JAWNmono1 revision `09aaa591140bddbbc02ff50018860e80388f34c4`,
`quality-control/prediction/churnPrediction.service.ts` has a trained-weight
loading path distinct from its defaults. Those sibling reads were targeted
source checks, not an end-to-end test of the siblings or their present branches.

The local sidecar `generated-artifacts/queues/workspace-content-scan/` retains
pattern definitions, the file and archive-member ledger, match lists, and a
source-path crosswalk. The tracked checkpoint preserves the baseline if those
local outputs are unavailable. No rule totals, source bodies or runtime
configuration were changed. Next: verify the unlinked leads against the existing
source/evidence graph, use type-appropriate review on material deferred by the
first pass, and only then fetch changed or uncaptured GitHub bodies using the
saved repository and branch census. No remote refresh was performed in this
local pass.

The durable path-level queue is
[`local-source-review-queue.json`](local-source-review-queue.json): 93 unique
unlinked paths, from 94 scan representations because one ZIP contributed two
matching members. It is a content/lineage review queue, not a finding that any
source or capability is absent.

## November 17: saved GitHub observations

The repository census files were removed from the tree in PR #260 because they
listed private repositories. Earlier commits in git history still contain them.
The findings from this pass are summarized below; the raw responses are not kept
in the repository.

- Eight owned repositories: full recursive file trees, all `truncated: false`,
  with exact commits, file paths, Git object identities, sizes and artifact-root
  candidates.
- Eight owned repositories: branch names and commit identities. Branch enumeration
  is not branch-content inspection.
- 15 external repository references: metadata, current revisions, tree counts and
  previously cited revisions. Fourteen resolved; `giannella/snap` returned HTTP 404.
  Full external tree payloads were not saved, so these summaries must not be
  presented as preserved external file catalogs.
- Limits, confirmed revision differences, the working integration path and next
  steps were recorded in the machine-readable checkpoint file, which is also removed.

These findings do not contain newly reconciled rule bodies and have **not yet been
incorporated into the frozen corpus snapshot or its downloadable archive**. No corpus
totals change because this checkpoint exists.

## What is known

The owned-repository list is `apsllccode`, `income-verification-screens`,
`jawnarch`, `JAWNmono1`, `og2`, `ogqc1`, `qc_platform` and `qc_platform_ag`,
all under `Nash0984`. This is the set visible to the authenticated account,
not proof that no other source exists on Replit, Drive, Neon or elsewhere.

JAWNarch's recursive tree contains nine artifact directories. All nine
artifact configuration files were read in full. They declare separate portal,
IEE, QC, VITA, mobile, policy-reference, North Star and two retired design
artifacts. Configuration declarations identify boundaries; they do not prove
that each application runs or that its advertised capabilities work.
All 51 `package.json` files found across the eight owned trees were parsed;
this does not count as reading their application code.

Current GitHub heads for JAWNarch, JAWNmono1, og2 and ogqc1 match the saved
corpus repository revisions. QC Platform, income-verification-screens and
apsllccode have advanced. Exact path/object comparisons were performed for
those three; their counts were recorded in the removed `checkpoint.json` and are no longer kept in the repository (see git history).

The local QC Platform checkout is on `fix/verification-formatting`, not main.
At this checkpoint it had four main-only commits and nine workspace-only
commits, with a clean working tree before checkpoint files were added.
No checkout, merge, push or application-source change was performed in this
cataloging pass.

## Resume without duplicating work

1. Start with the saved recursive owned-repository trees. Reuse existing corpus
   bodies for matching source versions; do not redownload unchanged source
   merely because its path was encountered again.
2. Keep repository, artifact, revision, branch, file identity, capture status
   and inspection depth separate. A full file listing is not full-content
   review. No scope exclusion follows from a filename or extension.
3. Finish branch/local-versus-main and archive boundaries. The branch list is
   saved, but non-default branch trees have not yet been reconciled. Archive
   member listings were examined for the og2 sidecar, JAWNarch rule-source
   bundle and database-inventory workbook; full member review remains distinct.
4. Continue from the existing source register and capture/review ledgers.
   Merge new discovery evidence through the existing single-writer corpus
   pipeline before claiming it is part of the downloadable corpus. Do not
   hand-edit the generated master or create a replacement rules inventory.
5. Then resume content inspection and rule reconciliation. Preserve rule
   bodies, parameters, citations, dates, exceptions and source context—not
   merely file lists. Keep reusable policy data separate from unreliable
   sibling seed/migration execution mechanics.

## Working access and limits

Read-only `gh api` worked. Attaching the GitHub API integration returned
success, but the SDK connection listing returned no connection object in
this pass. Use the verified CLI route rather than repeating attachment
attempts. This is an observed access-path result, not a claim that the user's
GitHub connection is disabled.

Skill Finder was used for relevant discovery and persistence capabilities;
no dedicated research-memory skill was returned. Project files hold detailed
evidence, project memory holds the continuation rule, and the activity board
holds progress. None of these requires connecting another external service.
