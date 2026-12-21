---
description: "A design for running the background jobs from an outside timer, so qc-platform can scale to zero on Google Cloud Run at no new monthly cost. Nothing in this design is built."
---

# Scheduler design for Cloud Run

This page is a design for review. No code, setting or migration described here exists yet. It supports option B in [Running on Cloud Run](cloud-run.md).

## The problem

The server starts its background jobs with `setInterval` timers when `QCP_SCHEDULER=1` (`server/background.ts`, and one timer in `server/app.ts`). Cloud Run's free setting scales an idle service to zero. A sleeping server runs no timers, so break-glass expiry, the inactive account watch and the other jobs would stop.

An always-on instance fixes that, but it costs about $47 a month. The Google AI Ultra 5x plan gives $40 of Google Cloud credit a month. That leaves about $7.34 a month to pay.

## The idea

Keep the timers for hosts that stay on. Add a second way to start the same jobs: an outside timer calls the server once a minute, and the server runs the jobs that are due.

- The outside timer is one Google Cloud Scheduler job. Google's pricing page says each billing account gets 3 jobs free, then $0.10 per job for 31 days.
- Each call wakes the instance if it is asleep, runs what is due, and returns. The instance can then scale back to zero.
- The database leases in `server/jobs/lease.ts` already stop two servers from running one job at once. They stay as they are, so the timers and the outside timer can run side by side during the move, and a retried call cannot double a job.

## What changes

1. **One list of jobs.** Move the job names, intervals and actions out of `startBackground` into a function that returns them, for example `server/jobs/registry.ts`. The `setInterval` code reads the same list. Timer behavior does not change.
2. **A way to know a job is due.** The table `job_state` (columns `agency_id`, `name`, `value`) already holds `account_watch_last_run`. Store each job's last start time there under a name such as `background:<job>:last_started`. This needs no new migration. If a migration is wanted instead, a `last_started_at` column on `background_job_leases` does the same job.
3. **A due check inside the lease.** After a call takes a job's lease, it reads that job's last start time. If less than the job's interval minus half a tick (30 seconds) has passed, it releases the lease and skips the job. Measuring from the start, with that margin, keeps a 60-second job at 60 seconds even when the job takes time to run or the call arrives a little early. Measuring from the finish would skip every other call: a job that starts at 0:00 and ends at 0:02 would find only 58 seconds gone at 1:00. The lease already makes taking the job a single database statement. The daily alert summary check is the exception. It runs on every call with a window wider than the gap between calls, because `sendSummaries` already skips anyone who got a summary that day.
4. **An internal endpoint.** For example `POST /api/internal/scheduler/tick`. It runs every due job, one failure never stops the others, and it answers with which jobs ran, which were skipped and which failed.
5. **A start-up mode.** A new value for `QCP_SCHEDULER`, for example `external`, starts no timers and expects the outside timer. The production warning in `server/server.ts` accepts it. `1` keeps today's behavior.
6. **A health signal.** System health already shows the account watch as running when its last run is under 15 minutes old. Add the time of the last accepted call, and show "not running" when it is older than 3 minutes. If the outside timer stops, the page must say so.

## How the endpoint proves who is calling

The endpoint must not be open to the internet. Cloud Scheduler can send a Google-signed identity token (an OIDC token) with each call. The server checks it:

- The token is signed by Google. The `jose` library is already a dependency, and Google publishes its signing keys.
- The audience is this service's address.
- The email in the token is the Cloud Scheduler service account, and Google marks it verified.

The service account's email goes in a new setting. A call with no token, a wrong audience or a wrong email gets `401` and runs nothing. I have not verified Google's token details on a Google page for this design. Check them before building.

## What behaves differently

| Today                                                  | With the outside timer                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document scan recovery every 30 seconds                | At best every 60 seconds. Cloud Scheduler uses unix-cron, whose smallest step is one minute                                                                                                                                                                                                                                                        |
| Break-glass expiry and access changes every 60 seconds | Every 60 seconds to within one call, because the due check measures from the last start and allows 30 seconds of margin                                                                                                                                                                                                                            |
| The daily alert summary check every 15 minutes         | Checked on every call. `sendSummariesIfDue` in `server/domain/alerts.ts` sends only inside a window after `dailySummaryTime` and expects a caller that checks every `windowMinutes`. With drifting calls, two checks could straddle the window and skip the day. A wider window, with the existing once-a-day skip in `sendSummaries`, avoids that |
| Security log export timer (only if `SIEM_URL` is set)  | It starts its own timer in `server/audit/siem.ts` and would pause while the instance sleeps. Decide whether to move it into the job list                                                                                                                                                                                                           |
| Jobs stop if the server stops                          | Jobs also stop if Cloud Scheduler stops, which is why the health signal is needed                                                                                                                                                                                                                                                                  |

## Cost

- One Cloud Scheduler job is inside the free allowance of 3 jobs per billing account.
- One call a minute is about 43,200 requests a month. Cloud Run's request-based free tier is 2 million requests, 180,000 vCPU-seconds and 360,000 GiB-seconds.
- The CPU cost depends on how long a call takes. At 1 vCPU, 1 second a call is about 43,200 vCPU-seconds, 3 seconds is about 129,600, and 5 seconds is about 216,000, which is over the free tier. Real users add to this. The length of a call is not measured. Measure it before you rely on it.

## Tests to write

- A job runs when it has never finished, and when its interval has passed.
- A job is skipped when its interval has not passed, and its lease is released.
- Calls spaced exactly one interval apart, with a job that takes 2 seconds, run the job every time.
- A call that arrives 20 seconds early still runs a due job. A call 40 seconds early skips it.
- The daily alert summary is sent once on a day when the calls land 16 minutes apart around `dailySummaryTime`, and is not sent twice.
- Two calls at the same time run each job once.
- One failing job does not stop the others, and the endpoint reports it.
- No token, a wrong audience and a wrong email each get `401` and run nothing.
- With `QCP_SCHEDULER=external`, no timers start. With `1`, they do.
- The existing `test/background_lease.test.ts` still passes.

## Files this would touch

`server/background.ts`, `server/app.ts` (the extract-load timer), `server/jobs/lease.ts`, a new `server/jobs/registry.ts`, a new route file, `server/config.ts` (the new settings), `server/server.ts` (the warning), `server/domain/ops.ts` (health), the tests above and `docs/cloud-run.md`. Each new file needs the header from `docs/CONVENTIONS.md`.

## Decisions for the owner

- Accept 60 seconds in place of 30 for document scan recovery.
- Move the security log export into the job list, or leave it out.
- Use `job_state` for last start times, or add a migration.
- Pick the setting names.
