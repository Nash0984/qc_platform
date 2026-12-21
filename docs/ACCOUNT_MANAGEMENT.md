---
description: "How the platform turns off unused accounts, warns the security manager about account changes and unusual use, and runs access reviews."
---

# Account management (NIST 800-53 AC-2)

The platform turns off unused accounts. It tells the security manager about account changes and unusual use. It opens access reviews. This follows control AC-2 in National Institute of Standards and Technology (NIST) Special Publication 800-53 Revision 5.

Code: `server/domain/account_watch.ts` (the account watch), `server/routes/account_watch.ts`, and `server/auth/service.ts` (`disableAccount`, `enableAccount`). Settings: the `accountManagement` block in `settings/policy/base.json`. A jurisdiction overrides it in `settings/agencies/<name>/policy.json`. The schema and its limits are in `server/config.ts`. Tests: `test/account_watch.test.ts`.

{% hint style="info" %}
The numbers on this page are the defaults in `settings/policy/base.json` on October 23, 2026. If the file and this page differ, the file is right.
{% endhint %}

{% hint style="info" %}
Open question for Graham: the `base.json` note says each default follows the Federal Risk and Authorization Management Program (FedRAMP) Rev. 5 Moderate baseline. The old version of this page said FedRAMP notice 0013 (2026) removed most assigned values, so the limits are the platform's own. I could not confirm that notice from the repository. Which wording do you want?
{% endhint %}

## The watch must run

The account watch runs every 5 minutes by default (`background.intervalSeconds.accountWatch` in `deployment.json`, 10 to 3600 seconds). With `SIEM_URL` set, the security event export also sends an `audit.chain_checkpoint` event (newest entry number and hash) every `background.intervalSeconds.auditCheckpoint` seconds (default 3600) while the log grows, so a rewrite of the log no longer matches the copy at the collector. Each background job takes a short database lease (`background.leaseSeconds`, default 900), so with more than one server only one runs a job at a time. A job that runs longer than the lease can start a second time on another server. It runs only on a server that starts with the environment variable `QCP_SCHEDULER=1`. Without it, nothing turns off inactive accounts, sends security notices or opens reviews. Break-glass expiry stops too.

- A production server without `QCP_SCHEDULER=1` logs a warning at start (`server/server.ts`).
- The System health page shows whether any server runs the watch. A watch that has not run for more than 15 minutes shows as stopped.
- Several servers can run it. A lease row (`account_watch_lease`, 15 minutes) lets one run at a time. Each notice has a key, so a repeat does nothing.

## What the platform does

| Rule                     | Default                                                   | What the platform does                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turn off unused accounts | 90 days (`inactivity.disableAfterDays`, at most 90)       | Turns the account off and ends every session. It excludes the break-glass account. When it turns off the last active holder of gate HG-14's role, the audit row says `lastDecider: true` and the notice names the recovery step, `npm run admin:create -- --security-manager`. Service keys that go unused for the same time are revoked. |
| Warn before turn-off     | 14 days and 3 days before (`inactivity.warnDaysBefore`)   | Warns the person in the app, and by email when the jurisdiction has set `messageProvider`.                                                                                                                                                                                                                                                |
| Report account changes   | Within 8 hours; the watch runs every 5 minutes            | Tells the security manager about every turn-off, removed role and change of office, manager, department or staff ID. The first scan looks back 8 hours.                                                                                                                                                                                   |
| Review access            | Every 3 months for privileged accounts, 12 for all others | Opens a review for each account. Each review is due in 30 days (`reviews`). A late review is reported as `review_overdue`.                                                                                                                                                                                                                |
| Report unusual use       | Signals in the next section                               | Tells the security manager. If nobody can be told, it tells the security auditor.                                                                                                                                                                                                                                                         |
| Check with the provider  | 60 minutes at most (`auth.session.idpRecheckMinutes`)     | See [Authentication design](AUTH_DESIGN.md).                                                                                                                                                                                                                                                                                              |

How the 90 days are counted:

- The clock for each account is its last use. The platform never starts the clock before the first run of the watch (`inactivity_start`). Turning the watch on does not turn off old accounts without warning.
- Turning an account back on (`enableAccount`) resets its last use, so it does not turn off again at once.
- An account turned off for inactivity keeps its link to the identity provider. A SCIM `active` set to true turns it on again. Read [Accounts from the identity provider](PROVISIONING.md).

## Who is privileged

A privileged account is any account with a role in `accountManagement.privilegedRoles`, the break-glass account, or a service account. The default roles are `system_admin`, `security_manager`, `security_auditor` and `qc_director`. An administrator who gives one of these roles by hand sends a request that the security manager approves (gate HG-14, [Authentication](AUTH_DESIGN.md#privileged-roles-need-a-second-person-gate-hg-14)). A turned-off account with one of these roles turns back on only through such a request.

## Who gets notices

The roles in `accountManagement.notifyRoles` get them. The default is `security_manager`. If nobody in that group can be told, the roles in `fallbackRoles` get them. The default is `security_auditor`.

- Nobody is told about themselves. Nobody sees or closes a notice about themselves.
- The security manager role holds `access:review`. The security auditor can read notices with `access:notices`.
- A notice with nobody to tell is written to the audit log as a failure.
- At least two people must keep getting notices. The administrator screen and the review refuse to turn off, or take the role from, one of the last two.

## Unusual-use signals

| Signal                    | Applies to      | When                                                                                                                                                 |
| ------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `disabled`                | Every account   | The account was turned off.                                                                                                                          |
| `roles_removed`           | Every account   | A role was taken away.                                                                                                                               |
| `transferred`             | Every account   | An update changed the office, manager, department or staff ID.                                                                                       |
| `privileged_role_granted` | Every account   | Any account got a privileged role, at creation or later.                                                                                             |
| `break_glass_enabled`     | Every account   | The break-glass account was turned on.                                                                                                               |
| `break_glass_used`        | Every account   | Someone signed in with the break-glass account.                                                                                                      |
| `new_network`             | Privileged only | A sign-in came from an IPv4 /24 or IPv6 /48 network not seen for that person in `newNetworkDays` (90). The first sign-in never counts.               |
| `new_device`              | Privileged only | A sign-in came from a browser family and operating system not seen in that time.                                                                     |
| `off_hours`               | Privileged only | A sign-in, or a successful action other than a sign-in step, happened outside `workHours`. It covers people only, not service accounts.              |
| `bulk_reads`              | Privileged only | An hourly check finds a day of reads at or above the larger of `bulk.minimum` (50) and `bulk.factor` (3) times the person's median day over 30 days. |
| `repeated_refusals`       | Privileged only | `refusals.count` (10) refusals in `refusals.windowMinutes` (15) minutes.                                                                             |
| `authenticator_added`     | Privileged only | A new authenticator app or passkey was added.                                                                                                        |
| `locked_out`              | Privileged only | The account locked after failed password sign-ins or wrong app codes.                                                                                |
| `sign_in_reset`           | Every account   | A security manager reset the person's passkeys and app after a lost key (gate HG-13).                                                                |

The work hours default to Monday to Friday, 06:00 to 20:00, in the time zone `America/New_York`. Each jurisdiction sets its own in `accountManagement.workHours`. The time zone must be an IANA name, and the start must be before the end.

The bulk-read signal counts these audit actions: `case.read`, `case.list`, `case.file.print`, `report.*.read`, and any export.

## Reviews

- A review lists the accounts that are due. The security manager keeps or removes each one.
- Nobody can review their own access. `decide` refuses it.
- Removing an account needs a fresh second-step check within `auth.mfa.stepUpMinutes` (5). Removal turns the account off now, with the review as the reason.
- The service refuses a removal that would leave fewer than two people who receive notices.

Screens: Security notices, Access reviews, Access settings and Emergency access. They sit under Administration in `server/domain/page_registry.ts`. Security notices and Access reviews need `access:notices`. Access settings needs `access:read`.

## Settings checks

`validateInvariants` in `server/config.ts` refuses a configuration when:

- A role in `accountManagement` does not exist.
- The time zone is not an IANA name.
- The work start is not before the work end.
- `warnDaysBefore` has a value that is not less than `disableAfterDays`.
- Gate HG-14 (privileged role grant) is missing, or does not ask for a fresh second factor.
- A role that holds `user:admin`, or the role that decides gate HG-13 or HG-14, is not in `privilegedRoles`.
- HG-14's role holds `user:admin`, so one person could send and approve a role request.

The schema caps inactivity at 90 days, the privileged review at 3 months and the other review at 12 months. A jurisdiction can tighten these limits. It cannot loosen them.

## Privacy

NIST notes that watching for unusual use can show how people behave. Use this list for the jurisdiction's privacy impact assessment.

- **Kept for privileged accounts only:** the sign-in network (/24 or /48) and browser family, as keyed hashes in the table `sign_in_profiles`, with first and last seen dates. The key comes from the data key by HKDF and is used for nothing else.
- **Not stored:** counts of reads per day. The platform works them out from the audit log.
- **In notice text:** a staff name and what happened. A new-browser notice names the browser family, for example "Chrome on Windows".
- **Unchanged:** the sessions table keeps the raw address and browser string.
- **Never in notices or email:** case data.

## Open decisions

{% hint style="info" %}
Open question for Graham: who reviews the security manager's own access when a jurisdiction has only one security manager? Today that item stays open. The review cannot finish until another person holds the security manager role.
{% endhint %}

{% hint style="info" %}
Open question for Graham: should the bulk-read signal also cover roles that read cases, such as supervisors? Since `qc_director` joined `privilegedRoles` (2026-11-07), one privileged role reads cases, so the signal covers the QC director as well as the break-glass account. Its holders also get the other "Privileged only" notices above (new network, new device, outside work hours, new sign-in method, locked out).
{% endhint %}
