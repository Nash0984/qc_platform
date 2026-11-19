---
name: Repository preservation
description: Durable project records versus platform-local state and original uploads.
---

Keep `research/` static: documents, datasets and captured source evidence only.
Do not place executable application code there or execute captured code as
part of application startup, builds or research inspection.

**Why:** The owner explicitly states that research files are static documents
and must never be running code.

**How to apply:** Keep processing tools outside `research/`, in the project's
existing tooling directories. Captured code snippets and rule bodies are
evidence/data, not modules to import or scripts to execute. Any runtime reuse
requires an explicit integration into the appropriate application layer.
If misplaced tooling has a useful purpose, explain that purpose to the owner
and agree on an appropriate location rather than discarding it solely because
it was under `research/`. Useful tooling is not prohibited; execution from the
research directory is.

Keep the running application workspace on `main` unless the owner explicitly
requests another branch. Inspect historical branches without switching this
shared checkout.

**Why:** The owner explicitly requires `main`. An older feature-branch checkout
removed the current startup scripts and generated entry page from the active
workspace even though current work was already committed on `main`.

**How to apply:** Verify the checked-out branch and upstream before repairs.
Use `git show` for historical inspection; preserve committed feature branches
instead of resetting them.

Keep durable project plans in normal versioned documentation, not `.local/`.

**Why:** An automated checkpoint removed manually committed `.local/tasks/`
plans from the index. Manual Git inclusion did not make those paths reliable
project records.

**How to apply:** Preserve one canonical copy under ordinary project
documentation and treat `.local/` as platform-local state. Check the actual
tracked paths after checkpoints, not just an earlier successful Git add.

Do not archive original uploads merely because the owner supplied them.

**Why:** The owner explicitly confirmed that external durable originals are
already retained and authorized removing all current `attached_assets` copies.
Extra copies waste space and can drift.

**How to apply:** Preserve extracted evidence and its provenance where needed,
but do not invent a new upload-backup requirement. Before removing later
uploads, confirm that their needed content has been captured and that no
application/build dependency still needs the original.

Keep saved-evidence integrity, checkout freshness, content inspection, and
backup restoration as separate verification concerns.

**Why:** The owner rejected checksum matching as an inventory-completion
requirement. Byte-equivalence work had displaced content reconciliation.

**How to apply:** Preserve content IDs, deduplication and corruption checks.
Do not require rebuilding a valid saved corpus merely because local inputs or
presentation files changed. Unmatched provider hashes do not establish unread
sources or additional rules; reconcile provenance before scheduling reinspection.

The owner has emphasized that a large, already-captured policy and repository
source trove exists in the workspace and must be pointed out before making
absence claims or rebuilding it. Start with the tracked corpus index and its
preservation/research checkpoints, then use the local extracted body indexes,
source bodies and repository captures that those documents map.

Use the already synthesized datasets for their intended analyses. Do not repeat
source intake, workbook extraction, repository capture, or rule projection
unless a specific missing, stale, or incompatible input is demonstrated.

**Why:** The owner reminded us that this material had already been found in the
workspace, asked that future work explicitly point to it, and clarified that its
existing synthesis should be used rather than recreated.

**How to apply:** Verify the current workspace paths and use exact saved pointers;
read the source/body indexes and preserved workbook/repository syntheses before
starting another import. Trace the selected evidence into its actual intended
rule, analytics, or workflow consumer; do not claim full semantic review if only
indexes or selected bodies were read. The large extracted artifacts are ignored
by Git, so if they are missing, follow the documented checksum-verified restore
path and state the portability limit.
