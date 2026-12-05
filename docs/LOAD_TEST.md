---
description: "Shows how the platform answers 80 signed-in reviewers on twice the monthly case volume, and what the test leaves out."
---

# Historical load test result

The result below records a run on October 23, 2026. Its seed-backed runner has been removed; there is no supported command to repeat this run, so these numbers are not evidence of current capacity.

On October 23, 2026 the load test ran on the embedded test database (PGlite, one connection) through the real web interface. It answers requirements DB-1 and DQ-6.

{% hint style="danger" %}
The run did not pass the provisional pass line: no failed call, and every call type at or under 2000 ms at the 95th percentile. No jurisdiction has set a response target yet, so this line is ours.
{% endhint %}

## What the test did

- 80 signed-in reviewers worked at once. That is twice the 40 staff in requirement DQ-6.
- Each reviewer acted every 0.5 to 2 seconds for 60 seconds.
- 320 cases were loaded. That is twice the monthly volume.
- The test made 4090 calls. 0 failed.

## Results

Times are in milliseconds (ms). The 95th percentile (95th) is the time that 95 of 100 calls beat. Times change from run to run, and a slow computer raises them.

| Call | Calls | Median ms | 95th ms | 99th ms | Slowest ms | Failed |
| --- | --- | --- | --- | --- | --- | --- |
| list cases | 1256 | 22 | 2087 | 2087 | 2087 | 0 |
| open one case | 1256 | 11 | 811 | 811 | 812 | 0 |
| chat status | 1256 | 4 | 347 | 347 | 347 | 0 |
| policy chat question | 322 | 1202 | 2025 | 2275 | 2375 | 0 |

## What this test does not cover

- Email (60 a day) and letter mailings (400 to 600 a month) are low and come in batches. The test does not simulate them. The letter batch calls need approved templates first.
- Each virtual user has its own network address. Sign-in allows 20 tries a minute per address. If 80 staff share one gateway address, the busy start of the day would be refused. Set `network.proxyHops` in `deployment.json` to the number of proxies in front of the server (1 for a host such as Render), or set `TRUSTED_PROXIES`, so the server counts each person's address.
- A hosted Postgres database (Neon or another) behaves differently from the embedded test database, which answers one query at a time. Run the test against a deployed copy before you promise response times.

## Current status

No current capacity claim is made. A replacement load test needs deliberately provisioned, isolated data and a supported runner; no replacement data writer was added.
