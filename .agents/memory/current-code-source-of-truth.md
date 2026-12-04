---
name: GitHub main authority and evidence verification
description: GitHub main is authoritative for qc_platform; verify local code, deployments, and documentation against it.
---

For `qc_platform`, main on GitHub is the source of truth.

**Why:** The owner explicitly repeated this instruction after the Replit checkout was found to differ from GitHub main.

**How to apply:** Verify the exact GitHub main revision when aligning application versions. A differing Replit checkout is not the authoritative version.

Do not assume repository documentation, imported-project snapshots, readiness assessments, parity tables, or previous conversation summaries describe the current implementation. The user explicitly says the gaps in older reports are stale. Inspect the checked-out code, tests, configuration, and runtime behavior before repeating any gap or readiness claim; treat written docs as historical context to verify, and call out discrepancies.

For source-inventory work, never decide a file is in or out of scope from its name, path, comments, extension, counts, or a prior summary. Track each discovered file by exact revision and keep it unclassified until its complete usable content has been read and reviewed with an appropriate method. Mark partial, unreadable, and unreviewed content explicitly; do not claim full inspection from samples or successful parsing alone.

Do not presume QC Platform or its sibling products have narrower capabilities or weaker implementations than competitors. Assess each product separately and map demonstrated sibling capabilities without silently attributing them to QC Platform. Apply the same evidence standard to competitor marketing and internal claims: unavailable evidence means unverified, not missing or inferior.

**Why:** The user has repeatedly corrected assumptions that understate this product and the sibling portfolio, said older reported gaps are stale, and requires file scope decisions to follow complete content review. Unequal evidence standards misrepresent product capability and source coverage.

**How to apply:** Assume the capability may already exist and actively look for it before proposing anything. Start with the existing UI and workflow, then follow routes, services, configuration, jobs, tests, and the saved repository and source evidence; search by what the user does, not just by the name in an old proposal. Record what is verified, what remains unverified, and the specific check that would resolve it. An unsuccessful search is not proof of absence; a claim in a proposal is not proof it stayed proposed. Recommend reuse or integration first, and new code only for a demonstrated gap in the intended product. For comparisons, distinguish implemented here, implemented in a named sibling, competitor-claimed, verified, and not yet verified; apply the same evidence standard to all. For inventories, log each file's revision, complete-content coverage, method, review status, and post-review classification.

For isolated sibling rule tests, check the source-export keys against the actual lookup using a disposable database. Use a stripped process environment and check the database identity before fixture writes.

**Why:** A source record marked approved can still fail the runtime lookup. An isolated row marked approved for test purposes does not prove the row is installed or approved in any actual operating environment.

**How to apply:** Report the source value, synthetic lookup result, and actual installed approval as separate claims. A successful assertion of an expected failure is defect evidence, not an end-to-end pass.

When a browser finding may be stale, rebuild from the current checkout and compare the application bundle bytes with the served build before relying on screenshot timestamps.

**Why:** A screenshot alone cannot establish which executable code produced a failed operation; a matching fresh build and captured server response can distinguish an outdated image from a current defect.

**How to apply:** Reproduce through an authenticated browser session, capture the operation's actual response, and keep source, build, and running-environment claims separate.

Deployment parity requires checking the selected agency configuration, database identity and owner access, not only the repository and commit.

**Why:** A hosted site and the Replit preview served the same GitHub revision while selecting different agency configurations and databases; successful deployment did not establish that the intended product setup was running.

**How to apply:** Compare provider deployment metadata, actual public configuration, database deployment markers and login mappings, then verify real sign-in. Do not call parity complete from a healthy response or matching commit, or switch an existing database's agency merely to correct its displayed name.

Keep the hosted deployment's retained agency identity when aligning its presentation and platform roles; do not reassign existing records to make its internal identifier resemble a demonstration label.

**Why:** The owner authorized correcting the hosted setup while explicitly preserving existing data. Shared product code and role policy do not require the Replit and hosted databases to share account identities or historical agency identifiers.

**How to apply:** Use an explicit deployment configuration for the actual platform, preserve stored identifiers and audit history, and establish the owner's chosen account through trusted operator setup rather than copying local credentials.

Render environment changes saved through its API do not activate in an already-started deployment. A service restart also retains the running deployment's environment.

**Why:** The source deployment completed successfully while still serving the previous agency settings. Render's deployment documentation confirms that restart preserves the existing environment, unlike a new deployment.

**How to apply:** After saving a selector change, activate it with a new deployment and verify the actual public configuration on both domains. Do not equate the saved provider setting or a successful source deployment with activation.

Completion checks can run against newer main-branch code without refreshing the
workspace's installed dependencies.

**Why:** Previously passing checks failed after source integration because a
package declared in the updated manifest and lockfile was absent locally.
Restoring the declared dependency resolved loading; no source workaround was
needed.

**How to apply:** For a newly missing package during completion, compare current
source, manifest, lockfile and installed modules before editing application code.
Sync the declared dependencies, restart the application, and rerun the affected
checks against the integrated checkout.
