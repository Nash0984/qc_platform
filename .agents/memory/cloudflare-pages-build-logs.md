---
name: Cloudflare Pages build-log completeness
description: Check that retrieved build logs reach the failure before diagnosing the build.
---

Do not assume Cloudflare Pages returned the complete build log when the
response contains exactly 1,000 lines, even if its reported total is 1,000.

**Why:** A failed build's default log response ended during asset output,
before the actual failure. Requesting an explicit larger `size` returned
the missing lines and exposed the dependency-audit failure. The public
endpoint schema did not list this query parameter.

**How to apply:** Check the final log timestamp and build-stage end time.
For an apparently capped log, request an explicit larger size and verify
the actual terminal error. Preserve the distinction between a successful
compiler step and a later failed check.
