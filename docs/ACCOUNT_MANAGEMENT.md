<!-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC -->
<!-- SPDX-License-Identifier: LicenseRef-Proprietary -->

# Account management (NIST 800-53 AC-2)

The platform switches off unused accounts, tells the security manager about account changes and unusual use, and runs access reviews. Each limit is the FedRAMP Rev. 5 Moderate value from the fedramp.gov baseline workbook (FedRAMP_Security_Controls_Baseline.xlsx, read 2026-10-15). The control text is NIST SP 800-53 Rev. 5, from NIST's OSCAL catalog. FedRAMP notice 0013 (2026) removes most FedRAMP-assigned parameter values from the Rev. 5 baselines, so these limits are now the platform's own. They keep the values read on 2026-10-15.

Code: `server/domain/account_watch.ts` (the account watch), `server/routes/account_watch.ts`, `server/auth/service.ts` (`disableAccount`, `enableAccount`). Settings: `accountManagement` in `settings/policy/base.json`. Screens: Security notices and Access reviews, under Administration. Tests: `test/account_watch.test.ts`.

## What is required and what the platform does

| Control               | FedRAMP Moderate value                                                   | What the platform does                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-2(3)(d) inactivity | 90 days                                                                  | Warns the person 14 and 3 days before (in the app, and by email when the State has email set up). Switches the account off at 90 days. Service keys unused for 90 days are revoked. |
| AC-2(3) disable       | 24 hours                                                                 | Switch-off takes effect at once and ends every session.                                                                                                                             |
| AC-2(h) notify        | 24 hours (account no longer needed); 8 hours (left, moved, need changed) | The security manager is told of every switch-off, removed role and change of office or manager within 5 minutes (the watch runs every 5 minutes).                                   |
| AC-2(j) review        | Quarterly for privileged access, yearly for the rest                     | A review of privileged accounts opens every 3 months and of all other accounts every 12, each due in 30 days. A late review is reported.                                            |
| AC-2(12) unusual use  | Report to at least the ISSO                                              | Privileged accounts are watched for the signals below and the security manager (the ISSO role) is told.                                                                             |
| AC-2(13) high-risk    | 1 hour (platform limit; FedRAMP no longer assigns a value)               | See docs/AUTH_DESIGN.md: the hourly check with the State's sign-in.                                                                                                                 |

## Who is privileged

Holders of `system_admin`, `security_manager` and `security_auditor` (`accountManagement.privilegedRoles`), the break-glass account, and service accounts.

## Unusual-use signals (AC-2(12))

NIST's guidance names "times of the day or locations that are not consistent with the normal usage patterns of individuals". FedRAMP's AU-2 list for web applications adds administrator activity, authentication and authorization checks, and permission changes. The platform reports:

| Signal                | When                                                                                                                                               |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| New network           | Sign-in from an IPv4 /24 or IPv6 /48 not seen for that person in 90 days (never on the first sign-in)                                              |
| New browser or device | Sign-in from a browser family and operating system not seen in 90 days                                                                             |
| Outside work hours    | A sign-in or action outside the State's hours (default Monday to Friday, 6 AM to 8 PM, State time). People only; service accounts run on schedules |
| Many records read     | Reads, prints and exports in a day at 3 times the person's median day over 30 days, and at least 50                                                |
| Many refusals         | 10 refusals (permission denied, failed sign-in or step-up) in 15 minutes                                                                           |
| Privileged role given | Any account given a privileged role, at creation or later                                                                                          |
| Emergency account     | The break-glass account switched on, and each sign-in with it                                                                                      |
| New sign-in method    | A new authenticator or passkey added, or a recovery code used                                                                                      |
| Locked out            | The account locked after failed sign-ins                                                                                                           |

## Rules that keep the watch honest

- Account changes are read from the audit log. Every change and its audit entry commit in one transaction, so no path (administrator, SCIM, break-glass, review, inactivity) is missed.
- Nobody is told about themselves, sees notices about themselves, or marks them as looked at. When the subject is the only security manager, the security auditor is told.
- At least two people must keep receiving notices. The administrator screen and the review refuse to switch off, or take the role from, one of the last two.
- A notice with nobody to tell is written to the audit log as a failure, so it goes out with the security-log export.
- Nobody reviews their own access. Removing access in a review needs a fresh second-factor check.
- Settings cannot be loosened past the FedRAMP values: inactivity at most 90 days, reviews at most every 3 and 12 months.
- The 90 days start no earlier than the first run, so switching the watch on never switches off old accounts without warning.
- Several servers can run it: a lease row lets one run at a time, and every notice has a key that makes a repeat do nothing.

## Privacy (AC-2(12) guidance; for the State's privacy impact assessment)

NIST notes that watching for unusual use can reveal how people behave. What the watch keeps:

- For privileged accounts only: the sign-in network (/24 or /48) and browser family, as keyed hashes in `sign_in_profiles`, with first and last seen dates. The key is derived from the data key and used for nothing else.
- Counts of reads per day, computed from the audit log and not stored.
- Notice text: a staff name and what happened. A new-browser notice names the browser family (for example "Chrome on Windows").
- The sessions table keeps the raw address and browser string, as it did before this feature.

## Still to decide

- Who reviews the security manager's own access when the State has only one security manager. Today that item stays open, and the review cannot finish until another person holds the security manager role.
- Whether the bulk-read signal should also watch roles that read cases (QC director, supervisors). The privileged roles cannot read cases, so today it mainly covers the break-glass account.
