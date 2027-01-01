<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: MIT
-->

# Governance

This document describes who maintains QC Platform ([qc.appliedpolicysystems.com](https://qc.appliedpolicysystems.com)), how changes are reviewed and approved, how AI coding assistants may participate, and how licensing is managed.

QC Platform is an open-source, white-label SNAP Quality Control platform maintained by Applied Policy Systems LLC. Development testing and verification are not production certification or federal agency approval.

## Maintainer and decision authority

- **Project maintainer and code owner:** Graham F. O'Neill (`@Nash0984`), Applied Policy Systems LLC
- **Code ownership:** `.github/CODEOWNERS` assigns `* @Nash0984`, so every path requires review from the repository owner.
- **Decision scope:** The maintainer holds final authority over pull request approvals, merges to `main`, user-facing naming and schema approvals ([docs/CONVENTIONS.md](docs/CONVENTIONS.md)), dependency license exceptions, security triage, releases, and hosted deployments.

The repository records durable technical decisions in commit messages and in [docs/CONVENTIONS.md](docs/CONVENTIONS.md) when a decision establishes a rule. Standalone architecture decision record (ADR) files are not used.

## Pull request and CI review gates

Changes enter `main` through pull requests. Branch protection on `main` enforces:

- Passing GitHub Actions `verify` check (`.github/workflows/verify.yml`): static checks, formatting, linting, `reuse lint`, secret scanning, `osv-scanner` dependency and license checks, server typechecking, web build, 4 sharded PostgreSQL test jobs, 3 conditional browser test jobs when screens or access rules change, and 90 percent changed-line `diff-cover` coverage
- Up-to-date branch against `main`
- At least 1 approving review, including code owner approval from `@Nash0984`
- Stale review dismissal when new commits are pushed
- Resolution of all review conversations before merge

Draft pull requests skip `.github/workflows/verify.yml` until marked ready for review.

## Role of AI coding assistants

AI coding assistants operate in a proposal-only role ([docs/agent_engineering.md](docs/agent_engineering.md)).

- Assistants may inspect files, draft code, tests, and documentation, run local checks, and open proposed pull requests.
- Assistants hold no authority to approve pull requests, merge to `main`, publish releases, approve security or license exceptions, or deploy services.
- Human contributors and the maintainer must review every AI-assisted proposal for accuracy, security, plain language, regulatory citations, and zero-PII compliance before merge.
- Assistants must never bypass CI checks, alter test assertions solely to hide failures, invent regulatory citations or requirement IDs, or handle real household PII.

## Licensing and REUSE compliance

First-party source code and documentation are released under the MIT License (`LICENSE`, `LICENSES/MIT.txt`).

- **REUSE Specification 3.3:** `reuse lint` runs in CI and verifies copyright and license metadata for every tracked file. Source files carry inline SPDX headers and TSDoc top matter ([docs/CONVENTIONS.md](docs/CONVENTIONS.md)). Non-source files carry inline SPDX headers or annotations in `REUSE.toml`.
- **Third-party attributions:** Vendored and third-party files retain their original copyright notices and license texts in `REUSE.toml` and `LICENSES/` (currently including Apache-2.0, CC0-1.0, and ISC assets).
- **Historical migration header rules:** Applied SQL migration files (`server/db/schema.sql` and numbered migrations `001` through `044` deployed before the MIT relicensing) are protected by SHA-256 checksum checks in `server/db/client.ts`. Changing even one byte in an already-deployed migration triggers `MigrationChangedError` at startup and deploy. For that reason, historical deployed migrations keep their original deployed bytes and license headers (with hash-bound `.metadata.json` sidecars for descriptive top matter), while new migrations (`045` onward) carry MIT headers. Never edit applied migration bytes to update license comments.
- **Dependency license checks:** `scripts/verify.sh` runs `osv-scanner` against `package-lock.json` and `portal/pnpm-lock.yaml` using a permissive SPDX allow-list, with explicit exceptions tracked in `osv-scanner.toml`.

## Security and community conduct

- Report security vulnerabilities privately using [SECURITY.md](SECURITY.md).
- Community expectations, zero-PII rules, and private conduct reporting live in [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- Contribution setup and testing instructions live in [CONTRIBUTING.md](CONTRIBUTING.md).

## Agency, research, and fiscal-sponsorship contact

For state or county agency inquiries, research collaborations, civic-tech partnerships, or fiscal-sponsorship discussions, contact Applied Policy Systems LLC or Graham F. O'Neill through:

- [appliedpolicysystems.com](https://appliedpolicysystems.com)
- [grahamoneill.com](https://grahamoneill.com)

Do not send real case records, household PII, or account credentials through public GitHub issues or pull requests.
