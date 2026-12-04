---
name: Browser measurement isolation
description: Avoid invalid timing samples and premature navigation in browser comparisons.
---

Run paired performance measurements serially, without builds, type checks, or other browser suites competing for CPU or the test listener.

**Why:** Concurrent local work can distort throttled readiness measurements or occupy the shared test port. Discard affected timing runs rather than mixing them into the comparison.

**How to apply:** Finish implementation and correctness checks first, then run the unchanged retained build and candidate build under the same conditions.

Wait for a live application heading or working control after reloading, not merely the agency-theme attribute.

**Why:** Agency styles apply before the React application mounts. A hash navigation during that interval can precede the application's navigation listener and leave the previous screen visible.

**How to apply:** Establish the intended address before reloading and wait for its application content before the next navigation. Capture settled animation states separately from timed readiness.
