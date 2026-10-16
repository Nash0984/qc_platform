# SUPERSEDED: chat outputs, 6 to 15 October 2026

Everything in this folder is superseded. It is kept so nothing produced in the chat is lost.
Current sources:

- Code: this repository (`main`).
- Requirements and every open item: SNAP QC Platform Requirements Specification, Open work tracker tab (https://claude.ai/artifact/QkXiCx7PUp8QXySow23rCk).
- Screens and designs: QC Screens Book (https://claude.ai/artifact/7gRWVSr3H9KyZhv6HU4VBy).

| Folder                          | What it held                                                                                                                                                                                                                                                                                                                                 | Now covered by                                                                                                  |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `outputs/`                      | The chat's outputs folder (388 files, 6 to 9 October): scope syntheses, requirements-to-code, research ledger, Rules and Methods and Replit findings, Handbook 310 text extract, upload reviews, route analysis, rule corpus, FNS 310 workflow, software model, tenant-core migrations, hub and workbench prototypes, three test screenshots | The specification and its tracker; the repo's `docs/` and `research/`. `outputs/INDEX.md` is the original index |
| `shots-2026-10-07/`             | 16 screenshots of the case workflow from the 7 October build (landing to clearance)                                                                                                                                                                                                                                                          | Screens Book chapter 1 (current build)                                                                          |
| `sent-files/`                   | Files sent to the chat that were not in the outputs folder: the Tier 1 rule sign-off sample (27 rules), and screenshots of case people (desktop, phone) and the same-person check                                                                                                                                                            | Specification tracker; Screens Book chapter 1                                                                   |
| `working-notes/`                | 38 working files from 10 to 15 October: code review findings (A1 to E2), reviews of routes, engine, seeds and data, the read ledger, the JAWN feature and fix maps, the open work register, where-things-live, the axioms and improper-payment CSVs, and a sample case file PDF                                                              | Specification tracker; the project notes marked SUPERSEDED                                                      |
| `screenshots-2026-10-10-to-15/` | 121 screenshots of the app from 10 to 15 October (WebP; pages taller than 16,000 pixels are cut at 16,000)                                                                                                                                                                                                                                   | Screens Book chapter 1                                                                                          |

Left out on purpose:

- `outputs/qc-platform/` and `qc-platform-src.tgz`: an older copy of this repository (superseded by `main`).
- The code zips sent to the chat (`qc-platform-3d5de69-code.zip`, `-sources-a.zip`, `-sources-b.zip`, `qc-platform-31ad31f-code.zip`): commits 3d5de69 and 31ad31f are in `main`.

## Files panel items added 15 October, second pass

The first pass missed these Files panel items. Each is now in `sent-files/` (pictures as WebP):

- Screenshots: breakglass-refused, breakglass-no-provider, breakglass-with-okta, demo, 2-keycloak-login, 3-enroll-after-keycloak, keyonly-enroll, keyonly-verify, h2-director, h4-ieesup, b1-auditor, k1-footer, k2-help, k3-footer, 2-notice-before-due, 4-blocked-dialog, aw-1-notices, aw-2-reviews.
- Documents: open-requirements-checked-2026-10-15.md (now in the specification's Open work tracker), qc-platform-export-README-restore.txt.

Kept out of GitHub on purpose: `qcp-secrets.env` and `admin-first-password.txt`. They hold credentials.
