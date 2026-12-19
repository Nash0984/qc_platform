<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Security policy

This page says how to report a security problem in QC Platform and how fast it gets fixed. The owner has not yet signed it. The times below are proposed targets.

## Report a problem

Use the "Report a vulnerability" button on the Security tab of the repository when it is there. The report stays private between you and the owner.

If the button is not there, send the report to the security contact named in your agency contract. Say that it is a security report.

- Do not open a public issue or pull request for a security problem.
- Do not send real case data, names, Social Security numbers or passwords. Describe the steps and use made-up data.
- Say which page, route or file is affected and what an attacker could do.

## What happens next

- The owner acknowledges the report within 3 business days.
- The owner rates the problem as Critical, High, Moderate or Low and tells you the rating.
- The fix is due within the time for that rating, counted from the day the problem is found.
- The fix is logged in `.handoff/backlog.md` or `analysis/qc_platform/SECURITY_FINDINGS.md` with the file and line.
- A tool finding is never marked as ignored or a false positive to get a check to pass.

## Fix times

| Rating   | Fix within |
| -------- | ---------- |
| Critical | 30 days    |
| High     | 30 days    |
| Moderate | 90 days    |
| Low      | 180 days   |

These are the times in FedRAMP's legacy plan of action guidance (`fedramp.gov/legacy/playbook/csp/authorization/poam/`, read 2026-12-18), counted from discovery. FedRAMP now points to its 2026 rules, which use other timeframes. The authorization path is still undecided (`.handoff/backlog.md`). When it is chosen, this table follows the rules of that path.

## Versions covered

Only the `main` branch is covered. Fixes are not applied to older commits.
