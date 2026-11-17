# Research continuation checkpoint

This is a work checkpoint, **not a second rules register**. The corpus authority
remains [portable-corpus-index.json](portable-corpus-index.json). Read this
checkpoint before repeating source discovery. Recorded on November 17, 2026.

## Saved observations

The `repository-census/` directory preserves responses from this research pass:

- `owned-repositories.json`: complete recursive file trees for all eight
  repositories returned by the authenticated GitHub account's repository list.
  Every tree response reported `truncated: false`. Includes exact commits,
  file paths, Git object identities, sizes and artifact-root candidates.
- `owned-branches.json`: branch names and commit identities for those eight
  repositories. Branch enumeration is not branch-content inspection.
- `external-references.json`: metadata, current revisions, tree counts and
  previously cited revisions for 15 external repository references found in
  the existing local research. Fourteen resolved; `giannella/snap` returned
  HTTP 404. Full external tree payloads were not saved in this pass, so these
  summaries must not be presented as preserved external file catalogs.
- `checkpoint.json`: machine-readable limits, confirmed revision differences,
  working integration path and next steps.

These files preserve discovery evidence. They do not contain newly reconciled
rule bodies and have **not yet been incorporated into the frozen corpus
snapshot or its downloadable archive**. No corpus totals change because this
checkpoint exists.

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
those three; their counts are saved in `checkpoint.json`.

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
