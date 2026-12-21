---
description: "Maps each practice in NIST SP 800-218 (SSDF) version 1.1 to the checks and records in this repository, and lists the practices that have no evidence yet."
---

# Secure development practices map (NIST SP 800-218)

{% hint style="warning" %}
This page is a draft. Nobody has signed it. It maps the repository to the practice names in NIST Special Publication 800-218, Secure Software Development Framework (SSDF), version 1.1. The practice titles below are short labels, not NIST's wording. Check the exact text in [NIST SP 800-218 version 1.1](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218.pdf) before citing it. NIST has a newer draft (version 1.2, December 17, 2025). Its final status was not checked. This page was written on December 18, 2026.
{% endhint %}

Status values: **Evidence** means a check or record exists in the repository. **Partial** means part of the practice has evidence. **None** means no evidence was found. This page records what was found in the files named. It is not an audit.

## Prepare the organization

| Practice                             | Status   | What the repository shows                                                                                                                                                                         | What is missing                                                                                                           |
| ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| PO.1 Define security requirements    | Evidence | `docs/NIST_800_53_MAP.md` (54 controls), `docs/AUTH_DESIGN.md`, `docs/ROLE_MODEL.md`, requirement rows in `settings/spec/row-ids.json`.                                                           | A written list of the requirements an agency adds on top of these.                                                        |
| PO.2 Roles and responsibilities      | Partial  | `.handoff/backlog.md` names owners. `docs/ROLE_MODEL.md` covers product roles.                                                                                                                    | A written duty for each development role. `.github/CODEOWNERS` names the owner for every path.                            |
| PO.3 Supporting toolchains           | Evidence | `package.json` is the one list of scripts, checked by `scripts/check_scripts.ts`. `.nvmrc` pins Node. `.claude/hooks/session-start.sh` installs the tools. `docs/CONVENTIONS.md` holds the rules. | None found.                                                                                                               |
| PO.4 Criteria for security checks    | Evidence | `scripts/verify.sh` is the merge gate. It stops at the first failed step and checks diff coverage of at least 90 percent on changed lines.                                                        | A written rule for which findings block a release.                                                                        |
| PO.5 Secure development environments | Partial  | `scripts/scan_secrets.ts` runs in the gate. Tests never point at an agency database (`docs/CONVENTIONS.md`). `QCP_DATA_KEY` is required outside local development.                                | Written rules for developer machine and cloud session access. Branch protection on `main` was read 2026-12-18 (see PS.1). |

## Protect the software

| Practice                          | Status  | What the repository shows                                                                                                                 | What is missing                                                                                                              |
| --------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| PS.1 Protect code from tampering  | Partial | Pull requests merge to `main`. The owner merges. No CI provider can be added without an owner decision (`CLAUDE.md`).                     | Signed commits are not required. Read 2026-12-18: `main` has no required check, no required review and no admin enforcement. |
| PS.2 Verify release integrity     | Partial | `npm run release:manifest` (`scripts/release_manifest.ts`) writes a manifest of the version, commit and rule records.                     | No signature on the manifest or the build. No published hash for a release.                                                  |
| PS.3 Archive and protect releases | Partial | `npm run sbom` writes a CycloneDX bill of materials of production packages with hashes and licenses. `docs/CHANGELOG.md` records changes. | The bill of materials is not stored with each release. The web app in `portal/` is not covered. No retention rule.           |

## Produce well-secured software

| Practice                         | Status   | What the repository shows                                                                                                                                                                         | What is missing                                                                                                 |
| -------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| PW.1 Secure design               | Partial  | `docs/ARCHITECTURE.md`, `docs/AUTH_DESIGN.md`, `docs/PRODUCTION_CONTROLS_DESIGN.md`. Human gates always require a person (`docs/ARCHITECTURE.md`).                                                | A threat model document. `docs/AUTH_DESIGN.md` lists "A penetration test report" and device trust as not built. |
| PW.2 Design review               | Partial  | The owner reviews designs in chat and in pull requests. `analysis/qc_platform/SECURITY_FINDINGS.md` (2026-11-01) records a review of 32 findings.                                                 | No written design review record per change.                                                                     |
| PW.4 Reuse well-secured software | Evidence | `CLAUDE.md` says to use a maintained tool before writing code and to name the library and version in the commit message. Fastify, `@fastify/helmet` and PGlite are used for core duties.          | None found.                                                                                                     |
| PW.5 Secure coding               | Evidence | ESLint (`eslint.config.js`), Ruff (`ruff.toml`), TypeScript type checks, zod route schemas, `docs/CONVENTIONS.md`. SonarCloud security fixes merged in pull request 278.                          | A short list of the secure coding rules Sonar and ESLint enforce.                                               |
| PW.6 Build settings              | Partial  | `npm run build` runs in the gate. `docs/CONVENTIONS.md` item 3 restricts install scripts (`allowScripts`).                                                                                        | No recorded review of compiler and bundler hardening options.                                                   |
| PW.7 Code review and analysis    | Evidence | SonarCloud on every pull request, with a quality gate. Independent review before pull requests (`agent-engineering` review step). `lint:dead`, `lint:api`, `reuse lint`.                          | None found.                                                                                                     |
| PW.8 Executable testing          | Evidence | `npm test` runs more than 1,300 tests. `test/session.verify.test.ts`, `test/routes.guard.test.ts` and `test/key_only.test.ts` test security behavior. Browser tests need Chromium.                | No penetration test. 2 tests fail on `main` today (logged in `.handoff/backlog.md`).                            |
| PW.9 Secure default settings     | Evidence | Defaults meet the federal program rules (`CLAUDE.md`). `auth.localSignIn` defaults to `break_glass_only`. A production deployment refuses `demo`. Sessions end after 15 idle minutes and 8 hours. | None found.                                                                                                     |

## Respond to vulnerabilities

| Practice                            | Status   | What the repository shows                                                                                                                                                        | What is missing                                                                                            |
| ----------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| RV.1 Identify vulnerabilities       | Evidence | `osv-scanner` on both lock files in the gate. SonarCloud scans. `analysis/qc_platform/SECURITY_FINDINGS.md`.                                                                     | `SECURITY.md` names the GitHub report button when it exists and the contract contact when it does not.     |
| RV.2 Assess and fix vulnerabilities | Evidence | Findings go to `.handoff/backlog.md` with file and line. Tool findings are never marked ignored to pass a check (`.handoff/`). Exceptions sit in `osv-scanner.toml` with a date. | `SECURITY.md` sets a time per severity from FedRAMP legacy guidance. The authorization path may change it. |
| RV.3 Find root causes               | Partial  | The commit message carries the decision (`CLAUDE.md`). Fixes add a test that fails without the fix.                                                                              | No written root cause step for security defects.                                                           |

## Gaps to close

1. Check Settings, then Advanced Security, for the private vulnerability reporting toggle. GitHub's documentation offers it for public repositories only (read 2026-12-19). If the toggle is missing, name a security contact in `SECURITY.md`. Owner action.
2. Confirm or replace the fix times in `SECURITY.md` once the authorization path is chosen (RV.2).
3. Store the bill of materials with each release and sign the release manifest (PS.2, PS.3).
4. Write a threat model (PW.1). The penetration test report is already listed as not built in `docs/AUTH_DESIGN.md`.
5. Require reviews and a code owner review on `main` (PO.2, PS.1). `.github/CODEOWNERS` names the owner for every path, but GitHub reads it only when branch protection requires code owner review. That setting is an owner decision.
