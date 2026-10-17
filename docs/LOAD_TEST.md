# Load test result (DQ-6)

Run 2026-10-15 on the embedded test database (PGlite, one connection), through the real web interface.

- 80 signed-in reviewers (twice the 40 in the spec), each acting every 0.5 to 2 seconds for 60 seconds
- 320 cases loaded (twice the monthly volume)
- 4295 calls, 0 failed
- Provisional pass line: no failed call and every call type at or under 2000 ms at the 95th percentile. The State has not set a target. Result: passed.

| Call                 | Calls | Median ms | 95th ms | 99th ms | Slowest ms | Failed |
| -------------------- | ----- | --------- | ------- | ------- | ---------- | ------ |
| list cases           | 1322  | 17        | 1622    | 1622    | 1623       | 0      |
| open one case        | 1322  | 10        | 770     | 770     | 771        | 0      |
| chat status          | 1322  | 4         | 295     | 295     | 295        | 0      |
| policy chat question | 329   | 1157      | 1843    | 1996    | 2195       | 0      |

## What this does not cover

- Email (60 a day) and letter mailings (400 to 600 a month) are low and batch shaped. They are not simulated here; the letter batch calls need approved templates first.
- Each virtual user has its own network address. Sign-in is limited to 20 a minute per address, so 80 staff behind one gateway address would be refused at a busy start of day unless the proxy passes each person's address (TRUSTED_PROXIES).
- A hosted Postgres (Neon or another) will behave differently from the embedded test database, which serves one query at a time. Run this against a deployed copy before promising response times.
