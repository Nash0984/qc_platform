---
name: Preview database isolation
description: Local development migrations update the workspace database without selecting a customer or production database.
---

The local PGlite database in this workspace is a legitimate development
database; repository migrations update its schema. This does not identify or
authorize any customer or production database. Do not restore automatic demo
seeding or background data generation. Tests must use only fabricated case data,
and the explicit fixture set must cover the full product workflows in isolated
databases.

**Why:** The owner removed the seeders because they mutated data and generated
files unexpectedly, while requiring enough fabricated data to exercise the
whole product. Runtime and test data must not appear through hidden startup
behavior.

Explicit installation of a reviewed policy package is different from background
sample-data generation. The owner approved both deployment-time installation and
owner-triggered in-app installation.

**Why:** Removing seeders must not leave a fresh agency unable to install the
policy data its rules engine needs.

**How to apply:** keep both deliberate installation paths available, without
restoring startup writes, sample cases, silent replacements, or recurring loaders.

**How to apply:** use repository migrations for local schema changes. Keep
test data explicit and isolated; never create global demo users, cases, or rule
rows as a side effect of starting the app. Maintain the full fixture coverage
needed to exercise the product without using real case records. Use the existing
procurement requirements and explicit owner decisions to determine a deployment's database.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.

For predictive workflow code verification, the owner approved explicit
test-only dated parameter copies when historical policy coverage was missing.
This approval does not establish historical policy values or permit those
copies in runtime policy.

**Why:** A stored-review integration journey must run the real eligibility
calculation and label loader; missing dated inputs otherwise prevent the
journey from reaching training. Substituting prepared labels would not test
that integration.

**How to apply:** Keep these inputs in disposable, explicitly invoked fixtures,
clearly distinguish them from historical authorities, and make no agency-data
effectiveness claim from their results. Resolve actual historical coverage
separately before training on agency reviews.

For predictive evaluation, the owner said there is not yet an agency-approved
holdout set. Practice case data and QC reports exist in Google Drive, but the
owner has not selected or supplied a dataset for this evaluation. The owner also
said certified state inputs are not available to this project because it is not
a state agency.

**Why:** The owner may provide practice materials later, but their availability
does not establish independent predictive performance or state certification.

**How to apply:** Use current fixtures to verify functionality only. Do not
claim predictive accuracy on agency cases until an approved evaluation dataset
is supplied and evaluated.

Do not assume a migration is unapplied merely because it was introduced during
the current work and has not been published.

**Why:** The workspace had already recorded a newly added migration before the
final restart; editing it then correctly stopped startup on a checksum mismatch.

**How to apply:** Preserve recorded migration bytes and add the next numbered
migration for further changes. Verify both a fresh isolated database and the
existing workspace upgrade; never bypass the checksum or rebuild retained data
just to make startup pass.
