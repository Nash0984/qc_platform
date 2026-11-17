# Corpus preservation and repository portability

This is a preservation assessment, **not another rules register**. The rules
authority remains `portable-corpus-index.json` in this directory. Neither a
file count nor a content hash establishes policy completeness, legal validity,
installation in QC Platform, or semantic review.

## Research continuation

Read [RESEARCH-CHECKPOINT.md](RESEARCH-CHECKPOINT.md) before resuming repository
discovery. It links the saved November 17 repository-tree evidence, exact
revision differences, inspection limits and resume order. This checkpoint is
supporting evidence, not another corpus authority or a completed policy review.

## Verified preservation audit — November 14, 2026

- Read and hashed **60,234 excluded project artifacts**, totaling
  **10,843,268,174 bytes**. These counts include copies/caches and are not
  distinct rules or distinct useful assets.
- Verified the existing master ZIP's checksum and **23,771 declared payloads**
  against the authoritative output manifest.
- All **23,758 native bodies** matched packaged payloads, including captured
  lockfiles. Their separate local copies are therefore recoverable from that
  archive; no missing native body was found.
- The earlier **6,458** was only the `.ts`, `.js`, `.mjs`, `.sql`, `.py`, `.sh`
  extension subset. Adding `.tsx`, `.jsx`, `.cjs`, `.gs` and `.smt2` yields
  **9,380** bodies in this broader code/solver subset. YAML, JSON, prose,
  tables, schemas, documents and other formats remain part of the full corpus.
  Neither subset establishes how many eligibility rules can be executed.
- **24,974 artifact files** did not match a separate declared ZIP payload.
  This includes extraction-cache wrappers, delivery containers/parts and
  supporting material, so it is **not** a count of missing source bodies.
  For example, **11,488 of 12,357 raw source-census files** directly matched
  packaged payload bytes; the other 869 need lineage-based recovery checks,
  not a presumption that they are absent or disposable.
- Four historical analysis outputs and four owner attachments were also
  accounted for at audit time. The owner subsequently authorized removing all
  original uploads because durable originals are held elsewhere. Those four
  local attachment files have been deleted, without making another archive;
  the audit retains only their prior metadata. Live database contents, keys, installed dependencies and
  private platform state were deliberately not opened.

The detailed file-level audit is a **local generated deliverable** at the path
below, not something restored by Git. These are observations of the saved
snapshot, not an off-machine restore test.

## What another machine receives

| Material | Current preservation mechanism | What must not be assumed |
| --- | --- | --- |
| Application, settings, tracked research and historical plans | Git | An unpushed commit is not available from a remote clone |
| Captured master corpus | Existing ZIP and its eight checksum-bound delivery parts | Local existence or a Library download does not establish an independently verified off-machine backup |
| Native bodies, all formats | Declared master outputs and packaged source bodies | The source-code extension subset is not the whole corpus |
| Raw capture inputs and provider response pages | Local captures; some may also be represented inside corpus records | A listed input path/hash does not by itself preserve the original bytes |
| Review inputs, adjudications, reports and inspection queues | Tracked ledgers plus local supporting artifacts | An adjudication summary is not necessarily the complete underlying review input |
| Historical charts and exports | Local generated artifacts | They are not current coverage figures merely because they exist |
| Owner-supplied attachments | Original workspace uploads removed at the owner's request; the owner retains external originals | Do not create replacement archives simply because a file was uploaded; retain derived evidence already captured |
| Local PGlite databases and key | Running, isolated development databases | Never copy a live directory as a consistent backup or version account/session/key material in Git |
| Dependencies, private tool state and compiled frontend | Package locks, setup/build tools and environment configuration | Dependency recovery does not recover project captures or database contents |

## Mechanical verification

Run `npm run rules:portability:audit`.

The offline command:

1. Binds the existing delivery manifest to the authoritative index.
2. Hash-verifies the master archive and every declared archived payload.
3. Enumerates ignored files and hashes project artifacts, including non-code
   formats, historical analysis and attachments.
4. Separates byte matches to archived payloads from matches to recorded inputs.
5. Reports file-level details, sizes and preservation limits in
   `generated-artifacts/reports/repository-portability-audit.json`.

It does not open live database files or private platform/credential state.
It never executes captured code or activates policies. A source snapshot
may contain original bytes inside JSONL: a failure to match a **separate**
ZIP member is not a finding that the content is absent from the corpus.
Resolving that requires the existing source/evidence lineage, not a title
or extension filter.

## Unfinished portability work

Do not describe this repository as a complete machine-restorable copy yet.
That requires independently stored, verified copies of the full master and
any necessary original inputs not recoverable from it; a versioned restore
manifest and restore command; a safe database export/restore procedure that
keeps credentials, sessions and product boundaries separate; and a successful
restore drill on a fresh machine.

The eight delivery parts are an exact split of one master, not eight datasets.
Keep its original checksum and evidence provenance. Do not silently rewrite
the frozen handoff or create competing rules registers while improving
storage. Keep research assessments explicit about **captured here**,
**packaged for transfer**, **restored and tested**, **implemented here**, and
**available only in a sibling product**.
